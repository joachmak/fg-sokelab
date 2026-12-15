// Ferdig: stegene et søk går gjennom, som en tidslinje (waterfall) med
// request og respons for hvert steg.
import { api } from "../api.js";
import JsonTree from "./JsonTree.jsx";
import { describeQuery, fmtMs, fmtNumber, textOf } from "./format.js";

const KIND_LABELS = {
  request: "HTTP",
  search: "Deres kode",
  load: "Modell-lasting",
  model: "Modell",
  opensearch: "OpenSearch",
  custom: "Eget steg",
  return: "Resultat",
  error: "Feil",
};

export default function StepTimeline({ steps, totalMs, activeIdx, expanded, onToggle, onHover, onOpenDoc }) {
  return (
    <ol className="steps" onMouseLeave={() => onHover(null)}>
      {steps.map((step, i) => (
        <li
          key={step.key}
          className={["step", `kind-${step.kind}`, activeIdx === i && "active", expanded.has(i) && "open"]
            .filter(Boolean)
            .join(" ")}
          onMouseEnter={() => onHover(i)}
        >
          <button className="step-head" onClick={() => onToggle(i)} aria-expanded={expanded.has(i)}>
            <span className="step-no">{i + 1}</span>
            <span className="step-text" style={{ paddingLeft: (step.depth || 0) * 14 }}>
              <span className="step-kind">{KIND_LABELS[step.kind]}</span>
              <span className="step-title">{step.title}</span>
              {step.subtitle && <span className="step-sub">{step.subtitle}</span>}
            </span>
            <Bar step={step} totalMs={totalMs} />
            <span className="step-ms">{step.ms !== undefined ? fmtMs(step.ms) : ""}</span>
            <span className="step-caret">{expanded.has(i) ? "▾" : "▸"}</span>
          </button>
          {expanded.has(i) && (
            <div className="step-body">
              <StepDetails step={step} onOpenDoc={onOpenDoc} />
            </div>
          )}
        </li>
      ))}
    </ol>
  );
}

function Bar({ step, totalMs }) {
  if (step.start_ms === undefined || !totalMs) return <span className="bar-track empty" />;
  const left = Math.min(100, (step.start_ms / totalMs) * 100);
  const width = Math.max(0.6, Math.min(100 - left, ((step.duration_ms || 0) / totalMs) * 100));
  return (
    <span className="bar-track" title={`starter etter ${fmtMs(step.start_ms)}, varer ${fmtMs(step.duration_ms)}`}>
      <span className="bar" style={{ left: `${left}%`, width: `${width}%` }} />
    </span>
  );
}

function StepDetails({ step, onOpenDoc }) {
  const s = step.span;
  switch (step.kind) {
    case "request":
      return (
        <>
          <p>
            Nettleseren sendte spørringen til søke-API-et, og ventet <strong>{fmtMs(step.ms)}</strong> på svar.
            Serveren brukte <strong>{fmtMs(step.serverMs)}</strong> av dette – resten (
            {fmtMs(Math.max(0, step.ms - step.serverMs))}) er nettverk, JSON og nettleseren.
          </p>
          <pre className="code">{step.url}</pre>
          <p className="muted small">
            Søk-fanen bruker <code>GET /api/search</code>, som kaller nøyaktig samme <code>run_search()</code> i{" "}
            <code>api/main.py</code>. Her bruker vi en variant som også tar med sporingen.
          </p>
        </>
      );
    case "search":
      return (
        <>
          {step.solution ? (
            <p>
              <code>api/main.py</code> kaller <code>search(client, query, k)</code> i{" "}
              <code>fasilitator/losning/sok.py</code> – <strong>løsningsforslaget</strong>, fordi bryteren er slått
              på. Alt under dette steget skjer inne i funksjonen.
            </p>
          ) : (
            <p>
              <code>api/main.py</code> kaller <code>search(client, query, k)</code> i <code>sokemotor/sok.py</code> – koden
              dere skriver. Alt under dette steget skjer inne i funksjonen deres.
            </p>
          )}
          <div className="facts">
            <Fact label="Total tid i search()" value={fmtMs(s.duration_ms)} />
            <Fact label="OpenSearch-kall" value={`${step.osCount} · ${fmtMs(step.osMs)}`} />
            <Fact label="Modellkall" value={`${step.modelCount} · ${fmtMs(step.modelMs)}`} />
            <Fact
              label="Ren Python (alt annet)"
              value={fmtMs(Math.max(0, s.duration_ms - step.osMs - step.modelMs))}
              help="Tid i search() som ikke gikk til OpenSearch eller modeller: parsing, sammenslåing, sortering …"
            />
          </div>
          <JsonTree title="Argumenter" data={s.request} />
        </>
      );
    case "load":
      return (
        <p>
          Modellen <code>{s.request?.model}</code> lastes inn i minnet første gang den brukes i API-prosessen. Det
          tar tid, men skjer bare én gang – neste søk slipper dette steget (helt til API-et starter på nytt, f.eks.
          når dere lagrer en .py-fil).
        </p>
      );
    case "model":
      return <ModelDetails span={s} />;
    case "opensearch":
      return <OpenSearchDetails span={s} onOpenDoc={onOpenDoc} />;
    case "custom":
      return (
        <p>
          Et eget steg dere har målt med <code>with span("{s.name}"):</code> fra <code>shared.tracing</code>.
        </p>
      );
    case "error":
      return <ErrorDetails error={step.error} />;
    case "return":
      return <ResultsDetails results={step.results} />;
    default:
      return null;
  }
}

