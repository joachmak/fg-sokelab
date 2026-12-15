// Ferdig: «Under panseret» – skriv en spørring og se hvordan den går gjennom
// søketjenesten, hva hvert steg gjør, og hvor lang tid det tar.
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api.js";
import FlowDiagram, { formatEdgeMs } from "../components/FlowDiagram.jsx";
import StepTimeline from "../components/StepTimeline.jsx";
import ModeSwitch from "../components/ModeSwitch.jsx";
import SolutionExplainer from "../components/SolutionExplainer.jsx";
import { OpenSearchPanel, PostgresPanel } from "../components/StorePanels.jsx";
import { fmtMs } from "../components/format.js";

const EXAMPLES = [
  "how does BM25 normalize document length?",
  "Zipf's law",
  "inverted index",
  "bowtie structure of the web",
];

const STEP_DELAY_MS = 650;

const NODE_INFO = {
  frontend: {
    text: "React-appen dere ser nå. Den snakker bare med søke-API-et – aldri direkte med OpenSearch eller Postgres.",
    file: "frontend/src/",
  },
  api: {
    text: "FastAPI-appen. Tar imot søk fra frontend og kaller search(), tar imot opplastede PDF-er og lagrer dem i Postgres, og kjører evalueringen. Ferdig – dere trenger ikke endre den.",
    file: "backend/api/main.py",
  },
  search: {
    text: "Søkemodulen – her skriver dere kode. Gjør en spørring om til en rangert liste med sider ved å kalle OpenSearch (og kanskje modeller). Kjør et søk over for å se nøyaktig hvilke kall den gjør.",
    file: "backend/sokemotor/sok.py",
  },
  models: {
    text: "Embedding-modeller (sentence-transformers, CLIP) og cross-encodere. Brukes både ved indeksering (vektorer for dokumentene) og ved søk (vektor for spørringen). Samme modell må brukes begge steder! I tillegg er OCR-programmet Tesseract installert, for skannede sider – det kalles via PyMuPDF (page.get_textpage_ocr()), ikke via shared/models.py.",
    file: "backend/shared/models.py",
  },
  opensearch: {
    text: "Søkemotoren. Lagrer dokumentene som process_pdf() har laget, i en invertert indeks (for BM25) og i vektorindekser (for kNN). Se innholdet nederst på siden.",
    file: "http://localhost:9200",
    scroll: "opensearch",
  },
  postgres: {
    text: "Applikasjonsdatabasen. PDF-ene lagres her når de lastes opp. Den er «sannheten» – indeksen kan alltid bygges på nytt herfra.",
    file: "db/init.sql",
    scroll: "postgres",
  },
  worker: {
    text: "Synk-løkken. Spør Postgres jevnlig om nye PDF-er (indexed_at IS NULL), kjører setup_index() første gang og process_pdf() for hver PDF, og markerer dem som indeksert.",
    file: "backend/indexer/worker.py",
    scroll: "postgres",
  },
  pipeline: {
    text: "Indekseringsmodulen – her skriver dere kode. setup_index() lager indeksen med mapping, process_pdf() parser PDF-en, deler den opp og sender dokumenter til OpenSearch.",
    file: "backend/sokemotor/indeksering.py",
    scroll: "opensearch",
  },
};

// Når løsningsforslaget er aktivt, beskriver boksene for koden løsningen
const SOLUTION_NODE_INFO = {
  search: {
    text: "Løsningsforslaget: hybridsøk. Spørringen encodes med bge og CLIP, og det kjøres tre søk (BM25, kNN på tekst, kNN på bilder) som slås sammen per side med Reciprocal Rank Fusion.",
    file: "fasilitator/losning/sok.py",
    scroll: "losning",
  },
  pipeline: {
    text: "Løsningsforslaget: PDF-en leses side for side, teksten renses og deles i overlappende chunks, bildene hentes ut, og alt får embeddings før det bulk-indekseres.",
    file: "fasilitator/losning/indeksering.py",
    scroll: "losning",
  },
};

