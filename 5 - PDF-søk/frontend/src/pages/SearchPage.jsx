import { useState } from "react";
import { api } from "../api.js";

export default function SearchPage() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [elapsed, setElapsed] = useState(null);
  const [preview, setPreview] = useState(null);

  async function onSubmit(e) {
    e.preventDefault();
    if (!query.trim()) return;
    setLoading(true);
    setError(null);
    const started = performance.now();
    try {
      const body = await api.search(query);
      setResults(body.results);
      setElapsed(Math.round(performance.now() - started));
    } catch (err) {
      setResults(null);
      setError(err);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section>
      <form className="search-form" onSubmit={onSubmit}>
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Søk i boka, f.eks. «how does BM25 normalize document length?»"
        />
        <button disabled={loading}>{loading ? "Søker …" : "Søk"}</button>
      </form>

      {error && <ErrorBox error={error} />}

      {results && (
        <p className="muted">
          {results.length} treff på {elapsed} ms
        </p>
      )}

      <ol className="results">
        {results?.map((hit, i) => (
          <li key={`${hit.filename}-${hit.page}-${i}`} className="result">
            <img
              className="thumb"
              loading="lazy"
              src={api.pageImageUrl(hit.filename, hit.page)}
              alt={`Side ${hit.page}`}
              onClick={() => setPreview(hit)}
            />
            <div className="result-body">
              <div className="result-title">
                <span className="rank">#{i + 1}</span> Side {hit.page}
                <span className="muted"> · {hit.filename}</span>
                {typeof hit.score === "number" && (
                  <span className="score">score {hit.score.toFixed(3)}</span>
                )}
              </div>
              {hit.snippet && <p className="snippet">{hit.snippet}</p>}
            </div>
          </li>
        ))}
      </ol>

      {preview && (
        <div className="modal" onClick={() => setPreview(null)}>
          <img src={api.pageImageUrl(preview.filename, preview.page, 110)} alt="" />
        </div>
      )}
    </section>
  );
}

export function ErrorBox({ error }) {
  if (error.status === 501) {
    return (
      <div className="notice">
        🚧 {error.message}
      </div>
    );
  }
  return (
    <div className="error">
      <strong>Noe gikk galt</strong>
      <pre>{error.message}</pre>
    </div>
  );
}
