// Ferdig: arkitekturdiagrammet på «Under panseret». Viser komponentene med
// live status, og animerer veien et søk tar gjennom systemet.
import { fmtBytes, fmtMs, fmtNumber } from "./format.js";

const W = 170;
const H = 96;

export const NODES = {
  frontend: { x: 20, y: 30, title: "Nettleser", sub: "frontend/ (React)" },
  api: { x: 250, y: 30, title: "Søke-API", sub: "api/main.py" },
  search: { x: 480, y: 30, title: "search()", sub: "api/search.py", todo: true },
  models: { x: 535, y: 158, title: "ML-modeller", sub: "shared/models.py" },
  opensearch: { x: 800, y: 30, w: 180, h: 352, title: "OpenSearch", sub: "søkeindeksen" },
  postgres: { x: 20, y: 286, title: "Postgres", sub: "app-databasen" },
  worker: { x: 250, y: 286, title: "Indekserer", sub: "indexer/worker.py" },
  pipeline: { x: 480, y: 286, title: "process_pdf()", sub: "indexer/pipeline.py", todo: true },
};

export const EDGES = {
  "fe-api": { d: "M190,78 L250,78", label: [220, 68] },
  "api-search": { d: "M420,78 L480,78", label: [450, 68] },
  "search-os": { d: "M650,78 L800,78", label: [725, 68] },
  "search-models": { d: "M600,126 L600,158", label: [608, 146], anchor: "start" },
  "api-pg": { d: "M300,126 C300,210 110,200 110,286", label: [215, 222] },
  "pg-worker": { d: "M190,334 L250,334", label: [220, 324] },
  "worker-pipeline": { d: "M420,334 L480,334", label: [450, 324] },
  "pipeline-os": { d: "M650,334 L800,334", label: [725, 324] },
  "pipeline-models": { d: "M600,286 L600,254", label: [608, 274], anchor: "start" },
};

// Hvilke kanter hører til søkeflyten og hvilke til indekseringen
const STATIC_LABELS = {
  "api-pg": "last opp PDF",
  "pg-worker": "poller",
  "worker-pipeline": "kaller",
  "pipeline-os": "indekserer",
  "pipeline-models": "embeddings",
};

function nodeStatus(id, overview) {
  if (!overview) return { level: "unknown", lines: [] };
  const pg = overview.postgres;
  const os = overview.opensearch;
  const code = overview.code || {};
  const idx = overview.index;
  switch (id) {
    case "frontend":
      return { level: "good", lines: ["Du er her 👋"] };
    case "api":
      return { level: "good", lines: ["FastAPI på :8000"] };
    case "search":
      return code.search?.implemented
        ? { level: "good", lines: ["implementert ✔"] }
        : { level: "warn", lines: ["ikke implementert enda"] };
    case "pipeline": {
      const ok = code.process_pdf?.implemented && code.setup_index?.implemented;
      return ok
        ? { level: "good", lines: ["+ setup_index() ✔"] }
        : { level: "warn", lines: ["ikke implementert enda"] };
    }
    case "models":
      return { level: "neutral", lines: ["embeddings / reranking"] };
    case "postgres": {
      if (!pg?.ok) return { level: "bad", lines: ["utilgjengelig"] };
      const c = pg.counts;
      return {
        level: c.failed ? "bad" : "good",
        lines: [`${c.total} ${c.total === 1 ? "PDF" : "PDF-er"} · ${c.indexed} indeksert`],
      };
    }
    case "worker": {
      if (!pg?.ok) return { level: "unknown", lines: [] };
      const c = pg.counts;
      if (c.failed) return { level: "bad", lines: [`${c.failed} feilet`] };
      if (c.pending) return { level: "warn", lines: [`${c.pending} venter`] };
      return { level: "good", lines: ["alt er synket"] };
    }
    case "opensearch": {
      if (!os?.ok) return { level: "bad", lines: ["utilgjengelig"] };
      const lines = [`v${os.version} · ${os.health}`];
      if (idx && !idx.error) {
        const stats = os.indices.find((i) => i.name === idx.name);
        lines.push(`indeks «${idx.name}»`, `${fmtNumber(idx.count)} dokumenter`);
        if (stats) lines.push(fmtBytes(stats.size_bytes));
      } else {
        lines.push("ingen indeks enda");
      }
      return { level: os.health === "red" ? "bad" : "good", lines };
    }
    default:
      return { level: "unknown", lines: [] };
  }
}

export default function FlowDiagram({ overview, activeStep, visited, edgeLabels, nodeLabels, selected, onSelect }) {
  const activeEdges = new Set(activeStep ? [].concat(activeStep.edge || []) : []);
  const returning = activeStep?.returning;

  return (
    <div className="flow-wrap">
      <svg className="flow" viewBox="0 0 1000 400" role="img" aria-label="Arkitekturen til PDF-søket">
        <defs>
          <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" className="flow-arrow" />
          </marker>
          <marker id="arrow-active" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" className="flow-arrow active" />
          </marker>
        </defs>

        <text x="20" y="18" className="flow-lane">SØK</text>
        <text x="20" y="276" className="flow-lane">INDEKSERING</text>

        {Object.entries(EDGES).map(([id, e]) => {
          const isActive = activeEdges.has(id);
          const isVisited = visited.has(id);
          const cls = ["flow-edge", isVisited && "visited", isActive && "active", isActive && returning && "returning"]
            .filter(Boolean)
            .join(" ");
          const label = edgeLabels[id] ?? STATIC_LABELS[id];
          return (
            <g key={id}>
              <path
                d={e.d}
                className={cls}
                markerEnd={isActive && returning ? undefined : `url(#${isActive || isVisited ? "arrow-active" : "arrow"})`}
                markerStart={isActive && returning ? "url(#arrow-active)" : undefined}
              />
              {label && (
                <text
                  x={e.label[0]}
                  y={e.label[1]}
                  textAnchor={e.anchor || "middle"}
                  className={edgeLabels[id] ? "flow-edge-label live" : "flow-edge-label"}
                >
                  {label}
                </text>
              )}
            </g>
          );
        })}

        {Object.entries(NODES).map(([id, n]) => {
          const w = n.w || W;
          const h = n.h || H;
          const status = nodeStatus(id, overview);
          const isActive = activeStep?.node === id;
          const live = nodeLabels[id];
          const cls = ["flow-node", isActive && "active", selected === id && "selected", status.level === "warn" && n.todo && "todo"]
            .filter(Boolean)
            .join(" ");
          return (
            <g key={id} className={cls} onClick={() => onSelect(id)} tabIndex={0}
               onKeyDown={(ev) => ev.key === "Enter" && onSelect(id)}>
              <rect x={n.x} y={n.y} width={w} height={h} rx="12" />
              <circle cx={n.x + w - 14} cy={n.y + 14} r="5" className={`flow-dot ${status.level}`} />
              <text x={n.x + 12} y={n.y + 25} className="flow-title">
                {n.title}
                {n.todo && <tspan className="flow-todo"> ✏️</tspan>}
              </text>
              <text x={n.x + 12} y={n.y + 43} className="flow-sub">{n.sub}</text>
              {status.lines.map((line, i) => (
                <text key={i} x={n.x + 12} y={n.y + 62 + i * 18} className="flow-stat">{line}</text>
              ))}
              {live && (
                <text x={n.x + 12} y={n.y + h - 12} className="flow-live">{live}</text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function formatEdgeMs(ms, count) {
  return count > 1 ? `${count} kall · ${fmtMs(ms)}` : fmtMs(ms);
}
