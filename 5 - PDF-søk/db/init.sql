-- Applikasjonsdatabasen. PDF-ene lagres her når de lastes opp i frontend,
-- og indekseringsmodulen henter dem herfra.
CREATE TABLE documents (
    id          SERIAL PRIMARY KEY,
    filename    TEXT        NOT NULL,
    content     BYTEA       NOT NULL,
    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    indexed_at  TIMESTAMPTZ,          -- NULL = ikke indeksert enda
    index_error TEXT                  -- feilmelding hvis indekseringen feilet
);
