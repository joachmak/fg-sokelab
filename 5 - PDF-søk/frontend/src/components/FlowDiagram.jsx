// Ferdig: arkitekturdiagrammet på «Under panseret». Viser komponentene med
// live status, og animerer veien et søk tar gjennom systemet.
import { useRef, useState } from "react";
import { fmtBytes, fmtMs, fmtNumber } from "./format.js";

const W = 170;
const H = 108;

export const NODES = {
  frontend: { x: 20, y: 34, title: "Nettleser", sub: "frontend/ (React)" },
  api: { x: 250, y: 34, title: "Søke-API", sub: "api/main.py" },
  search: { x: 480, y: 34, w: 200, title: "search()", sub: "sokemotor/sok.py", todo: true },
  models: { x: 535, y: 176, title: "ML-modeller", sub: "shared/models.py" },
  opensearch: { x: 800, y: 34, w: 180, h: 390, title: "OpenSearch", sub: "søkeindeksen" },
  postgres: { x: 20, y: 316, title: "Postgres", sub: "app-databasen" },
  worker: { x: 250, y: 316, title: "Indekserer", sub: "indexer/worker.py" },
  pipeline: { x: 480, y: 316, w: 200, title: "process_pdf()", sub: "sokemotor/indeksering.py", todo: true },
};

export const EDGES = {
  "fe-api": { d: "M190,88 L250,88", label: [220, 78] },
  "api-search": { d: "M420,88 L480,88", label: [450, 78] },
  "search-os": { d: "M680,88 L800,88", label: [740, 78] },
  "search-models": { d: "M600,142 L600,176", label: [592, 163], anchor: "end" },
  "api-pg": { d: "M300,142 C300,236 136,226 136,316", label: [228, 246] },
  "pg-worker": { d: "M190,370 L250,370", label: [220, 360] },
  "worker-pipeline": { d: "M420,370 L480,370", label: [450, 360] },
  "pipeline-os": { d: "M680,370 L800,370", label: [740, 360] },
  "pipeline-models": { d: "M600,316 L600,284", label: [592, 299], anchor: "end" },
};

// Hvilke kanter hører til søkeflyten og hvilke til indekseringen
const STATIC_LABELS = {
  "api-pg": "last opp PDF",
  "pg-worker": "poller",
  "worker-pipeline": "kaller",
  "pipeline-os": "indekserer",
  "pipeline-models": "embeddings · OCR",
};

const LEVEL_LABEL = { good: "OK", warn: "venter", bad: "feil", info: "løsning", neutral: "ved behov", unknown: "…" };

