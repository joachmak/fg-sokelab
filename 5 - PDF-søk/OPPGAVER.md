# Oppgaver: Bygg en PDF-søketjeneste

## Forutsetninger

- [ ] Docker og Docker Compose er installert
- [ ] Du har kjørt `./scripts/download-book.sh` og har `iir.pdf` i mappen (har du lastet ned boka tidligere: kjør
  skriptet på nytt – det gjør om noen av sidene, se Oppgave 3)
- [ ] Du har kjørt `docker compose up --build` (gjerne **før møtet** – imaget er stort)
- [ ] Frontend er tilgjengelig på http://localhost:5173
- [ ] OpenSearch Dashboards (Dev Tools) er tilgjengelig på http://localhost:5601

## Introduksjon

I dag skal vi repetere alt vi har lært i Søkelab ved å **bygge en søketjeneste** for én PDF:
[*Introduction to Information Retrieval*](https://nlp.stanford.edu/IR-book/) av Manning, Raghavan og Schütze.
Ja – vi skal søke i læreboka om søk. Står dere fast på noe, kan dere slå det opp i deres egen søkemotor 😄

Hele arkitekturen kjører allerede, men **all søkelogikken mangler**. Ingenting blir indeksert, ingenting blir
søkt, og OpenSearch er tom. Det er deres jobb å fylle inn hullene:

| Fil | Hva |
|---|---|
| `backend/sokemotor/indeksering.py` | Indekseringsmodulen: PDF inn → dokumenter i OpenSearch |
| `backend/sokemotor/sok.py` | Søkemodulen: spørring inn → rangerte sider ut |
| `backend/sokemotor/felles.py` | Det som må være likt i begge: indeksnavn, modellnavn, tekstrensing … |

**Alt dere skal skrive, ligger i mappen `backend/sokemotor/`.** Resten av koden er ferdig infrastruktur.

Se [README.md](README.md) for arkitekturen.

> 🧭 **Dere står helt fritt.** Endre indeksnavn, mapping og analyzere, bruk flere indekser, ingest- og search
> pipelines, egne filer i `backend/sokemotor/`, nye modeller – hva dere vil. Evalueringen sender bare spørringen inn i
> `search(client, query, k)` og ser på hvilke `filename` og `page` som kommer tilbake, så den virker uansett hvordan
> dere bygger resten. Det eneste dere må holde fast ved, er **signaturen og returformatet til `search()`** (se
> kontrakten i README), og at PDF-en er lastet opp som `iir.pdf`. Nye pip-pakker legges i `backend/requirements.txt`
> og krever `docker compose up --build`.

### 🏆 Målet: høyest mulig score

Fanen **Evaluering** kjører et sett med spørsmål mot søket deres og sammenligner med en fasit. Målet er å få så
høy **nDCG@10** som mulig. På slutten av møtet kjører vi et **skjult testsett** – så det lønner seg ikke å
hardkode svar på dev-spørsmålene!

### 🤖 Om bruk av AI

Bruk gjerne AI-assistenter, men **med omhu**: dere skal ha kontroll over hva som skjer. Diskuter i paret før dere
godtar et forslag, og vær klare til å forklare *hvorfor* løsningen deres fungerer i oppsummeringen.

### Om hintene

Oppgavene er bevisst åpne. Under hver oppgave finnes hint i lag – bruk så mange dere trenger:

- 💭 **Hint 1** – en retning å tenke i
- 📚 **Hint 2** – konkrete API-er og dokumentasjon
- ✅ **Løsningsforslag** – én mulig løsning

---

## Oppgave 0: Bli kjent med arkitekturen (10 min)

1. Last opp `iir.pdf` i fanen **Dokumenter**.
2. Følg PDF-en gjennom systemet. Se på loggen med `docker compose logs -f indexer`.
3. Kjør dev-settet i fanen **Evaluering**.
4. Åpne fanen **🔬 Under panseret**, klikk deg rundt i diagrammet og kjør en spørring. Hvor stopper den?

**Spørsmål:**

- Hvor er PDF-en lagret nå? Hvilken komponent oppdager at den er der, og hvordan?
- Hva skjer i loggen? Hvorfor blir dokumentet stående som «Venter på indeksering»?
- Åpne `backend/data/dev-qrels.json`. Hva betyr tallene under `relevant`?
- Hva måler nDCG@10, MRR@10 og Recall@5? Hvorfor er nDCG en bedre hovedscore enn Recall for oss?

> 💡 Bruk **Under panseret** gjennom hele møtet: der ser dere nøyaktig hvilke kall `search()` gjør mot OpenSearch,
> hva som ligger i indeksen, og hvor tiden går.

<details>
<summary>💭 Hint 1</summary>

Se på `backend/indexer/worker.py`. Den spør Postgres jevnlig om dokumenter der `indexed_at IS NULL`, og kaller
`setup_index()` og `process_pdf()` i `sokemotor/indeksering.py`.

</details>

<details>
<summary>📚 Hint 2 – metrikkene</summary>

Alle metrikkene ser på de 10 første treffene for hvert spørsmål, og regnes ut som et gjennomsnitt over alle spørsmål.

- **Recall@k**: Hvor stor andel av de relevante sidene fant vi blant de k første treffene?
- **MRR@10** (Mean Reciprocal Rank): `1 / plasseringen` til første relevante treff. Første plass gir 1, andre plass 0.5 osv.
- **nDCG@10** (normalized Discounted Cumulative Gain): Hvert treff gir poeng etter hvor relevant det er (2 eller 1),
  men poengene «diskonteres» jo lenger ned treffet ligger. Summen normaliseres mot den perfekte rangeringen, så 1.0 er perfekt.

nDCG er den eneste av dem som bruker **graderingen** (2 = svarer direkte, 1 = delvis relevant), og den bryr seg om
*hele* rekkefølgen. Fun fact: alt dette står i kapittel 8 i boka – side 199–200 i PDF-en.

</details>

---

## Oppgave 1: Få tekst ut av PDF-en (15 min)

Implementer en første versjon av `setup_index()` og `process_pdf()` i `backend/sokemotor/indeksering.py`. Start enkelt:
**ett OpenSearch-dokument per side**. Trykk «Reindekser alt» i frontend når dere vil kjøre koden.

Søke-API-et må kunne si **hvilken fil** og **hvilken side** et treff kommer fra – sørg for at det blir med inn i indeksen.

**Spørsmål:**

- Hvilket bibliotek valgte dere, og hvorfor?
- Se på teksten dere fikk ut (f.eks. nederst i **Under panseret**, eller i Dev Tools). Hva er rart med den? Hva vil skape problemer for søket?
- Hvilke sider i boka er det lite vits i å søke i?

<details>
<summary>💭 Hint 1</summary>

Det finnes flere Python-biblioteker installert: `pypdf` (enkel), `pymupdf` (rask, kan hente ut bilder og tekstblokker
med koordinater) og `pdfplumber` (god på tabeller). Prøv gjerne to av dem på samme side og sammenlign.

Se etter: vannmerket øverst på hver side, topptekst med sidetall og kapittelnavn, ord som er delt med bindestrek over
linjeskift, rare tegn som `ﬁ` (én ligatur, ikke to bokstaver!), og ord i margen med store bokstaver.

</details>

<details>
<summary>📚 Hint 2</summary>

- PyMuPDF: `pymupdf.open(stream=pdf_bytes, filetype="pdf")`, og `page.get_text()` for hver side.
  [Dokumentasjon](https://pymupdf.readthedocs.io/en/latest/recipes-text.html)
- Ligaturer: `unicodedata.normalize("NFKC", text)` gjør `ﬁ` om til `fi`.
- Orddeling: `re.sub(r"(\w)-\n(\w)", r"\1\2", text)`
- Indeksering: [`helpers.bulk`](https://docs.opensearch.org/latest/clients/python-low-level/#performing-bulk-operations) i opensearch-py.
- Husk at sidetallet skal være **1-basert** (første side i PDF-en = 1), ikke det trykte sidetallet i boka!

</details>

<details>
<summary>✅ Løsningsforslag</summary>

```python
import re
import unicodedata

import pymupdf
from opensearchpy import helpers

NOISE = re.compile(r"^(Online edition \(c\)|2009 Cambridge UP|DRAFT!.*)$")


def setup_index(client):
    if client.indices.exists(index=INDEX_NAME):
        client.indices.delete(index=INDEX_NAME)
    client.indices.create(index=INDEX_NAME, body={
        "mappings": {"properties": {
            "filename": {"type": "keyword"},
            "page": {"type": "integer"},
            "text": {"type": "text"},
        }}
    })


def clean(raw):
    text = unicodedata.normalize("NFKC", raw)
    lines = [l.strip() for l in text.splitlines() if l.strip() and not NOISE.match(l.strip())]
    text = re.sub(r"(\w)-\n(\w)", r"\1\2", "\n".join(lines))
    return re.sub(r"\s+", " ", text)


def process_pdf(client, filename, pdf_bytes):
    pdf = pymupdf.open(stream=pdf_bytes, filetype="pdf")
    actions = [
        {"_index": INDEX_NAME, "_id": f"{filename}-{no}",
         "_source": {"filename": filename, "page": no, "text": clean(page.get_text())}}
        for no, page in enumerate(pdf, start=1)
    ]
    helpers.bulk(client, actions)
```

</details>

---

## Oppgave 2: Første søk med BM25 (15 min)

Implementer `search()` i `backend/sokemotor/sok.py` med et vanlig leksikalsk søk. Sjekk at det fungerer i fanen **Søk**,
og kjør evalueringen. Gi kjøringen et navn, så dere kan følge med på fremgangen i historikken.

**Spørsmål:**

- Hvilken score fikk dere? Hvilke spørsmål feiler, og hvorfor?
- Prøv å bytte analyzer på tekstfeltet (f.eks. `standard` vs. `english`). Hva skjer med scoren? Hvorfor?
- Søk etter et begrep som «Zipf». Hvorfor kommer innholdsfortegnelsen og stikkordregisteret så høyt?

<details>
<summary>💭 Hint 1</summary>

Husker dere analyzere fra møte 2? Boka er på engelsk. En analyzer med stemming gjør at «indexing», «indexes» og
«indexed» blir samme term. Husk å reindeksere etter at mappingen er endret!

</details>

<details>
<summary>📚 Hint 2</summary>

- [`english`-analyzeren](https://docs.opensearch.org/latest/analyzers/language-analyzers/english/)
- [`match`-query](https://docs.opensearch.org/latest/query-dsl/full-text/match/)
- `client.search(index=INDEX_NAME, body={...})` returnerer et svar der treffene ligger i `["hits"]["hits"]`.

</details>

<details>
<summary>✅ Løsningsforslag</summary>

I `setup_index()`: `"text": {"type": "text", "analyzer": "english"}`

```python
def search(client, query, k=10):
    response = client.search(index=INDEX_NAME, body={
        "size": k,
        "query": {"match": {"text": query}},
    })
    return [
        {
            "filename": hit["_source"]["filename"],
            "page": hit["_source"]["page"],
            "score": hit["_score"],
            "snippet": hit["_source"]["text"][:300],
        }
        for hit in response["hits"]["hits"]
    ]
```

</details>

---

## Oppgave 3: Skannede sider (15 min)

Ikke alle PDF-er er pene. I vår utgave av boka er ett kapittel **skannet**: sidene er bare bilder, uten tekstlag. For
en indeksering som bare henter ut tekst, finnes de ikke. Finn ut hvilke sider det gjelder, og gjør dem søkbare.

**Spørsmål:**

- Hvordan kan koden oppdage at en side er skannet, uten at noen ser på den?
- Hvilke spørsmål i dev-settet ble bedre?
- Se på OCR-teksten. Hva slags feil gjør den? Hva betyr de for BM25, og hva betyr de for vektorsøk?
- Hvor lang tid tar OCR per side? Hva ville det kostet å kjøre OCR på hele boka?

<details>
<summary>💭 Hint 1</summary>

- Sammenlign hvor mye tekst `get_text()` gir per side. Skrives det ut i loggen, ser dere fort et mønster.
- En skannet side har gjerne lite eller ingen tekst, men ett stort bilde som dekker hele siden.
- Sjekk evalueringen: hvilke spørsmål får 0, og hvilke sider står i fasiten for dem?
- OCR-programmet [Tesseract](https://github.com/tesseract-ocr/tesseract) er installert i imaget.

</details>

<details>
<summary>📚 Hint 2</summary>

- PyMuPDF kan kalle Tesseract direkte:
  `textpage = page.get_textpage_ocr(dpi=300, full=True, language="eng")`, og så `page.get_text(textpage=textpage)`.
  [Dokumentasjon](https://pymupdf.readthedocs.io/en/latest/recipes-ocr.html)
- `page.get_images()` gir bildene på en side.
- OCR tar omtrent ett sekund per side. Kjør den bare der det trengs.

</details>

<details>
<summary>✅ Løsningsforslag</summary>

```python
OCR_MIN_CHARS = 200  # mindre tekst enn dette + et bilde = trolig skannet


def page_text(page):
    """Teksten på en side, og om den kom fra OCR."""
    raw = page.get_text()
    if len(clean(raw)) >= OCR_MIN_CHARS or not page.get_images():
        return raw, False
    textpage = page.get_textpage_ocr(dpi=300, full=True, language="eng")
    return page.get_text(textpage=textpage), True
```

Bruk `page_text(page)` i stedet for `page.get_text()` i `process_pdf()`. Legg gjerne `"ocr": True/False` på
dokumentene, så kan dere se i indeksen (og i Dev Tools) hvilke sider som kom fra OCR.

</details>

---

## Oppgave 4: Chunking og passage retrieval (15 min)

En side i en lærebok kan handle om flere ting, og det viktigste avsnittet kan starte nederst på én side og fortsette
på neste. Del opp teksten i mindre biter (chunks), men husk at evalueringen – og brukeren – vil ha **sider** tilbake.

**Spørsmål:**

- Hvor store chunks valgte dere, og hvorfor? Hva skjer med scoren hvis dere gjør dem mye mindre eller mye større?
- Hva gjør dere når flere chunks fra samme side treffer? (Følg med på ⚠️ duplikater i evalueringen.)
- Hvilken strategi fra møte 4 er dette?

<details>
<summary>💭 Hint 1</summary>

Fra møte 4: **maxP** – en side rangeres etter sin *beste* passage. Dere kan enten bruke nøstede dokumenter
(`nested`) som på møte 4, eller indeksere hver chunk som et eget dokument med `page` som felt og slå sammen etterpå.

Overlapp mellom chunks gjør at en setning som krysser en chunk-grense ikke blir delt i to.

</details>

<details>
<summary>📚 Hint 2</summary>

- Med én chunk per dokument kan dere bruke [`collapse`](https://docs.opensearch.org/latest/search-plugins/collapse-search/)
  på `page`-feltet. Da får dere bare det beste treffet per side – maxP i én linje!
- Alternativt: hent f.eks. 50 chunks og slå dem sammen per side i Python.
- Med `nested`: se `score_mode: "max"` i [nested query](https://docs.opensearch.org/latest/query-dsl/joining/nested/).

</details>

<details>
<summary>✅ Løsningsforslag</summary>

```python
def chunk_words(text, size=120, overlap=30):
    words = text.split()
    step = size - overlap
    return [" ".join(words[i:i + size]) for i in range(0, max(len(words) - overlap, 1), step)]

# I process_pdf: ett dokument per chunk, med page og chunk-nummer i _id
actions = [
    {"_index": INDEX_NAME, "_id": f"{filename}-{no}-{i}",
     "_source": {"filename": filename, "page": no, "text": chunk}}
    for no, page in enumerate(pdf, start=1)
    for i, chunk in enumerate(chunk_words(clean(page.get_text())))
]
```

I `search()`:

```python
body = {
    "size": k,
    "query": {"match": {"text": query}},
    "collapse": {"field": "page"},
}
```

</details>

---

## Oppgave 5: Vektorsøk (20 min)

Mange spørsmål i dev-settet bruker andre ord enn boka. Legg til semantisk søk med embeddings.

Dere velger selv hvor embeddingene lages:

- **A) I applikasjonskoden:** Beregn vektorer i Python med `sentence-transformers` og send dem til OpenSearch
  sammen med teksten. I `search()` beregner dere en vektor for spørringen også.
- **B) I OpenSearch:** Registrer en modell i ML Commons og la en ingest pipeline lage vektorene ved indeksering,
  slik vi gjorde på møte 3.

**Spørsmål:**

- Hvorfor valgte dere A eller B? Hva er fordelene og ulempene med hver?
- Hvilken modell valgte dere? Hvorfor må modellen være den samme ved indeksering og søk?
- Hvilke spørsmål ble bedre med vektorsøk? Ble noen *dårligere*?
- Kjør et søk i **Under panseret**. Hvor lang tid tar embeddingen av spørringen, sammenlignet med selve kNN-søket?
  Hvorfor tar det første søket etter en kodeendring så mye lenger tid?

<details>
<summary>💭 Hint 1</summary>

Forhåndsnedlastede modeller (se `backend/shared/models.py`):

- `sentence-transformers/all-MiniLM-L6-v2` – rask og generell
- `BAAI/bge-small-en-v1.5` – trent spesielt for søk. Les [modellkortet](https://huggingface.co/BAAI/bge-small-en-v1.5)
  om hva som skal stå foran *spørringen*!

Begge gir vektorer med 384 dimensjoner. Legg modellnavnet i `sokemotor/felles.py`, så indeksering og søk
garantert bruker samme modell. Indekseringen tar et par minutter på CPU – start med noen få sider mens
dere tester.

</details>

<details>
<summary>📚 Hint 2</summary>

**A)**
- `sentence_model(name).encode(texts, normalize_embeddings=True)` gir en matrise med vektorer.
- [`knn_vector`-feltet](https://docs.opensearch.org/latest/field-types/supported-field-types/knn-vector/) krever
  `"settings": {"index": {"knn": True}}` på indeksen.
- [`knn`-query](https://docs.opensearch.org/latest/query-dsl/specialized/k-nn/)

**B)**
- Se `3 - semantisk søk/indexer/index_data.py` – der finnes all koden for å registrere modellen, lage ingest pipeline og
  `neural`-query.

</details>

<details>
<summary>✅ Løsningsforslag (A)</summary>

Mapping:

```python
"settings": {"index": {"knn": True}},
"mappings": {"properties": {
    # ... som før ...
    "text_vector": {
        "type": "knn_vector",
        "dimension": 384,
        "method": {"name": "hnsw", "engine": "faiss", "space_type": "innerproduct"},
    },
}}
```

I `process_pdf()`:

I `felles.py`:

```python
TEXT_MODEL = "BAAI/bge-small-en-v1.5"
```

```python
from shared.models import sentence_model
from sokemotor.felles import TEXT_MODEL

model = sentence_model(TEXT_MODEL)
vectors = model.encode([c["text"] for c in chunks], batch_size=64, normalize_embeddings=True)
# legg til "text_vector": vector.tolist() i _source for hver chunk
```

I `search()`:

```python
INSTRUCTION = "Represent this sentence for searching relevant passages: "
vector = sentence_model(TEXT_MODEL).encode(INSTRUCTION + query, normalize_embeddings=True)
body = {
    "size": k,
    "query": {"knn": {"text_vector": {"vector": vector.tolist(), "k": 50}}},
    "collapse": {"field": "page"},
}
```

</details>

---

## Oppgave 6: Hybridsøk (15 min)

Sammenlign tabellen i evalueringen for BM25 og vektorsøk. Dere vil trolig se at de feiler på *forskjellige* spørsmål.

**Spørsmål:**

- Hva kjennetegner spørsmålene der BM25 vinner? Og der vektorsøk vinner?
- Kan dere få det beste fra begge verdener?

<details>
<summary>💭 Hint 1</summary>

Scorene fra BM25 og vektorsøk er på helt forskjellige skalaer (BM25 kan være 25, cosinus er mellom 0 og 1),
så dere kan ikke bare legge dem sammen. To vanlige løsninger:

- **Normalisering:** skaler begge til 0–1 og ta et vektet snitt.
- **Reciprocal Rank Fusion (RRF):** se bort fra scorene og bruk bare *plasseringene*: `score = Σ 1 / (60 + rank)`.

</details>

<details>
<summary>📚 Hint 2</summary>

- OpenSearch har [`hybrid`-query](https://docs.opensearch.org/latest/query-dsl/compound/hybrid/), som brukes sammen med
  en search pipeline med [`normalization-processor`](https://docs.opensearch.org/latest/search-plugins/search-pipelines/normalization-processor/)
  eller [`score-ranker-processor`](https://docs.opensearch.org/latest/search-plugins/search-pipelines/score-ranker-processor/) (RRF).
- Search pipelinen kan opprettes i `setup_index()` med `client.transport.perform_request("PUT", "/_search/pipeline/<navn>", body=...)`.
- Alternativt: kjør to søk og gjør RRF selv i Python. Det er få linjer, og lett å forstå og justere.

</details>

<details>
<summary>✅ Løsningsforslag (RRF i Python)</summary>

```python
from collections import defaultdict

def rrf(rankings, k=10, rrf_k=60):
    scores, snippets = defaultdict(float), {}
    for hits in rankings:
        seen = []
        for hit in hits:
            key = (hit["_source"]["filename"], hit["_source"]["page"])
            if key in seen:
                continue  # maxP: bare beste chunk per side teller
            seen.append(key)
            scores[key] += 1 / (rrf_k + len(seen))
            snippets.setdefault(key, hit["_source"]["text"][:300])
    ranked = sorted(scores.items(), key=lambda kv: kv[1], reverse=True)[:k]
    return [{"filename": f, "page": p, "score": s, "snippet": snippets[(f, p)]} for (f, p), s in ranked]

bm25 = client.search(index=INDEX_NAME, body={"size": 50, "query": {"match": {"text": query}}})
dense = client.search(index=INDEX_NAME, body={"size": 50, "query": {"knn": {"text_vector": {"vector": vector, "k": 50}}}})
return rrf([bm25["hits"]["hits"], dense["hits"]["hits"]], k)
```

</details>

---

## Oppgave 7: Figurer og multimodalt søk (15 min)

Noen spørsmål i fasiten handler om figurer, f.eks. et skjermbilde eller et diagram. Boka har både rasterbilder og
figurer tegnet som vektorgrafikk. Hvordan kan dere gjøre figurene søkbare?

Mulige veier:

- **A) Bilde-embeddings:** Hent ut bildene fra PDF-en, og bruk en modell som CLIP som legger bilder og tekst i
  samme vektorrom (som på møte 4).
- **B) Figurtekst:** Hver figur har en bildetekst («Figure 19.4: The bowtie structure of the Web»). Den kan indekseres
  som et eget dokument eller felt, eventuelt sammen med teksten rundt figuren.
- **C) Generert beskrivelse:** La en visuell språkmodell (VLM) beskrive bildet med ord, og indekser beskrivelsen som tekst.

**Spørsmål:**

- Hvilken vei valgte dere? Hva koster den ved indeksering og ved søk?
- Hvorfor kan CLIP slite med figurene i en lærebok?
- Hvorfor fungerer kanskje B overraskende bra her – og når ville den ikke gjort det?

<details>
<summary>💭 Hint 1</summary>

- Bildetekstene i denne PDF-en starter med tegnet `◮`, f.eks. `◮Figure 9.1`. På de skannede sidene finnes
  figurtekstene bare i OCR-teksten, og der blir `◮` gjerne til `>`.
- En skannet side er *ett stort bilde* av hele siden. Bør det til CLIP?
- CLIP er trent på bilder fra nettet med tilhørende tekst – ikke på diagrammer med mye tekst i.
- Vektorgrafikk (linjer og bokser tegnet av PDF-en) er ikke bilder, men teksten i dem kommer ofte med i `get_text()`.

</details>

<details>
<summary>📚 Hint 2</summary>

- PyMuPDF: `page.get_images(full=True)` gir bildene på en side, og `pymupdf.Pixmap(pdf, xref)` henter et bilde, og
  `Image.open(io.BytesIO(pix.tobytes("png")))` (PIL) gjør det om til et bilde modellen kan ta imot. Hopp over bittesmå bilder (ikoner o.l.).
- `sentence_model("sentence-transformers/clip-ViT-B-32").encode([pil_image, ...])` gir bildevektorer (512 dim),
  og `.encode("a picture of a bike")` gir en tekstvektor i *samme* rom.
- Bruk et eget `knn_vector`-felt for bildevektorene, siden dimensjonen er forskjellig fra tekstvektorene.
- Alternativt kan hele sider rendres som bilder: `page.get_pixmap(dpi=72)`.

</details>

<details>
<summary>✅ Løsningsforslag (A + B)</summary>

```python
import io
from PIL import Image

CAPTION = re.compile(r"◮\s*((?:Figure|Table) \d+\.\d+.*?)(?:\n\n|$)", re.S)
clip = sentence_model("sentence-transformers/clip-ViT-B-32")

for no, page in enumerate(pdf, start=1):
    captions = " ".join(CAPTION.findall(unicodedata.normalize("NFKC", page.get_text())))
    for j, img in enumerate(page.get_images(full=True)):
        pix = pymupdf.Pixmap(pdf, img[0])
        if pix.n - pix.alpha >= 4:
            pix = pymupdf.Pixmap(pymupdf.csRGB, pix)  # CMYK → RGB
        if pix.width < 50 or pix.height < 50:
            continue
        image = Image.open(io.BytesIO(pix.tobytes("png"))).convert("RGB")
        images.append({"page": no, "text": captions, "image": image})

vectors = clip.encode([i["image"] for i in images], normalize_embeddings=True)
# indekser med "type": "image", "text": captions, "image_vector": vector.tolist()
```

I `search()` legges en tredje rangering til i RRF-en – et `knn`-søk på `image_vector` med
`clip.encode(query)` – gjerne med lavere vekt enn de to andre.

</details>

---

## Bonusoppgaver

### Bonus 1: Reranking

Hent f.eks. de 30 beste sidene fra hybridsøket, og ranger dem på nytt med en cross-encoder som ser på spørsmålet og
teksten *sammen*.

- `cross_encoder("cross-encoder/ms-marco-MiniLM-L-6-v2").predict([(query, text), ...])` i `shared.models`
- Hva skjer med scoren? Og med svartiden?

### Bonus 2: Finjuster

Prøv å vekte rangeringene i hybridsøket, endre chunk-størrelse, søke i flere felt, eller fjerne innholdsfortegnelsen
og stikkordregisteret fra indeksen. Hva gir mest? Pass på at dere ikke tilpasser dere for mye til dev-settet!

### Bonus 3: Highlighting

Vis hvilke ord som traff i snippeten med [highlighting](https://docs.opensearch.org/latest/search-plugins/searching-data/highlight/).
Frontend viser `snippet` som ren tekst – hvordan ville dere løst det?

### Bonus 4: Oppdateringer og sletting

Hva skjer hvis den samme PDF-en lastes opp to ganger? Eller en ny versjon? Hva burde skje?

---

## Avslutning: Det skjulte testsettet 🏆

På slutten av møtet åpner vi det skjulte testsettet. Skriv inn lagnavnet deres i fanen **Evaluering** og trykk
**Send til leaderboard 🏆**. Søket deres kjøres da mot testspørsmålene, og scoren dukker opp på leaderboardet på
storskjermen. Fasiten ligger bare på leaderboardet, så dere får se scoren, men ikke hvilke sider som var riktige.
Dere kan sende inn flere ganger – det er den beste innsendingen som teller.

**Til oppsummeringen:**

- Hva ga mest økning i score? Hva ga minst?
- Hvor stor var forskjellen mellom dev og test? Hva sier det om tilpasningen deres?
- Hva overrasket dere med parsingen?