function Fact({ label, value, help }) {
  return (
    <div className="fact" title={help}>
      <div className="fact-label">{label}</div>
      <div className="fact-value">{value}</div>
    </div>
  );
}

function ModelDetails({ span }) {
  const out = span.response || {};
  const dims = out.shape?.[out.shape.length - 1];
  return (
    <>
      <p>
        Teksten sendes gjennom <code>{span.request?.model}</code>
        {dims ? (
          <>
            {" "}og blir til en vektor med <strong>{dims} dimensjoner</strong>. Vektoren brukes i et kNN-søk – dokumenter
            med vektorer som peker i samme retning regnes som like.
          </>
        ) : (
          "."
        )}
      </p>
      <div className="two-col">
        <JsonTree title="Input" data={span.request} />
        <JsonTree title="Output" data={out} />
      </div>
      {span.error && <ErrorDetails error={span.error} />}
    </>
  );
}

function OpenSearchDetails({ span, onOpenDoc }) {
  const body = span.request?.body;
  const queryDesc = describeQuery(body?.query);
  const hits = (span.response?.hits?.hits || []).filter((h) => h && h._id !== undefined);
  return (
    <>
      <div className="facts">
        <Fact label="Kall" value={`${span.request?.method} ${span.request?.url}`} />
        {queryDesc && <Fact label="Query" value={queryDesc} />}
        {span.took_ms !== undefined && (
          <Fact label="Tid i OpenSearch (took)" value={fmtMs(span.took_ms)}
                help="Tiden OpenSearch selv brukte på å utføre søket" />
        )}
        <Fact label="Tid i klienten" value={fmtMs(span.duration_ms)}
              help="Fra opensearch-py sendte forespørselen til svaret var parset – inkluderer nettverk og JSON" />
        {span.hits_total !== undefined && (
          <Fact label="Treff" value={`${fmtNumber(span.hits_total)} totalt · ${span.hits_returned} returnert`} />
        )}
      </div>
      {span.error && <ErrorDetails error={span.error} />}
      {hits.length > 0 && <HitsTable hits={hits} onOpenDoc={onOpenDoc} />}
      <div className="two-col">
        <JsonTree title="Request – sendt til OpenSearch" data={span.request} openDepth={4} />
        <JsonTree title="Respons fra OpenSearch" data={span.response ?? span.response_body ?? null} openDepth={1} />
      </div>
    </>
  );
}

function HitsTable({ hits, onOpenDoc }) {
  return (
    <div className="hits-wrap">
      <table className="table hits">
        <thead>
          <tr>
            <th>#</th>
            <th>_score</th>
            <th>Side</th>
            <th>_id</th>
            <th>Tekst</th>
          </tr>
        </thead>
        <tbody>
          {hits.map((h, i) => (
            <tr key={`${h._id}-${i}`}>
              <td>{i + 1}</td>
              <td>{typeof h._score === "number" ? h._score.toFixed(3) : "–"}</td>
              <td>{h._source?.page ?? "–"}</td>
              <td>
                <button className="link id-link" onClick={() => onOpenDoc(h._index, h._id)} title="Se dokumentet i indeksen">
                  {h._id}
                </button>
              </td>
              <td className="hit-text">{textOf(h._source?.text).slice(0, 160)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ErrorDetails({ error }) {
  if (!error) return null;
  if (error.type === "NotImplementedError") {
    return (
      <div className="notice">
        🚧 {error.message}
        <div className="small muted">
          Når funksjonen er implementert, vil dere se alle OpenSearch-kallene den gjør her.
        </div>
      </div>
    );
  }
  return (
    <>
      {error.hint && <div className="notice">💡 {error.hint}</div>}
      <div className="error">
        <strong>{error.type}: {error.message}</strong>
        {error.traceback && <pre>{error.traceback}</pre>}
      </div>
    </>
  );
}

function ResultsDetails({ results }) {
  if (!Array.isArray(results)) return null;
  const list = results.filter((r) => r && !("__more__" in r));
  return (
    <>
      <p>
        <code>search()</code> returnerte en liste med {list.length} treff. Det er denne listen frontend viser og
        evalueringen bruker – bare <code>filename</code> og <code>page</code> teller for scoren.
      </p>
      <ol className="results compact">
        {list.map((hit, i) => (
          <li key={i} className="result">
            {hit.filename && hit.page && (
              <img className="thumb" loading="lazy" src={api.pageImageUrl(hit.filename, hit.page)} alt={`Side ${hit.page}`} />
            )}
            <div className="result-body">
              <div className="result-title">
                <span className="rank">#{i + 1}</span> Side {hit.page ?? "?"}
                <span className="muted"> · {hit.filename}</span>
                {typeof hit.score === "number" && <span className="score">score {hit.score.toFixed(4)}</span>}
              </div>
              {hit.snippet && <p className="snippet">{textOf(hit.snippet).slice(0, 300)}</p>}
            </div>
          </li>
        ))}
      </ol>
      <JsonTree title="Rå returverdi" data={results} openDepth={1} />
    </>
  );
}
