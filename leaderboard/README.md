# Søkelab – leaderboard

Leaderboard for det skjulte testsettet i «5 - PDF-søk». Fasiten ligger bare her: gruppenes backend henter
spørsmålene (`GET /api/testset`), kjører søket og sender sidene tilbake (`POST /api/submit`). Scoren regnes ut her
med `lib/evaluation.ts`, en eksakt port av `backend/api/evaluation.py`. Hold de to like.

## Deploy til Vercel

1. Importer repoet i Vercel og sett **Root Directory** = `leaderboard`.
2. **Storage → Marketplace → Upstash Redis** (gratis). Koble den til prosjektet; `KV_REST_API_URL`/`KV_REST_API_TOKEN` settes automatisk.
3. Legg inn miljøvariabler:
   - `ADMIN_TOKEN` – et tilfeldig hemmelig token
   - `TEST_QRELS_JSON` – innholdet i `5 - PDF-søk/fasilitator/test-qrels.json`:
     `python3 -c 'import json;print(json.dumps(json.load(open("fasilitator/test-qrels.json"))))' | pbcopy`
4. Redeploy, og sett riktig URL som standardverdi for `LEADERBOARD_URL` i `5 - PDF-søk/docker-compose.yml`.

## På møtet

```sh
# Åpne testsettet (gruppene kan nå trykke «Send til leaderboard 🏆»)
curl -X POST $URL/api/admin -H "Authorization: Bearer $ADMIN_TOKEN" -d '{"open":true}'
# Steng
curl -X POST $URL/api/admin -H "Authorization: Bearer $ADMIN_TOKEN" -d '{"open":false}'
# Nullstill alle innsendinger (f.eks. etter testing)
curl -X POST $URL/api/admin -H "Authorization: Bearer $ADMIN_TOKEN" -d '{"reset":true}'
```

Vis `$URL` på storskjermen. Siden oppdaterer seg hvert 5. sekund. Innsendinger fra løsningsforslaget (🎓) vises
nederst og teller ikke med i rangeringen.

## Lokalt

```sh
npm install
cp .env.example .env.local   # fyll inn (TEST_QRELS_JSON kan godt være dev-qrels.json for testing)
npm run dev
```

Vil du bare se hvordan siden ser ut med mange lag? `npm run dev:mock` trenger verken Redis eller `.env.local`,
og fyller leaderboardet med mock-innsendinger (`lib/mock.ts`). Alt ligger i minnet og forsvinner når serveren stoppes.

Start labben med `LEADERBOARD_URL=http://host.docker.internal:3000 docker compose up -d api` for å peke mot den lokale.