// Status for hver boks: farge (level), kort etikett (pill), linjer i boksen og
// en forklaring som vises i tooltip.
function nodeStatus(id, overview) {
  if (!overview) {
    return { level: "unknown", lines: [], tip: { title: "Henter status …", text: ["Spør søke-API-et om status."] } };
  }
  const pg = overview.postgres;
  const solution = overview.mode?.mode === "solution";
  const counts = solution ? overview.mode.solution_index : pg?.counts;
  const os = overview.opensearch;
  const code = overview.code || {};
  const idx = overview.index;
  const solutionTip = (fn, file) => ({
    level: "info",
    pill: "løsning",
    lines: ["🎓 løsningsforslaget"],
    tip: {
      title: `${fn} – løsningsforslaget`,
      text: [
        `Bryteren er på, så appen bruker ${file} i stedet for deres kode.`,
        "Se «Slik virker løsningsforslaget» lenger ned på siden for detaljer.",
      ],
    },
  });

  switch (id) {
    case "frontend":
      return {
        level: "good",
        lines: ["Du er her 👋"],
        tip: { title: "Nettleseren – OK", text: ["React-appen kjører, og den får svar fra søke-API-et."] },
      };
    case "api":
      return {
        level: "good",
        lines: ["FastAPI på :8000"],
        tip: {
          title: "Søke-API – OK",
          text: ["Svarer på forespørsler. Statusen på denne siden hentes herfra hvert 4. sekund."],
        },
      };
    case "search":
      if (solution) return solutionTip("search()", "fasilitator/losning/sok.py");
      return code.search?.implemented
        ? {
            level: "good",
            pill: "skrevet",
            lines: ["implementert ✔"],
            tip: {
              title: "search() – implementert",
              text: [
                "Funksjonen i sokemotor/sok.py gjør noe annet enn bare å kaste NotImplementedError.",
                "Merk: vi sjekker bare koden, ikke at den virker. Kjør et søk over for å teste den.",
              ],
            },
          }
        : {
            level: "warn",
            pill: "mangler kode",
            lines: ["ikke implementert enda"],
            tip: {
              title: "search() – venter på dere",
              text: [
                "Gul betyr at funksjonen fortsatt bare er raise NotImplementedError(...) – startkoden fra repoet.",
                "Alle søk og evalueringer feiler til den er skrevet. Det er Oppgave 2 i OPPGAVER.md.",
              ],
            },
          };
    case "pipeline": {
      if (solution) return solutionTip("process_pdf()", "fasilitator/losning/indeksering.py");
      const missing = ["setup_index", "process_pdf"].filter((f) => !code[f]?.implemented);
      return missing.length === 0
        ? {
            level: "good",
            pill: "skrevet",
            lines: ["+ setup_index() ✔"],
            tip: {
              title: "setup_index() og process_pdf() – implementert",
              text: [
                "Begge funksjonene i sokemotor/indeksering.py er skrevet.",
                "Merk: vi sjekker bare koden. Om indekseringen faktisk lyktes, ser dere på Indekserer-boksen.",
              ],
            },
          }
        : {
            level: "warn",
            pill: "mangler kode",
            lines: ["ikke implementert enda"],
            tip: {
              title: "Indekseringen – venter på dere",
              text: [
                `${missing.map((f) => `${f}()`).join(" og ")} er fortsatt bare raise NotImplementedError(...).`,
                "Til de er skrevet, blir ingenting lagt i OpenSearch. Det er Oppgave 1 i OPPGAVER.md.",
              ],
            },
          };
    }
    case "models":
      return {
        level: "neutral",
        lines: ["embeddings / reranking"],
        tip: {
          title: "ML-modeller – lastes ved behov",
          text: [
            "Modellene har ingen egen tjeneste. De lastes inn i minnet første gang koden bruker dem – én gang i API-et og én gang i indekseringen.",
            "Kjør et søk for å se hvor lang tid lasting og encoding tar.",
            "OCR (Tesseract) er et eget program i imaget, som PyMuPDF kaller med page.get_textpage_ocr(). Det brukes bare ved indeksering, av skannede sider.",
          ],
        },
      };
    case "postgres": {
      if (!pg?.ok) {
        return {
          level: "bad",
          pill: "nede",
          lines: ["utilgjengelig"],
          tip: { title: "Postgres – utilgjengelig", text: [pg?.error || "Får ikke kontakt med databasen."] },
        };
      }
      const c = counts;
      return {
        level: "good",
        lines: [`${c.total} ${c.total === 1 ? "PDF" : "PDF-er"} · ${c.indexed} indeksert`],
        tip: {
          title: "Postgres – OK",
          text: [
            `Databasen svarer. ${c.total} ${c.total === 1 ? "PDF" : "PDF-er"} er lastet opp, ${c.indexed} er indeksert${
              solution ? " av løsningsforslaget" : ""
            }.`,
          ],
        },
      };
    }
    case "worker": {
      if (!pg?.ok) return { level: "unknown", lines: [], tip: { title: "Indekserer – ukjent", text: ["Postgres er nede, så vi kan ikke se køen."] } };
      const c = counts;
      const note = "Statusen leses fra Postgres (indexed_at), ikke fra selve prosessen.";
      if (c.failed) {
        return {
          level: "bad",
          lines: [`${c.failed} feilet`],
          tip: {
            title: "Indekserer – indeksering feilet",
            text: [
              `process_pdf() kastet en feil for ${c.failed} ${c.failed === 1 ? "PDF" : "PDF-er"}. Feilmeldingen står i Dokumenter-fanen og i docker compose logs indexer.`,
              "Rett feilen, lagre og trykk «Reindekser alt».",
            ],
          },
        };
      }
      if (c.pending) {
        return {
          level: "warn",
          lines: [`${c.pending} venter`],
          tip: {
            title: `Indekserer – ${c.pending} ${c.pending === 1 ? "PDF venter" : "PDF-er venter"}`,
            text: [
              "Workeren sjekker Postgres hvert 15. sekund. PDF-er blir stående som «venter» til process_pdf() er implementert og har kjørt uten feil.",
              note,
            ],
          },
        };
      }
      return {
        level: "good",
        lines: ["alt er synket"],
        tip: {
          title: "Indekserer – alt er synket",
          text: [c.total ? "Alle PDF-ene i Postgres er indeksert." : "Ingen PDF-er er lastet opp enda.", note],
        },
      };
    }
    case "opensearch": {
      if (!os?.ok) {
        return {
          level: "bad",
          pill: "nede",
          lines: ["utilgjengelig"],
          tip: { title: "OpenSearch – utilgjengelig", text: [os?.error || "Får ikke kontakt med OpenSearch."] },
        };
      }
      const lines = [`OpenSearch v${os.version}`];
      if (idx && !idx.error) {
        const stats = os.indices.find((i) => i.name === idx.name);
        lines.push(`indeks «${idx.name}»`, `${fmtNumber(idx.count)} dokumenter`);
        if (stats) lines.push(fmtBytes(stats.size_bytes));
      } else {
        lines.push("ingen indeks enda");
      }
      return { level: { green: "good", yellow: "warn", red: "bad" }[os.health] || "unknown", pill: os.health, lines, tip: healthTip(os) };
    }
    default:
      return { level: "unknown", lines: [], tip: null };
  }
}

