# Oppgaver: Passage Retrieval

## Forutsetninger

- [ ] Docker og Docker Compose er installert
- [ ] Du har kjørt `docker compose up --build` og ser "Indexing completed" i loggen
- [ ] OpenSearch Dashboards er tilgjengelig på http://localhost:5601
- [ ] Du har åpnet Dev Tools i OpenSearch Dashboards (hamburger-meny → Dev Tools)

## Introduksjon

I denne oppgaven skal du lære om **passage retrieval** - en søketeknikk som forbedrer søkekvalitet for lange dokumenter ved å:

1. **Dele dokumenter** i mindre passages (tekstutdrag)
2. **Søke i passages** i stedet for hele dokumentet
3. **Returnere dokumenter** rangert etter deres beste passage (maxP-strategi)

Dette gir mer presise søkeresultater fordi søkemotoren kan finne og rangere spesifikke relevante tekstutdrag, selv i lange dokumenter hvor bare en liten del er relevant.

---

## Oppgave 1: Utforsk datastrukturen (5 min)

Først skal vi se hvordan dokumentene er strukturert med nøstede passages.

### 1.1 Hent ett dokument

Kjør denne queryen for å se strukturen på et dokument med flere passages:

```json
GET wikipedia-passages/_search
{
  "size": 1,
  "query": {
    "match": {
      "title": "Lofoten"
    }
  }
}
```

**Spørsmål:**

- Hvilke felter har dokumentet?
- Hvor mange passages har dette dokumentet?
- Hva inneholder hvert passage-objekt?

<details>
<summary>💡 Hint</summary>

Se på `_source`-feltet i svaret. Legg merke til:

- `title`, `url`, `full_text` (hele artikkelen)
- `passages` (en array med nøstede dokumenter)

Hvert passage har:

- `text` - teksten i denne passagen
- `number` - passagenummeret (0, 1, 2, ...)

</details>

<details>
<summary>✅ Løsning</summary>

Dokumentet har følgende struktur:

```json
{
  "title": "Lofoten",
  "url": "https://no.wikipedia.org/wiki/Lofoten",
  "full_text": "... hele artikkelteksten ...",
  "passages": [
    {
      "text": "... første passage (ca. 80 ord) ...",
      "number": 0
    },
    {
      "text": "... andre passage (ca. 80 ord) ...",
      "number": 1
    },
    {
      "text": "... tredje passage (ca. 80 ord) ...",
      "number": 2
    }
  ]
}
```

Lofoten-artikkelen har **3 passages** fordi teksten er delt opp i chunks på ca. 80 ord hver med 15 ords overlapp.

Dette er en **nøstet dokument-struktur** hvor passages er lagret som nøstede objekter inni hoveddokumentet. Dette lar oss søke i passages individuelt mens vi returnerer hele dokumentet.

</details>

---

## Oppgave 2: Standard dokumentsøk (5 min)

Nå skal vi gjøre et vanlig søk i hele dokumentet som baseline for sammenligning.

### 2.1 Søk i full_text

Kjør dette søket som ser etter artikler om fjell og natur:

```json
GET wikipedia-passages/_search
{
  "query": {
    "match": {
      "full_text": "fjell natur"
    }
  }
}
```

**Spørsmål:**

- Hvilke dokumenter får du i resultatet?
- Hva er scoren til det beste dokumentet?
- Hvorfor får du akkurat disse resultatene?

<details>
<summary>💡 Hint</summary>

Se på `hits.hits` i svaret. Hvert treff har:

- `_score` - relevansscoren
- `_source.title` - tittelen på artikkelen

Prøv å finn hvor i artikkelen ordene "fjell" og "natur" forekommer.

</details>

<details>
<summary>✅ Løsning</summary>

Du skal få treff på flere artikler, inkludert **Lofoten**, **Nærøyfjorden**, **Trolltunga** og andre som inneholder ordene "fjell" og/eller "natur".

Eksempel fra Nærøyfjorden:

- "Fjorden er omgitt av bratte fjellsider"
- "spektakulære naturopplevelser"

Dette er et **søk på dokumentnivå** hvor hele dokumentet scorer basert på alle forekomster av søkeordene. Selv om de relevante ordene bare forekommer i én del av teksten, blir hele dokumentet rangert basert på dette.

Problemet med denne tilnærmingen:

- Lange dokumenter som bare nevner søkeordene i forbifarten kan score høyt
- Det er vanskelig å se _hvor_ i dokumentet de relevante ordene finnes
- Irrelevante deler av dokumentet påvirker scoren

</details>

---

## Oppgave 3: Passage retrieval (10 min)

Nå skal vi gjøre det samme søket, men i passages i stedet for hele dokumentet.

### 3.1 Skriv en nøstet spørring

For å søke i nøstede passages må vi bruke en **nøstet spørring** (nested query). Prøv å skriv denne queryen selv:

**Mål:** Søk etter "fjell natur" i `passages.text` og vis hvilke passages som matcher.

**Dokumentasjon:** [OpenSearch Nested Query](https://docs.opensearch.org/latest/query-dsl/joining/nested/)

<details>
<summary>💡 Hint 1</summary>

En nested query har denne strukturen:

```json
{
  "query": {
    "nested": {
      "path": "passages",
      "query": {
        // ... din query her ...
      },
      "inner_hits": {}
    }
  }
}
```

- `path`: navnet på det nøstede feltet (i vårt tilfelle "passages")
- `query`: søket du vil kjøre mot passage-objektene
- `inner_hits`: vis hvilke passages som matcher

</details>

<details>
<summary>💡 Hint 2</summary>

Inne i den nøstede spørringen trenger du et match-søk på `passages.text`:

```json
"query": {
  "match": {
    "passages.text": "fjell natur"
  }
}
```

</details>

<details>
<summary>✅ Løsning</summary>

Her er den komplette queryen:

```json
GET wikipedia-passages/_search
{
  "query": {
    "nested": {
      "path": "passages",
      "query": {
        "match": {
          "passages.text": "fjell natur"
        }
      },
      "inner_hits": {
        "size": 5
      }
    }
  }
}
```

Når du kjører denne får du:

- Treff på dokumenter som har passages med "fjell" og/eller "natur"
- Under hver hit, i `inner_hits.passages.hits.hits`, ser du hvilke **spesifikke passages** som matcher
- Du kan se den faktiske teksten i de matchende passages

**Hva skjer her?**

1. OpenSearch søker i hver passage individuelt
2. Hvis en passage matcher, inkluderes hoveddokumentet i resultatet
3. `inner_hits` viser deg hvilke passages som faktisk matcher og deres score
4. Dette gir deg **kontekst** - du ser nøyaktig hvor i dokumentet de relevante ordene finnes!

**Prøv dette:**

- Se på `inner_hits` i responsen
- Legg merke til at du ser den faktiske passage-teksten som matcher
- Sammenlign passage-scoren med dokument-scoren

</details>

### 3.2 Bruk maxP for dokumentranking

Nå har vi søkt i passages, men dokumentscoren er fortsatt basert på alle passages. Vi vil rangere dokumenter basert på deres **beste passage** (maxP-strategi).

Legg til `score_mode: "max"` i den nøstede spørringen:

<details>
<summary>✅ Løsning</summary>

```json
GET wikipedia-passages/_search
{
  "query": {
    "nested": {
      "path": "passages",
      "query": {
        "match": {
          "passages.text": "fjell natur"
        }
      },
      "score_mode": "max",
      "inner_hits": {
        "size": 5
      }
    }
  }
}
```

**Hva gjør `score_mode: "max"`?**

- Uten denne: dokumentscoren er gjennomsnittet (eller summen) av alle passage-scores
- Med `"max"`: dokumentscoren er scoren til den **beste** passagen

Dette er **maxP-strategien** fra presentasjonen!

**Fordeler:**

- Dokumenter rangeres etter hvor relevant deres beste passage er
- Lange dokumenter med mange irrelevante passages blir ikke "straffet"
- Korte, presise treff rangeres høyere

</details>

---

## Bonusoppgaver

Hvis du har tid, prøv disse:

### Bonus 1: Eksperimenter med chunk-størrelse

Se på `index_data.py` - den bruker chunks på 80 ord med 15 ords overlapp. Hva tror du skjer hvis du:

- Gjør chunks mindre (40 ord)?
- Gjør chunks større (150 ord)?
- Fjerner overlapp helt?
- Øker overlapp til 30 ord?

**For å teste dette:**

1. Åpne `indexer/index_data.py` og endre parametrene i `chunk_text()` funksjonen (linje 61)
2. Re-indekser dataene ved å kjøre:
   ```bash
   docker compose build indexer && docker compose up --no-deps indexer
   ```
3. Når du ser "Indexing completed", test søk med samme queries som tidligere
4. Sammenlign resultatene - hvordan påvirker chunk-størrelsen relevansen?

### Bonus 2: Søk i både title og passages

Prøv å kombinere søk i title og passages med en `bool` query:

```json
{
  "query": {
    "bool": {
      "should": [
        {
          "match": {
            "title": {
              "query": "ditt søk",
              "boost": 2.0
            }
          }
        },
        {
          "nested": {
            "path": "passages",
            "query": {
              "match": {
                "passages.text": "ditt søk"
              }
            },
            "score_mode": "max"
          }
        }
      ]
    }
  }
}
```

Hva gjør `boost: 2.0` på title-søket?

### Bonus 3: Highlighting

Legg til highlighting for å se matchende ord markert:

```json
{
  "query": { ... },
  "highlight": {
    "fields": {
      "passages.text": {}
    }
  }
}
```