function buildSteps(trace, clientMs, url) {
  const spans = trace.spans;
  const root = spans.find((s) => s.type === "search" && s.parent === null);
  const solution = trace.mode === "solution";
  const children = spans.filter((s) => s !== root);
  const depthOf = (s) => {
    let d = 0;
    let p = s.parent;
    while (p !== null && p !== root?.id) {
      d += 1;
      p = spans[p]?.parent ?? null;
    }
    return d;
  };
  const osSpans = children.filter((s) => s.type === "opensearch");
  const modelSpans = children.filter((s) => s.type === "model" || s.type === "load");

  const steps = [
    {
      key: "request",
      kind: "request",
      node: "api",
      edge: "fe-api",
      title: "Nettleseren sender spørringen til søke-API-et",
      subtitle: `«${trace.query}»`,
      ms: clientMs,
      serverMs: trace.total_ms,
      url,
    },
  ];

  if (root) {
    steps.push({
      key: "search",
      kind: "search",
      node: "search",
      edge: "api-search",
      title: "main.py kaller search(client, query, k)",
      subtitle: solution ? "fasilitator/losning/sok.py (løsningsforslaget)" : "sokemotor/sok.py",
      solution,
      ms: root.duration_ms,
      start_ms: root.start_ms,
      duration_ms: root.duration_ms,
      span: root,
      osCount: osSpans.length,
      osMs: osSpans.reduce((a, s) => a + (s.duration_ms || 0), 0),
      modelCount: modelSpans.length,
      modelMs: modelSpans.reduce((a, s) => a + (s.duration_ms || 0), 0),
    });
  }

  for (const s of children) {
    const base = { key: `span-${s.id}`, span: s, ms: s.duration_ms, start_ms: s.start_ms, duration_ms: s.duration_ms, depth: depthOf(s) };
    if (s.type === "opensearch") {
      const hits = s.hits_total !== undefined ? `${s.hits_returned} av ${s.hits_total} treff` : s.status ? `HTTP ${s.status}` : "";
      steps.push({
        ...base,
        kind: "opensearch",
        node: "opensearch",
        edge: "search-os",
        title: s.name,
        subtitle: [s.took_ms !== undefined && `took ${s.took_ms} ms`, hits].filter(Boolean).join(" · "),
      });
    } else if (s.type === "model" || s.type === "load") {
      steps.push({
        ...base,
        kind: s.type,
        node: "models",
        edge: "search-models",
        title: s.type === "load" ? s.name : `${s.name}`,
        subtitle: s.type === "model" && s.response?.shape ? `→ vektor ${JSON.stringify(s.response.shape)}` : "",
      });
    } else {
      steps.push({ ...base, kind: "custom", node: "search", title: s.name });
    }
  }

  if (trace.error) {
    steps.push({
      key: "error",
      kind: "error",
      node: "search",
      edge: "api-search",
      returning: true,
      title: trace.error.type === "NotImplementedError" ? "search() er ikke implementert enda" : `search() kastet ${trace.error.type}`,
      subtitle: trace.error.message,
      error: trace.error,
    });
  } else {
    const n = Array.isArray(trace.results) ? trace.results.filter((r) => r && !("__more__" in r)).length : 0;
    steps.push({
      key: "return",
      kind: "return",
      node: "frontend",
      edge: ["api-search", "fe-api"],
      returning: true,
      title: `search() returnerer ${n} treff til frontend`,
      results: trace.results,
    });
  }
  return steps;
}

