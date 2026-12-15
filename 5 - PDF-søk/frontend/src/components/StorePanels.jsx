// Ferdig: hva ligger i Postgres og i OpenSearch-indeksen?
import { forwardRef, useEffect, useState } from "react";
import { api } from "../api.js";
import JsonTree from "./JsonTree.jsx";
import { fmtBytes, fmtNumber } from "./format.js";

export const PostgresPanel = forwardRef(function PostgresPanel({ overview }, ref) {
  const pg = overview?.postgres;
  return (
    <section className="panel" ref={ref} id="postgres">
      <h2>🐘 Postgres – applikasjonsdatabasen</h2>
      <p className="muted">
        PDF-ene lagres som <code>BYTEA</code> i tabellen <code>documents</code> når de lastes opp. Indekseringsmodulen
        poller etter rader der <code>indexed_at IS NULL</code>, kaller <code>process_pdf()</code> og setter{" "}
        <code>indexed_at</code> når den er ferdig. Søket bruker <em>ikke</em> Postgres – bare OpenSearch.
      </p>
      {overview?.mode?.mode === "solution" && (
        <p className="small muted">
          🎓 Løsningsforslaget holder rede på sin egen indeksering i kolonnene <code>solution_indexed_at</code> og{" "}
          <code>solution_error</code> (ikke vist), så kolonnene under gjelder fortsatt deres kode.
        </p>
      )}
      {!pg && <p className="muted">Laster …</p>}
      {pg && !pg.ok && <div className="error">{pg.error}</div>}
      {pg?.ok && (
        <table className="table">
          <thead>
            <tr>
              <th>id</th>
              <th>filename</th>
              <th>content</th>
              <th>uploaded_at</th>
              <th>indexed_at</th>
              <th>index_error</th>
            </tr>
          </thead>
          <tbody>
            {pg.documents.map((d) => (
              <tr key={d.id}>
                <td>{d.id}</td>
                <td>{d.filename}</td>
                <td>{fmtBytes(d.size_bytes)}</td>
                <td>{new Date(d.uploaded_at).toLocaleString("no")}</td>
                <td>
                  {d.indexed_at ? (
                    <span className="badge good">{new Date(d.indexed_at).toLocaleString("no")}</span>
                  ) : (
                    <span className="badge">NULL – venter</span>
                  )}
                </td>
                <td>
                  {d.index_error ? (
                    <details>
                      <summary className="badge bad">Feil</summary>
                      <pre className="small">{d.index_error}</pre>
                    </details>
                  ) : (
                    <span className="muted">NULL</span>
                  )}
                </td>
              </tr>
            ))}
            {pg.documents.length === 0 && (
              <tr>
                <td colSpan={6} className="muted">
                  Tabellen er tom – last opp en PDF i fanen Dokumenter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      )}
    </section>
  );
});

function flattenMapping(properties, prefix = "") {
  const rows = [];
  for (const [name, def] of Object.entries(properties || {})) {
    const path = prefix + name;
    const details = [];
    if (def.analyzer) details.push(`analyzer: ${def.analyzer}`);
    if (def.search_analyzer) details.push(`search_analyzer: ${def.search_analyzer}`);
    if (def.dimension) details.push(`${def.dimension} dim`);
    if (def.method) {
      details.push([def.method.name, def.method.engine, def.method.space_type].filter(Boolean).join(" · "));
    }
    if (def.space_type) details.push(def.space_type);
    if (def.fields) details.push(`multi-felt: ${Object.keys(def.fields).map((f) => `${path}.${f}`).join(", ")}`);
    rows.push({ path, type: def.type || (def.properties ? "object" : "?"), details: details.join(" · ") });
    if (def.properties) rows.push(...flattenMapping(def.properties, `${path}.`));
  }
  return rows;
}

const TYPE_HELP = {
  text: "Analyseres til termer – brukes i fulltekstsøk (BM25)",
  keyword: "Lagres som én eksakt verdi – filtrering, aggregering, collapse",
  integer: "Tall",
  knn_vector: "Vektor for kNN-søk (embeddings)",
  nested: "Liste med objekter som indekseres som egne under-dokumenter",
};

export const OpenSearchPanel = forwardRef(function OpenSearchPanel({ overview, focusDoc }, ref) {
  const os = overview?.opensearch;
  const indices = os?.indices || [];
  const [index, setIndex] = useState(null);
  const current = index && indices.some((i) => i.name === index) ? index : overview?.index?.name;
  const details = current && overview?.index?.name === current ? overview.index : null;

  return (
    <section className="panel" ref={ref} id="opensearch">
      <h2>🔎 OpenSearch – søkeindeksen</h2>
      <p className="muted">
        Det er dette <code>search()</code> søker i. Alt som ligger her har <code>process_pdf()</code> lagt inn. Mappingen
        bestemmer hvordan hvert felt lagres og kan søkes i.
      </p>
      {!os && <p className="muted">Laster …</p>}
      {os && !os.ok && <div className="error">{os.error}</div>}
      {os?.ok && indices.length === 0 && (
        <div className="notice">
          Ingen indekser enda. <code>setup_index()</code> lager indeksen første gang en PDF skal indekseres.
        </div>
      )}
      {indices.length > 0 && (
        <div className="index-chips">
          {indices.map((i) => (
            <button key={i.name} className={i.name === current ? "chip active" : "chip"} onClick={() => setIndex(i.name)}>
              {i.name} <span className="muted">· {fmtNumber(i.docs)} dok · {fmtBytes(i.size_bytes)}</span>
            </button>
          ))}
        </div>
      )}
      {current && details && !details.error && (
        <>
          <h3>Mapping</h3>
          <table className="table">
            <thead>
              <tr>
                <th>Felt</th>
                <th>Type</th>
                <th>Detaljer</th>
              </tr>
            </thead>
            <tbody>
              {flattenMapping(details.mapping.properties).map((r) => (
                <tr key={r.path}>
                  <td><code>{r.path}</code></td>
                  <td title={TYPE_HELP[r.type]}>{r.type}</td>
                  <td className="muted">{r.details || TYPE_HELP[r.type] || ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <details className="raw">
            <summary>Rå mapping og settings</summary>
            <div className="two-col">
              <JsonTree title="mappings" data={details.mapping} openDepth={3} />
              <JsonTree title="settings" data={details.settings} openDepth={3} />
            </div>
          </details>
        </>
      )}
      {current && current !== overview?.index?.name && (
        <p className="muted small">Mapping vises bare for hovedindeksen «{overview?.index_name}».</p>
      )}
      {current && <DocBrowser index={current} focusDoc={focusDoc} />}
    </section>
  );
});

function DocBrowser({ index, focusDoc }) {
  const [offset, setOffset] = useState(0);
  const [pageFilter, setPageFilter] = useState("");
  const [docId, setDocId] = useState("");
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const size = 5;

  useEffect(() => {
    if (focusDoc && focusDoc.index === index) {
      setDocId(focusDoc.id);
      setPageFilter("");
      setOffset(0);
    }
  }, [focusDoc, index]);

  useEffect(() => {
    let cancelled = false;
    const page = pageFilter.trim() === "" ? undefined : Number(pageFilter);
    api.inspect
      .docs(index, { offset, size, page: Number.isFinite(page) ? page : undefined, doc_id: docId || undefined })
      .then((d) => !cancelled && (setData(d), setError(null)))
      .catch((e) => !cancelled && (setData(null), setError(e.message)));
    return () => {
      cancelled = true;
    };
  }, [index, offset, pageFilter, docId]);

  const firstFile = data?.docs?.[0]?._source?.filename;
  const pageNo = pageFilter.trim() === "" ? null : Number(pageFilter);

  return (
    <>
      <h3>Dokumenter i «{index}»</h3>
      <div className="toolbar">
        <label className="field">
          Side
          <input
            type="number"
            min="1"
            value={pageFilter}
            onChange={(e) => {
              setPageFilter(e.target.value);
              setDocId("");
              setOffset(0);
            }}
            placeholder="alle"
          />
        </label>
        <label className="field grow">
          _id
          <input
            value={docId}
            onChange={(e) => {
              setDocId(e.target.value);
              setOffset(0);
            }}
            placeholder="f.eks. iir.pdf-117-0"
          />
        </label>
        {!docId && data && (
          <span className="pager">
            <button className="secondary-btn" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - size))}>
              ←
            </button>
            <span className="muted">
              {data.total === 0 ? 0 : offset + 1}–{Math.min(offset + size, data.total)} av {fmtNumber(data.total)}
            </span>
            <button className="secondary-btn" disabled={offset + size >= data.total} onClick={() => setOffset(offset + size)}>
              →
            </button>
          </span>
        )}
      </div>
      {error && <div className="error">{error}</div>}
      <div className={pageNo && firstFile ? "doc-browser with-page" : "doc-browser"}>
        {pageNo && firstFile && (
          <img className="page-preview" src={api.pageImageUrl(firstFile, pageNo, 80)} alt={`Side ${pageNo}`} />
        )}
        <div className="doc-list">
          {data?.docs.map((d) => (
            <div key={d._id} className="doc-card">
              <div className="doc-head">
                <code>{d._id}</code>
                {d._source?.page !== undefined && <span className="badge">side {d._source.page}</span>}
                {d._source?.type && <span className="badge">{String(d._source.type)}</span>}
              </div>
              <JsonTree data={d._source} openDepth={1} title="_source" />
            </div>
          ))}
          {data && data.docs.length === 0 && <p className="muted">Ingen dokumenter.</p>}
        </div>
      </div>
    </>
  );
}