function healthTip(os) {
  const shards = `Aktive primær-shards: ${os.active_primary_shards} · shards uten node: ${os.unassigned_shards} · noder: ${os.nodes}`;
  if (os.health === "green") {
    return {
      title: "Indeksstatus: green",
      text: [
        os.indices.length
          ? "Alle shards i indeksene – både primærer og replikaer – er tildelt en node. Alt er i orden."
          : "Ingen indekser enda, så det er ingenting som mangler. setup_index() lager indeksen.",
      ],
      meta: shards,
    };
  }
  if (os.health === "yellow") {
    const yellow = os.indices.filter((i) => i.health === "yellow").map((i) => `«${i.name}»`);
    return {
      title: "Indeksstatus: yellow – ufarlig her",
      text: [
        "Statusen regnes ut fra shardene til indeksene som vises her, med samme regel som OpenSearch bruker i _cluster/health. Yellow betyr at alle primær-shards virker, men at noen replika-shards (kopier) ikke har fått en node.",
        `Vi kjører OpenSearch med én node, og en replika kan aldri ligge på samme node som originalen. Indekser med standardinnstillingen number_of_replicas: 1${
          yellow.length ? ` (${yellow.join(", ")})` : ""
        } blir derfor alltid gule hos oss.`,
        "Søk og indeksering virker helt normalt. Vil dere ha green: sett \"number_of_replicas\": 0 i settings i setup_index().",
      ],
      meta: shards,
    };
  }
  return {
    title: "Indeksstatus: red",
    text: ["Minst én primær-shard er ikke tildelt, så noe data er utilgjengelig. Sjekk docker compose logs opensearch."],
    meta: shards,
  };
}

const PILL_CHAR = 6.6;

function StatusPill({ x, y, level, label }) {
  const text = label || LEVEL_LABEL[level];
  const w = Math.max(48, Math.round(text.length * PILL_CHAR + 34));
  return (
    <g className={`flow-pill ${level}`} transform={`translate(${x - w},${y - 11})`}>
      <rect width={w} height="22" rx="11" />
      <circle cx="13" cy="11" r="4" className={level === "warn" || level === "bad" ? "pulse" : ""} />
      <text x="23" y="15">{text}</text>
    </g>
  );
}