export default function InsightPage({ mode, onModeChange }) {
  const [query, setQuery] = useState("");
  const [k, setK] = useState(10);
  const [overview, setOverview] = useState(null);
  const [trace, setTrace] = useState(null);
  const [clientMs, setClientMs] = useState(null);
  const [requestUrl, setRequestUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState(null);
  const [playIdx, setPlayIdx] = useState(null);
  const [hoverIdx, setHoverIdx] = useState(null);
  const [expanded, setExpanded] = useState(new Set());
  const [selected, setSelected] = useState(null);
  const [focusDoc, setFocusDoc] = useState(null);
  const pgRef = useRef(null);
  const osRef = useRef(null);
  const solRef = useRef(null);
  const solutionActive = mode?.mode === "solution";

  // Live status for diagrammet
  useEffect(() => {
    let cancelled = false;
    const load = () =>
      api.inspect
        .overview()
        .then((o) => !cancelled && setOverview(o))
        .catch(() => {});
    load();
    const timer = setInterval(load, 4000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [mode?.mode]);

  // Nytt modus = gammelt spor er ikke lenger relevant
  useEffect(() => {
    setTrace(null);
    setPlayIdx(null);
  }, [mode?.mode]);

  const steps = useMemo(() => (trace ? buildSteps(trace, clientMs, requestUrl) : []), [trace, clientMs, requestUrl]);

  // Spill av stegene ett for ett i diagrammet
  useEffect(() => {
    if (playIdx === null) return;
    if (playIdx >= steps.length - 1) {
      const t = setTimeout(() => setPlayIdx(null), STEP_DELAY_MS * 1.5);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setPlayIdx(playIdx + 1), STEP_DELAY_MS);
    return () => clearTimeout(t);
  }, [playIdx, steps.length]);

  async function run(q) {
    const text = (q ?? query).trim();
    if (!text) return;
    setQuery(text);
    setLoading(true);
    setFetchError(null);
    const url = api.inspect.traceUrl(text, k);
    const started = performance.now();
    try {
      const body = await api.inspect.trace(text, k);
      const ms = performance.now() - started;
      setClientMs(ms);
      setRequestUrl(`POST ${url}`);
      setTrace(body);
      // Åpne det første interessante steget automatisk
      const built = buildSteps(body, ms, url);
      const firstOs = built.findIndex((s) => s.kind === "opensearch" || s.kind === "error");
      setExpanded(new Set(firstOs >= 0 ? [firstOs] : []));
      setPlayIdx(0);
    } catch (err) {
      setFetchError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const playing = playIdx !== null;
  const activeIdx = hoverIdx ?? playIdx;
  const activeStep = activeIdx !== null ? steps[activeIdx] : null;
  const shownUpTo = playing ? playIdx : steps.length - 1;

  const visited = new Set();
  steps.slice(0, shownUpTo + 1).forEach((s) => [].concat(s.edge || []).forEach((e) => visited.add(e)));

  const { edgeLabels, nodeLabels } = useMemo(() => {
    const edges = {};
    const nodes = {};
    if (!trace) return { edgeLabels: edges, nodeLabels: nodes };
    const done = steps.slice(0, shownUpTo + 1);
    const total = (kind) => done.filter((s) => kind.includes(s.kind));
    const req = done.find((s) => s.kind === "request");
    const search = done.find((s) => s.kind === "search");
    const os = total(["opensearch"]);
    const models = total(["model", "load"]);
    if (req) {
      edges["fe-api"] = fmtMs(req.ms);
      nodes.frontend = `⏱ rundtur ${fmtMs(req.ms)}`;
      nodes.api = `⏱ server ${fmtMs(trace.total_ms)}`;
    }
    if (search) {
      edges["api-search"] = fmtMs(search.ms);
      nodes.search = `⏱ ${fmtMs(search.ms)}`;
    }
    if (os.length) {
      const ms = os.reduce((a, s) => a + s.ms, 0);
      edges["search-os"] = formatEdgeMs(ms, os.length);
      nodes.opensearch = `⏱ ${os.length} kall · ${fmtMs(ms)}`;
    }
    if (models.length) {
      const ms = models.reduce((a, s) => a + s.ms, 0);
      edges["search-models"] = formatEdgeMs(ms, models.length);
      nodes.models = `⏱ ${models.length} kall · ${fmtMs(ms)}`;
    }
    return { edgeLabels: edges, nodeLabels: nodes };
  }, [trace, steps, shownUpTo]);

  function toggle(i) {
    const next = new Set(expanded);
    next.has(i) ? next.delete(i) : next.add(i);
    setExpanded(next);
  }

  function select(id) {
    setSelected(selected === id ? null : id);
  }

  function scrollTo(target) {
    const ref = { postgres: pgRef, opensearch: osRef, losning: solRef }[target];
    ref?.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function openDoc(index, id) {
    setFocusDoc({ index, id, at: Date.now() });
    scrollTo("opensearch");
  }

  const info = selected && ((solutionActive && SOLUTION_NODE_INFO[selected]) || NODE_INFO[selected]);

  return (
    <section className="insight">
      <div className="insight-intro">
        <h2>Under panseret</h2>
        <p className="muted">
          Skriv en spørring og følg den gjennom søketjenesten: hvilke moduler den passerer, hvilke kall{" "}
          <code>search()</code> gjør mot OpenSearch, hva som sendes og kommer tilbake – og hvor lang tid alt tar.
        </p>
      </div>

      <ModeSwitch status={mode} onChange={onModeChange} onExplain={() => scrollTo("losning")} />

      <form
        className="search-form"
        onSubmit={(e) => {
          e.preventDefault();
          run();
        }}
      >
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Skriv en spørring og se hva som skjer …"
        />
        <label className="k-input" title="Antall treff search() skal returnere">
          k
          <input type="number" min="1" max="100" value={k} onChange={(e) => setK(Number(e.target.value) || 10)} />
        </label>
        <button disabled={loading}>{loading ? "Sporer …" : "Spor søket"}</button>
      </form>
      <div className="examples">
        <span className="muted small">Prøv:</span>
        {EXAMPLES.map((ex) => (
          <button key={ex} className="chip" onClick={() => run(ex)} disabled={loading}>
            {ex}
          </button>
        ))}
        {trace && !playing && (
          <button className="chip" onClick={() => setPlayIdx(0)}>
            ▶ Spill av igjen
          </button>
        )}
      </div>

      {fetchError && (
        <div className="error">
          <strong>Kunne ikke kjøre søket</strong>
          <pre>{fetchError}</pre>
        </div>
      )}

      <div className={loading ? "diagram-card loading" : "diagram-card"}>
        <FlowDiagram
          overview={overview}
          activeStep={activeStep}
          visited={visited}
          edgeLabels={edgeLabels}
          nodeLabels={nodeLabels}
          selected={selected}
          onSelect={select}
        />
        <div className="diagram-caption">
          {activeStep ? (
            <>
              <span className="step-no small-no">{activeIdx + 1}</span> {activeStep.title}
              {activeStep.ms !== undefined && <span className="muted"> · {fmtMs(activeStep.ms)}</span>}
            </>
          ) : info ? (
            <>
              <strong>{NODES_TITLE[selected]}</strong> <code>{info.file}</code> – {info.text}{" "}
              {info.scroll && (
                <button className="link" onClick={() => scrollTo(info.scroll)}>
                  Se innholdet ↓
                </button>
              )}
            </>
          ) : (
            <span className="muted">
              Hold musen over en boks for å se statusen, klikk for å lese hva den gjør. ✏️ = koden dere skriver.
            </span>
          )}
        </div>
      </div>

      {trace && (
        <>
          <div className="timeline-head">
            <h2>Stegene i søket</h2>
            <span className="muted">
              Totalt {fmtMs(clientMs)} i nettleseren · {fmtMs(trace.total_ms)} på serveren · stolpene viser tid på
              serveren. Klikk på et steg for detaljer.
            </span>
          </div>
          <StepTimeline
            steps={steps}
            totalMs={trace.total_ms}
            activeIdx={activeIdx}
            expanded={expanded}
            onToggle={toggle}
            onHover={setHoverIdx}
            onOpenDoc={openDoc}
          />
        </>
      )}

      {solutionActive && (
        <SolutionExplainer ref={solRef} key={mode.mode} onShowMapping={() => scrollTo("opensearch")} />
      )}

      <div className="stores">
        <PostgresPanel overview={overview} ref={pgRef} />
        <OpenSearchPanel overview={overview} focusDoc={focusDoc} ref={osRef} />
      </div>
    </section>
  );
}

const NODES_TITLE = {
  frontend: "Nettleser",
  api: "Søke-API",
  search: "search()",
  models: "ML-modeller",
  opensearch: "OpenSearch",
  postgres: "Postgres",
  worker: "Indekserer",
  pipeline: "setup_index() / process_pdf()",
};
