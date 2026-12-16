"""Løsningsforslag: indekseringsmodulen.

Strategi:
  1. Parsing med PyMuPDF, side for side. Vi rydder bort vannmerke og topptekst,
     normaliserer ligaturer (ﬁ → fi) og slår sammen ord som er delt med bindestrek.
     Sider som nesten ikke har tekst, men har et bilde, er trolig skannet. De kjøres
     gjennom OCR (Tesseract via PyMuPDF), og bare de – OCR tar ~1 s per side.
  2. Chunking i overlappende vinduer på ~120 ord, med sidenummer på hver chunk.
  3. Tekst-embeddings (bge-small) beregnes i Python og lagres i et knn_vector-felt.
  4. Multimodalt: hvert rasterbilde i PDF-en får en CLIP-embedding, lagret som
     egne dokumenter (type=image) med figurteksten som tekst. Skannede sider hoppes
     over her – «bildet» er da hele siden, og den er allerede med som OCR-tekst.
"""

import io
import re
import unicodedata

import pymupdf
from opensearchpy import OpenSearch, helpers
from PIL import Image

from shared.models import sentence_model

INDEX_NAME = "iir-losning"  # overstyres uansett av shared/solution.py

TEXT_MODEL = "BAAI/bge-small-en-v1.5"
IMAGE_MODEL = "sentence-transformers/clip-ViT-B-32"
CHUNK_WORDS = 120
CHUNK_OVERLAP = 30
OCR_MIN_CHARS = 200  # sider med mindre tekst enn dette (og minst ett bilde) regnes som skannet
OCR_DPI = 300
OCR_LANGUAGE = "eng"

NOISE_LINES = re.compile(
    r"^(Online edition \(c\)( 2009 Cambridge UP)?|2009 Cambridge UP|DRAFT! ©.*|DRAFT!|"
    r"DO NOT DISTRIBUTE WITHOUT PRIOR PERMISSION)$"
)
CAPTION = re.compile(r"◮\s*((?:Figure|Table) \d+\.\d+.*?)(?:\n\n|$)", re.S)


def setup_index(client: OpenSearch) -> None:
    if client.indices.exists(index=INDEX_NAME):
        client.indices.delete(index=INDEX_NAME)
    client.indices.create(
        index=INDEX_NAME,
        body={
            "settings": {"index": {"knn": True}},
            "mappings": {
                "properties": {
                    "filename": {"type": "keyword"},
                    "page": {"type": "integer"},
                    "type": {"type": "keyword"},  # text | image
                    "ocr": {"type": "boolean"},  # teksten kom fra OCR
                    "text": {"type": "text", "analyzer": "english"},
                    "text_vector": {
                        "type": "knn_vector",
                        "dimension": 384,
                        "method": {"name": "hnsw", "engine": "faiss", "space_type": "innerproduct"},
                    },
                    "image_vector": {
                        "type": "knn_vector",
                        "dimension": 512,
                        "method": {"name": "hnsw", "engine": "faiss", "space_type": "innerproduct"},
                    },
                }
            },
        },
    )


def clean_page_text(raw: str) -> str:
    text = unicodedata.normalize("NFKC", raw)  # ﬁ → fi, ﬂ → fl, ...
    lines = [line.strip() for line in text.splitlines()]
    lines = [line for line in lines if line and not NOISE_LINES.match(line)]
    # Topptekst: sidetall (arabisk/romersk), kapittelnummer og kapitteltittel øverst
    while lines and re.fullmatch(r"[0-9ivxlc]+", lines[0], re.I):
        lines.pop(0)
    text = "\n".join(lines)
    text = re.sub(r"(\w)-\n(\w)", r"\1\2", text)  # orddeling over linjeskift
    text = text.replace("◮", "")
    return re.sub(r"\s+", " ", text).strip()


def page_text(page: pymupdf.Page) -> tuple[str, bool]:
    """Teksten på en side, og om den kom fra OCR."""
    raw = page.get_text()
    if len(clean_page_text(raw)) >= OCR_MIN_CHARS or not page.get_images():
        return raw, False
    textpage = page.get_textpage_ocr(dpi=OCR_DPI, full=True, language=OCR_LANGUAGE)
    return page.get_text(textpage=textpage), True


def chunk_words(text: str) -> list[str]:
    words = text.split()
    step = CHUNK_WORDS - CHUNK_OVERLAP
    return [" ".join(words[i : i + CHUNK_WORDS]) for i in range(0, max(len(words) - CHUNK_OVERLAP, 1), step)]


def process_pdf(client: OpenSearch, filename: str, pdf_bytes: bytes) -> None:
    pdf = pymupdf.open(stream=pdf_bytes, filetype="pdf")
    text_model = sentence_model(TEXT_MODEL)
    image_model = sentence_model(IMAGE_MODEL)

    chunks, images, ocr_pages = [], [], []
    for page_no, page in enumerate(pdf, start=1):
        raw, ocr = page_text(page)
        for i, chunk in enumerate(chunk_words(clean_page_text(raw))):
            chunks.append({"id": f"{filename}-{page_no}-t{i}", "page": page_no, "text": chunk, "ocr": ocr})
        if ocr:
            ocr_pages.append(page_no)
            continue  # «bildet» er hele den skannede siden – ingen vits i CLIP på det

        captions = " ".join(c.replace("\n", " ") for c in CAPTION.findall(unicodedata.normalize("NFKC", raw)))
        for j, img in enumerate(page.get_images(full=True)):
            try:
                pix = pymupdf.Pixmap(pdf, img[0])
                if pix.n - pix.alpha >= 4:  # CMYK → RGB
                    pix = pymupdf.Pixmap(pymupdf.csRGB, pix)
                if pix.width < 50 or pix.height < 50:
                    continue
                images.append({
                    "id": f"{filename}-{page_no}-i{j}",
                    "page": page_no,
                    "text": captions,
                    "image": Image.open(io.BytesIO(pix.tobytes("png"))).convert("RGB"),
                })
            except Exception as e:  # noqa: BLE001
                print(f"Hopper over bilde på side {page_no}: {e}")

    print(f"{len(chunks)} tekst-chunks og {len(images)} bilder fra {pdf.page_count} sider", flush=True)
    print(f"OCR på {len(ocr_pages)} sider: {ocr_pages}", flush=True)

    text_vectors = text_model.encode([c["text"] for c in chunks], batch_size=64, normalize_embeddings=True)
    image_vectors = image_model.encode([i["image"] for i in images], batch_size=16, normalize_embeddings=True)

    actions = [
        {
            "_index": INDEX_NAME,
            "_id": c["id"],
            "_source": {"filename": filename, "page": c["page"], "type": "text", "ocr": c["ocr"],
                        "text": c["text"], "text_vector": v.tolist()},
        }
        for c, v in zip(chunks, text_vectors)
    ] + [
        {
            "_index": INDEX_NAME,
            "_id": i["id"],
            "_source": {"filename": filename, "page": i["page"], "type": "image",
                        "text": i["text"], "image_vector": v.tolist()},
        }
        for i, v in zip(images, image_vectors)
    ]
    helpers.bulk(client, actions, chunk_size=200, request_timeout=120)
    client.indices.refresh(index=INDEX_NAME)
