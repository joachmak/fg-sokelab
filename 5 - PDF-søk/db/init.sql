-- Applikasjonsdatabasen. PDF-ene lagres her når de lastes opp i frontend,
-- og indekseringsmodulen henter dem herfra.
CREATE TABLE documents (
    id          SERIAL PRIMARY KEY,
    filename    TEXT        NOT NULL,
    content     BYTEA       NOT NULL,
    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    indexed_at  TIMESTAMPTZ,          -- NULL = ikke indeksert enda
    index_error TEXT,                 -- feilmelding hvis indekseringen feilet
    indexing_started_at TIMESTAMPTZ   -- satt mens indekseringen pågår (spinner i frontend)
);

-- Brukes av bryteren «Løsningsforslaget» i frontend (opprettes også av
-- shared/db.py:ensure_schema(), så eksisterende databaser fungerer).
ALTER TABLE documents
    ADD COLUMN solution_indexed_at TIMESTAMPTZ,
    ADD COLUMN solution_error      TEXT,
    ADD COLUMN solution_indexing_started_at TIMESTAMPTZ;

CREATE TABLE app_settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
