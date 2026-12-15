#!/usr/bin/env bash
# Laster ned «Introduction to Information Retrieval» (Manning, Raghavan & Schütze),
# som forfatterne har gjort fritt tilgjengelig på nett.
# Boka ligger ikke i repoet – den er © Cambridge University Press.
set -euo pipefail

cd "$(dirname "$0")/.."
OUT="iir.pdf"
OFFICIAL="https://nlp.stanford.edu/IR-book/pdf/irbookonlinereading.pdf"
ARCHIVE="https://web.archive.org/web/2023id_/${OFFICIAL}"

if [ -f "$OUT" ]; then
  echo "$OUT finnes allerede."
else
  echo "Laster ned fra $OFFICIAL ..."
  if ! curl -fL --connect-timeout 15 -o "$OUT" "$OFFICIAL"; then
    echo "Fikk ikke kontakt med Stanford – prøver kopien i Internet Archive ..."
    curl -fL --connect-timeout 15 -o "$OUT" "$ARCHIVE"
  fi
fi

# Gjør et kapittel om til «skannede» sider uten tekstlag – en del av utfordringen.
# Kjøres i backend-imaget (bygges automatisk første gang), så du trenger ikke
# Python-pakker lokalt. Gjør ingenting hvis PDF-en allerede er behandlet.
echo "Lager skannede sider ..."
docker compose run --rm --no-deps -v "$(pwd):/work" -w /work api python scripts/lag-skannet-pdf.py "$OUT"

echo "Ferdig: $(pwd)/$OUT – last den opp i frontend på http://localhost:5173"