export default function FlowDiagram({ overview, activeStep, visited, edgeLabels, nodeLabels, selected, onSelect }) {
  const activeEdges = new Set(activeStep ? [].concat(activeStep.edge || []) : []);
  const returning = activeStep?.returning;
  const cardRef = useRef(null);
  const [tip, setTip] = useState(null);

  function showTip(id, el) {
    const status = nodeStatus(id, overview);
    if (!status.tip || !cardRef.current) return;
    const card = cardRef.current.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    const n = NODES[id];
    const placement = id === "opensearch" ? "left" : n.y > 200 ? "above" : "below";
    const pos =
      placement === "left"
        ? { right: card.right - box.left + 10, top: box.top - card.top + 20 }
        : {
            left: Math.min(Math.max(box.left - card.left + box.width / 2, 170), card.width - 170),
            ...(placement === "above"
              ? { bottom: card.bottom - box.top + 12 }
              : { top: box.bottom - card.top + 12 }),
          };
    setTip({ id, placement, pos, level: status.level, ...status.tip });
  }

  // Oppdater åpen tooltip når statusen endres
  const current = tip && nodeStatus(tip.id, overview);

  return (
    <div className="flow-card" ref={cardRef}>
      <div className="flow-wrap">
        <svg className="flow" viewBox="0 0 1000 440" role="img" aria-label="Arkitekturen til PDF-søket">
          <defs>
            <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" className="flow-arrow" />
            </marker>
            <marker id="arrow-active" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" className="flow-arrow active" />
            </marker>
          </defs>

          <text x="20" y="18" className="flow-lane">SØK</text>
          <text x="20" y="304" className="flow-lane">INDEKSERING</text>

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
            const codeFile = { search: overview?.code?.search?.file, pipeline: overview?.code?.process_pdf?.file }[id];
            const sub = codeFile ? codeFile.replace(/^(backend|fasilitator)\//, "") : n.sub;
            const isActive = activeStep?.node === id;
            const live = nodeLabels[id];
            const cls = [
              "flow-node",
              isActive && "active",
              selected === id && "selected",
              status.level === "warn" && n.todo && "todo",
            ]
              .filter(Boolean)
              .join(" ");
            return (
              <g
                key={id}
                className={cls}
                onClick={() => onSelect(id)}
                tabIndex={0}
                onKeyDown={(ev) => ev.key === "Enter" && onSelect(id)}
                onMouseEnter={(ev) => showTip(id, ev.currentTarget)}
                onMouseLeave={() => setTip(null)}
                onFocus={(ev) => showTip(id, ev.currentTarget)}
                onBlur={() => setTip(null)}
              >
                <rect x={n.x} y={n.y} width={w} height={h} rx="12" />
                <text x={n.x + 12} y={n.y + 27} className="flow-title">
                  {n.title}
                  {n.todo && <tspan className="flow-todo"> ✏️</tspan>}
                </text>
                <text x={n.x + 12} y={n.y + 45} className="flow-sub">{sub}</text>
                {status.lines.map((line, i) => (
                  <text key={i} x={n.x + 12} y={n.y + 66 + i * 19} className="flow-stat">{line}</text>
                ))}
                {live && <text x={n.x + 12} y={n.y + h - 13} className="flow-live">{live}</text>}
                <StatusPill x={n.x + w - 10} y={n.y} level={status.level} label={status.pill} />
              </g>
            );
          })}
        </svg>
      </div>
      {tip && current?.tip && (
        <div className={`flow-tip ${tip.placement} ${current.level}`} style={tip.pos} role="tooltip">
          <div className="flow-tip-title">
            <span className={`flow-tip-dot ${current.level}`} />
            {current.tip.title}
          </div>
          {current.tip.text.map((t, i) => (
            <p key={i}>{t}</p>
          ))}
          {current.tip.meta && <p className="flow-tip-meta">{current.tip.meta}</p>}
        </div>
      )}
    </div>
  );
}

export function formatEdgeMs(ms, count) {
  return count > 1 ? `${count} kall · ${fmtMs(ms)}` : fmtMs(ms);
}
