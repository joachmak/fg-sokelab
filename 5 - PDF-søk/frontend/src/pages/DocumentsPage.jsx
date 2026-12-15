import { useEffect, useState } from "react";
import { api } from "../api.js";

export default function DocumentsPage({ mode }) {
  const solution = mode?.mode === "solution";
  const [docs, setDocs] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState(null);

  async function refresh() {
    try {
      setDocs(await api.documents());
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 3000);
    return () => clearInterval(timer);
  }, []);

  async function onUpload(e) {
    const file = e.target.files[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      await api.upload(file);
      await refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  async function onReindex() {
    await api.reindex();
    await refresh();
  }

  return (
    <section>
      <div className="toolbar">
        <label className="button">
          {uploading ? "Laster opp …" : "Last opp PDF"}
          <input
            type="file"
            accept="application/pdf"
            hidden
            onChange={onUpload}
          />
        </label>
        <button onClick={onReindex} disabled={docs.length === 0}>
          Reindekser alt
        </button>
      </div>
      <p className="muted">
        PDF-ene lagres i Postgres. Indekseringsmodulen sjekker jevnlig etter nye
        dokumenter. «Reindekser alt» markerer alle som ikke-indeksert, slik at
        <code>setup_index()</code> og <code>process_pdf()</code> kjøres på nytt.
        Følg med i loggen med <code>docker compose logs -f indexer</code>.
      </p>
      {error && <div className="error">{error}</div>}

      <table className="table">
        <thead>
          <tr>
            <th>Fil</th>
            <th>Størrelse</th>
            <th>Lastet opp</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {docs.map((d) => (
            <tr key={d.id}>
              <td>{d.filename}</td>
              <td>{(d.size_bytes / 1e6).toFixed(1)} MB</td>
              <td>{new Date(d.uploaded_at).toLocaleTimeString("no")}</td>
              <td>
                <Status doc={d} solution={solution} />
              </td>
            </tr>
          ))}
          {docs.length === 0 && (
            <tr>
              <td colSpan={4} className="muted">
                Ingen dokumenter enda
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </section>
  );
}

// Med løsningsforslaget aktivt vises statusen for løsningsforslagets indeks
function Status({ doc, solution }) {
  const error = solution ? doc.solution_error : doc.index_error;
  const indexedAt = solution ? doc.solution_indexed_at : doc.indexed_at;
  const startedAt = solution ? doc.solution_indexing_started_at : doc.indexing_started_at;

  if (error) {
    return (
      <details>
        <summary className="badge bad">Feilet</summary>
        <pre className="small">{error}</pre>
      </details>
    );
  }
  if (indexedAt) {
    return (
      <span className="badge good">
        {solution && "🎓 "}Indeksert {new Date(indexedAt).toLocaleTimeString("no")}
      </span>
    );
  }
  if (startedAt) {
    const seconds = Math.max(0, Math.round((Date.now() - new Date(startedAt)) / 1000));
    return (
      <span className="badge indexing">
        <span className="spinner" aria-hidden="true" />
        Indekserer … {seconds} s
      </span>
    );
  }
  return <span className="badge">Venter på indeksering</span>;
}
