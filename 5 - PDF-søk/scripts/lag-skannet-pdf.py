"""Gjør et kapittel i iir.pdf om til «skannede» sider – bilder uten tekstlag.

Ekte PDF-er inneholder ofte skannede sider uten OCR. Da gir `page.get_text()`
ingenting, og en indeksering som bare henter ut tekst, finner dem aldri.

Skriptet rendrer de valgte sidene i gråtoner, vrir dem litt, legger på litt
støy og JPEG-komprimering, og erstatter innholdet på siden med bildet.
Antall sider og rekkefølgen er uendret, så fasitene (sidenummer) gjelder fortsatt.

Det er deterministisk: alle får nøyaktig samme PDF, så scorene kan sammenlignes.
Kjøres av scripts/download-book.sh i backend-imaget (som har PyMuPDF, Pillow og numpy):

    python scripts/lag-skannet-pdf.py iir.pdf
"""

import io
import os
import sys

import numpy as np
import pymupdf
from PIL import Image, ImageFilter

# Kapittel 19 «Web search basics» (PDF-side 458–479, 1-basert)
SCANNED_PAGES = range(458, 480)
DPI = 200
MARKER = "sokelab-skannet-v1"


def scan(page: pymupdf.Page, page_no: int) -> bytes:
    rng = np.random.default_rng(page_no)
    pix = page.get_pixmap(dpi=DPI, colorspace=pymupdf.csGRAY)
    image = Image.open(io.BytesIO(pix.tobytes("png")))
    image = image.rotate(rng.uniform(-1.0, 1.0), resample=Image.BICUBIC, fillcolor=255)
    image = image.filter(ImageFilter.GaussianBlur(0.5))
    pixels = np.asarray(image, dtype=np.float32)
    pixels += rng.normal(0, 8, pixels.shape)  # sensorstøy
    pixels = np.clip(pixels * 0.95 + 10, 0, 255)  # litt grått papir
    buf = io.BytesIO()
    Image.fromarray(pixels.astype(np.uint8)).save(buf, "JPEG", quality=60)
    return buf.getvalue()


def main(path: str) -> None:
    pymupdf.TOOLS.mupdf_display_errors(False)  # den gamle PDF-en gir ufarlige syntaksvarsler
    # Originalen har en ødelagt xref-tabell. MuPDF reparerer den ved lagring ved å lese
    # sidene fra fila på nytt – og da forsvinner endringene våre. Derfor: reparer først.
    with pymupdf.open(path) as original:
        pdf = pymupdf.open("pdf", original.tobytes(garbage=3, deflate=True))
    already = pdf.metadata.get("subject") == MARKER or not pdf[SCANNED_PAGES[0] - 1].get_text().strip()
    if already:
        print(f"{path} har allerede skannede sider – gjør ingenting.")
        return
    toc = pdf.get_toc()
    for page_no in SCANNED_PAGES:
        old = pdf[page_no - 1]
        jpeg, rect = scan(old, page_no), old.rect
        # Bytt ut hele siden med en tom side som bare har bildet – da blir ingen
        # tekst, bilder eller vektorgrafikk fra originalen liggende igjen.
        pdf.delete_page(page_no - 1)
        page = pdf.new_page(page_no - 1, width=rect.width, height=rect.height)
        page.insert_image(page.rect, stream=jpeg)
    pdf.set_toc(toc)  # innholdsfortegnelsen peker på sidenummer, som er uendret
    pdf.set_metadata({**pdf.metadata, "subject": MARKER})
    tmp = path + ".tmp"
    pdf.save(tmp, garbage=3, deflate=True, no_new_id=True)  # samme bytes hver gang
    pdf.close()
    # Skriv over den samme filen i stedet for å bytte den ut (rename): da ser
    # bind-mounts i Docker Desktop endringen med en gang.
    with open(tmp, "rb") as src, open(path, "wb") as dst:
        dst.write(src.read())
    os.remove(tmp)
    print(f"Ferdig: {len(SCANNED_PAGES)} sider i {path} er nå «skannet».")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "iir.pdf")
