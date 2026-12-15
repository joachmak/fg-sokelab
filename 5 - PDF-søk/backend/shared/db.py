"""Ferdig: tilgang til applikasjonsdatabasen (Postgres), der PDF-ene lagres."""

from contextlib import contextmanager

import psycopg
from psycopg.rows import dict_row

from shared.config import DATABASE_URL


@contextmanager
def connect():
    with psycopg.connect(DATABASE_URL, row_factory=dict_row, autocommit=True) as conn:
        yield conn


def list_documents() -> list[dict]:
    with connect() as conn:
        return conn.execute(
            """
            SELECT id, filename, octet_length(content) AS size_bytes,
                   uploaded_at, indexed_at, index_error, indexing_started_at,
                   solution_indexed_at, solution_error, solution_indexing_started_at
            FROM documents ORDER BY id
            """
        ).fetchall()


def insert_document(filename: str, content: bytes) -> int:
    with connect() as conn:
        row = conn.execute(
            "INSERT INTO documents (filename, content) VALUES (%s, %s) RETURNING id",
            (filename, content),
        ).fetchone()
        return row["id"]


def get_latest_content_by_filename(filename: str) -> bytes | None:
    with connect() as conn:
        row = conn.execute(
            "SELECT content FROM documents WHERE filename = %s ORDER BY id DESC LIMIT 1",
            (filename,),
        ).fetchone()
        return row["content"] if row else None


def pending_documents() -> list[dict]:
    """Dokumenter som ikke er indeksert enda (og ikke har feilet)."""
    with connect() as conn:
        return conn.execute(
            """
            SELECT id, filename FROM documents
            WHERE indexed_at IS NULL AND index_error IS NULL
            ORDER BY id
            """
        ).fetchall()


def indexed_count() -> int:
    with connect() as conn:
        return conn.execute(
            "SELECT count(*) AS n FROM documents WHERE indexed_at IS NOT NULL"
        ).fetchone()["n"]


def get_content(doc_id: int) -> bytes:
    with connect() as conn:
        return conn.execute(
            "SELECT content FROM documents WHERE id = %s", (doc_id,)
        ).fetchone()["content"]


def mark_indexed(doc_id: int) -> None:
    with connect() as conn:
        conn.execute(
            "UPDATE documents SET indexed_at = now(), index_error = NULL, indexing_started_at = NULL WHERE id = %s",
            (doc_id,),
        )


def mark_failed(doc_id: int, error: str) -> None:
    with connect() as conn:
        conn.execute(
            "UPDATE documents SET index_error = %s, indexing_started_at = NULL WHERE id = %s", (error, doc_id)
        )


def request_reindex() -> None:
    """Markerer alle dokumenter som ikke-indeksert, så workeren tar dem på nytt."""
    with connect() as conn:
        conn.execute("UPDATE documents SET indexed_at = NULL, index_error = NULL, indexing_started_at = NULL")


def mark_indexing(doc_id: int | None, solution: bool = False) -> None:
    """Markerer at indekseringen av et dokument er i gang (vises som spinner i frontend).

    doc_id=None nullstiller markeringen, f.eks. hvis workeren ble avbrutt midt i en indeksering.
    """
    column = "solution_indexing_started_at" if solution else "indexing_started_at"
    with connect() as conn:
        if doc_id is None:
            conn.execute(f"UPDATE documents SET {column} = NULL")
        else:
            conn.execute(f"UPDATE documents SET {column} = now() WHERE id = %s", (doc_id,))


def unmark_indexing(doc_id: int, solution: bool = False) -> None:
    column = "solution_indexing_started_at" if solution else "indexing_started_at"
    with connect() as conn:
        conn.execute(f"UPDATE documents SET {column} = NULL WHERE id = %s", (doc_id,))


# ---------------------------------------------------------------------------
# Modus (deltakernes kode eller løsningsforslaget) – brukes av bryteren i frontend
# ---------------------------------------------------------------------------

def ensure_schema() -> None:
    """Legger til tabeller/kolonner som kom etter init.sql, så gamle volumer fungerer."""
    with connect() as conn:
        conn.execute(
            "CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)"
        )
        conn.execute(
            """
            ALTER TABLE documents
                ADD COLUMN IF NOT EXISTS solution_indexed_at TIMESTAMPTZ,
                ADD COLUMN IF NOT EXISTS solution_error TEXT,
                ADD COLUMN IF NOT EXISTS indexing_started_at TIMESTAMPTZ,
                ADD COLUMN IF NOT EXISTS solution_indexing_started_at TIMESTAMPTZ
            """
        )


def get_mode() -> str:
    with connect() as conn:
        row = conn.execute("SELECT value FROM app_settings WHERE key = 'mode'").fetchone()
        return row["value"] if row else "participant"


def set_mode(mode: str) -> None:
    with connect() as conn:
        conn.execute(
            """
            INSERT INTO app_settings (key, value) VALUES ('mode', %s)
            ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
            """,
            (mode,),
        )


def solution_pending() -> list[dict]:
    with connect() as conn:
        return conn.execute(
            """
            SELECT id, filename FROM documents
            WHERE solution_indexed_at IS NULL AND solution_error IS NULL
            ORDER BY id
            """
        ).fetchall()


def solution_counts() -> dict:
    with connect() as conn:
        return conn.execute(
            """
            SELECT count(*) AS total,
                   count(solution_indexed_at) AS indexed,
                   count(solution_error) AS failed,
                   count(*) FILTER (WHERE solution_indexed_at IS NULL AND solution_error IS NULL) AS pending
            FROM documents
            """
        ).fetchone()


def mark_solution_indexed(doc_id: int) -> None:
    with connect() as conn:
        conn.execute(
            "UPDATE documents SET solution_indexed_at = now(), solution_error = NULL,"
            " solution_indexing_started_at = NULL WHERE id = %s",
            (doc_id,),
        )


def mark_solution_failed(doc_id: int, error: str) -> None:
    with connect() as conn:
        conn.execute(
            "UPDATE documents SET solution_error = %s, solution_indexing_started_at = NULL WHERE id = %s",
            (error, doc_id),
        )


def reset_solution_index() -> None:
    with connect() as conn:
        conn.execute(
            "UPDATE documents SET solution_indexed_at = NULL, solution_error = NULL,"
            " solution_indexing_started_at = NULL"
        )
