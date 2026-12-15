import { useEffect, useState } from "react";
import { api } from "../api.js";

export default function DocumentsPage() {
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
                <Status doc={d} />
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

function Status({ doc }) {
  if (doc.index_error) {
    return (
      <details>
        <summary className="badge bad">Feilet</summary>
        <pre className="small">{doc.index_error}</pre>
      </details>
    );
  }
  if (doc.indexed_at) {
    return (
      <span className="badge good">
        Indeksert {new Date(doc.indexed_at).toLocaleTimeString("no")}
      </span>
    );
  }
  return <span className="badge">Venter på indeksering</span>;
}
