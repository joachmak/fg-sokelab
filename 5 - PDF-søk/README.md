# Møte 5: Bygg en PDF-søketjeneste

Praktisk repetisjon av alt vi har lært i Søkelab: leksikalsk søk, indeksering, semantisk søk, passage retrieval og
multimodalt søk – pluss to nye ting: **evaluering** og **hybridsøk**.

Vi bygger en søketjeneste for læreboka [*Introduction to Information Retrieval*](https://nlp.stanford.edu/IR-book/)
(Manning, Raghavan & Schütze, Cambridge University Press 2008), som forfatterne har gjort fritt tilgjengelig på nett.

👉 **Oppgavene står i [OPPGAVER.md](OPPGAVER.md).**

## Kom i gang

```bash
./scripts/download-book.sh   # laster ned iir.pdf (ligger ikke i repoet) og gjør noen sider om til «skannede»
                             # – bygger backend-imaget første gang, så det tar en stund
docker compose up --build    # første bygg tar en stund – gjør det gjerne før møtet!
```

| Tjeneste | URL |
|---|---|
| Frontend (søk, opplasting, evaluering) | http://localhost:5173 |
| 🔬 Under panseret – følg et søk gjennom systemet | http://localhost:5173/#insight |
| Søke-API (FastAPI, med Swagger på `/docs`) | http://localhost:8000/docs |
| OpenSearch Dashboards (Dev Tools) | http://localhost:5601 |
| OpenSearch | http://localhost:9200 |
| Postgres | `localhost:5432`, bruker/passord/db: `sokelab` |

## Arkitektur

```
                 ┌──────────────┐  last opp PDF   ┌──────────────┐
                 │   Frontend   │ ──────────────▶ │   Søke-API   │ ──┐ lagrer PDF
                 │  (React)     │ ◀────────────── │  (FastAPI)   │   │
                 └──────────────┘   søk / eval    └──────┬───────┘   ▼
                                                         │     ┌──────────────┐
                                        sokemotor/sok.py │     │   Postgres   │
                                                ✏️ TODO   │     │ (app-database)│
                                                         ▼     └──────┬───────┘
                                                  ┌──────────────┐    │ poller hvert 15. s
                                                  │  OpenSearch  │    ▼
                                                  │   (tom!)     │ ◀─ ┌──────────────┐
                                                  └──────────────┘    │  Indekserer  │
                                                                      │   (worker)   │
                                                                      └──────────────┘
                                                        sokemotor/indeksering.py ✏️ TODO
```

1. **Frontend** laster opp PDF-en til **søke-API-et**, som lagrer den i **Postgres** (applikasjonsdatabasen).
2. **Indekseringsmodulen** sjekker Postgres jevnlig etter nye PDF-er, og kaller `process_pdf()` for hver av dem.
3. Frontend sender søk til **søke-API-et**, som kaller `search()`.
4. **Evalueringen** kjører en rekke spørsmål gjennom `search()` og sammenligner med en fasit.

## 🔬 Under panseret

Fanen **Under panseret** i frontend gir oversikt over hele tjenesten. Skriv en spørring, og se den gå gjennom
arkitekturen steg for steg:

- hvilke OpenSearch-kall `search()` gjør – med query-JSON-en som sendes og responsen som kommer tilbake,
- hvilke modeller som kalles (og hvor lang tid det tar å laste dem første gang),
- hvor lang tid hvert steg tar, og hva `search()` til slutt returnerer,
- hva som ligger i Postgres og i søkeindeksen (mapping og dokumenter).

Sporingen skjer automatisk i den ferdige koden (`shared/tracing.py`) – dere trenger ikke endre noe. Vil dere måle et
eget steg, kan dere bruke `with span("navn"):` fra `shared.tracing`.

## Hva dere skal endre

Alt er koblet sammen og kjører, men søkelogikken mangler. Alt dere skal skrive, ligger i **én mappe: `backend/sokemotor/`**.

> 🧭 **Dere står helt fritt.** Endre indeksnavn, mapping og analyzere, bruk flere indekser, ingest- og search
> pipelines, egne filer i `backend/sokemotor/`, nye modeller – hva dere vil. Evalueringen sender bare spørringen inn i
> `search(client, query, k)` og ser på hvilke `filename` og `page` som kommer tilbake, så den virker uansett hvordan
> dere bygger resten. Det eneste dere må holde fast ved, er **signaturen og returformatet til `search()`** (se
> kontrakten under), og at PDF-en er lastet opp som `iir.pdf`. Nye pip-pakker legges i `backend/requirements.txt`
> og krever `docker compose up --build`.


| Fil | Ansvar |
|---|---|
| [`backend/sokemotor/indeksering.py`](backend/sokemotor/indeksering.py) | `setup_index()` lager indeksen, `process_pdf()` gjør en PDF om til dokumenter i OpenSearch |
| [`backend/sokemotor/sok.py`](backend/sokemotor/sok.py) | `search()` gjør en spørring om til en rangert liste med sider |
| [`backend/sokemotor/felles.py`](backend/sokemotor/felles.py) | Det som må være likt ved indeksering og søk: indeksnavn, modellnavn, tekstrensing, chunking … |

Resten er ferdig, men les gjerne koden:

| Fil | Hva |
|---|---|
| `backend/indexer/worker.py` | Synk-løkken som poller Postgres |
| `backend/api/main.py` | API-endepunktene |
| `backend/api/evaluation.py` | Utregning av nDCG@10, MRR@10 og Recall@k |
| `backend/api/inspect.py` | Endepunktene bak «Under panseret» |
| `backend/shared/` | Konfig, databasetilgang, OpenSearch-klient, modell-lasting og sporing |
| `backend/data/dev-qrels.json` | Fasiten for dev-settet |
| `frontend/` | React-appen |

### Kontrakten for `search()`

`search()` skal returnere en liste med treff på **side-nivå**, sortert med det beste treffet først:

```python
[{"filename": "iir.pdf", "page": 117, "score": 12.3, "snippet": "..."}, ...]
```

`page` er **1-basert sidenummer i PDF-en** – altså sidetallet PDF-leseren viser, ikke sidetallet som er trykt i boka
(de er forskjøvet med 37 sider). Samme side bør bare forekomme én gang.

## Nyttige tips

- **Koden lastes inn på nytt automatisk** når dere lagrer. API-et er klart med en gang. Indekseringen kjøres ikke
  på nytt av seg selv – trykk **«Reindekser alt»** i fanen Dokumenter.
- Følg med på indekseringen: `docker compose logs -f indexer`
- Feil fra `search()` vises i frontend, og fullstendig i `docker compose logs -f api`.
- Se hva som faktisk ligger i indeksen med Dev Tools i Dashboards: `GET iir/_search`
- Begynne helt på nytt: `docker compose down -v`
- Gruppenavnet settes første gang dere åpner nettsiden, og lagres i `backend/gruppenavn.txt` (ikke i Docker-volumene,
  så det overlever restart og `down -v`). Det kan ikke endres fra appen – slett fila hvis det må endres.

## For fasilitator

- Det skjulte testsettet ligger i `fasilitator/test-qrels.json`, som **ikke** sjekkes inn i git (se `.gitignore`).
  Del det på slutten av møtet.
- Et komplett løsningsforslag (hybridsøk med RRF + CLIP) ligger i `fasilitator/losning/`. Kopier `indeksering.py`
  og `sok.py` inn i `backend/sokemotor/` for å teste. Det scorer ~0.72 nDCG@10 på dev og ~0.77 på test
  (uten OCR: ~0.61 og ~0.74).
- `scripts/lag-skannet-pdf.py` (kjøres av `download-book.sh`) gjør kapittel 19, PDF-side 458–479, om til «skannede»
  bilder uten tekstlag. Det rammer d05, d06 og d13 i dev og t07 og t08 i test, som alle får 0 uten OCR (Oppgave 3).
  Skriptet er deterministisk, så alle får nøyaktig samme PDF.
- Enklere: slå på bryteren **«Løsningsforslaget»** øverst i **Under panseret**. Da bruker hele appen (Søk, Evaluering
  og Under panseret) `fasilitator/losning/` i stedet for deltakernes kode, uten at noen filer kopieres. Løsningen
  indekserer til en egen indeks (`iir-losning`), så deltakernes indeks `iir` ikke blir rørt. Første gang bryteren slås
  på, bygger indekseringsmodulen indeksen (et par minutter); etter det er byttet umiddelbart. Mappen monteres inn i
  containerne via `docker-compose.yml` – uten mappen er bryteren deaktivert.
