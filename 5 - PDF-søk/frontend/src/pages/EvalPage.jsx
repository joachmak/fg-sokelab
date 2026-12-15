import { useEffect, useState } from "react";
import { api } from "../api.js";
import { ErrorBox } from "./SearchPage.jsx";

const METRICS = [
  { key: "ndcg@10", label: "nDCG@10", help: "Hovedscore. Belønner at de mest relevante sidene kommer høyt." },
  { key: "mrr@10", label: "MRR@10", help: "1 / plasseringen til første relevante treff." },
  { key: "recall@5", label: "Recall@5", help: "Andel relevante sider blant de 5 første treffene." },
  { key: "recall@10", label: "Recall@10", help: "Andel relevante sider blant de 10 første treffene." },
];

const HISTORY_KEY = "sokelab-eval-history";
const TEAM_KEY = "sokelab-team";

function loadTeam() {
  try {
    return localStorage.getItem(TEAM_KEY) || "";
  } catch {
    return "";
  }
}

function saveTeam(team) {
  try {
    localStorage.setItem(TEAM_KEY, team);
  } catch {
    // ikke så farlig
  }
}

function loadHistory() {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY)) || [];
  } catch {
    return [];
  }
}

function saveHistory(history) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
  } catch {
    // localStorage er ikke tilgjengelig – historikken blir bare ikke lagret
  }
}

const fmt = (x) => x.toFixed(3);

const SOLUTION_PREFIX = "🎓 [løsning] ";

// Eldre rader har ikke `mode`, bare et prefiks i navnet
const entryMode = (h) => h.mode || (h.label?.startsWith(SOLUTION_PREFIX) ? "solution" : "participant");
const entryLabel = (h) => (h.label?.startsWith(SOLUTION_PREFIX) ? h.label.slice(SOLUTION_PREFIX.length) : h.label);

export default function EvalPage({ mode }) {
  const currentMode = mode?.mode || "participant";
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [label, setLabel] = useState("");
  const [history, setHistory] = useState(loadHistory);
  const visible = history.filter((h) => entryMode(h) === currentMode);
  const [team, setTeam] = useState(loadTeam);
  const [submission, setSubmission] = useState(null);
  const [submitError, setSubmitError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  async function submit() {
    setSubmitting(true);
    setSubmitError(null);
    setSubmission(null);
    try {
      setSubmission(await api.submit(team.trim()));
    } catch (err) {
      setSubmitError(err);
    } finally {
      setSubmitting(false);
    }
  }

  // Et resultat fra den andre modusen skal ikke bli stående på skjermen
  useEffect(() => {
    setResult(null);
    setError(null);
  }, [currentMode]);

  async function run(fn) {
    setLoading(true);
    setError(null);
    try {
      const body = await fn();
      setResult(body);
      const entry = {
        at: new Date().toISOString(),
        set: body.name,
        mode: body.mode || "participant",
        label: label.trim() || "(uten navn)",
        summary: body.summary,
      };
      const next = [entry, ...history].slice(0, 50);
      setHistory(next);
      saveHistory(next);
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }

  function onFile(e) {
    const file = e.target.files[0];
    if (file) run(() => api.evalFile(file));
    e.target.value = "";
  }

  const notImplemented = result?.queries.find((q) => q.error)?.error;

  return (
    <section>
      <div className="toolbar">
        <input
          className="label-input"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="Navn på kjøringen, f.eks. «BM25 + chunking»"
        />
        <button onClick={() => run(api.evalDev)} disabled={loading}>
          {loading ? "Evaluerer …" : "Kjør dev-settet"}
        </button>
        <label className="button secondary">
          Last inn testsett …
          <input type="file" accept="application/json" hidden onChange={onFile} />
        </label>
      </div>

      <div className="toolbar">
        <input
          className="label-input"
          value={team}
          onChange={(e) => {
            setTeam(e.target.value);
            saveTeam(e.target.value);
          }}
          maxLength={40}
          placeholder="Lagnavn"
        />
        <button onClick={submit} disabled={submitting || !team.trim()}>
          {submitting ? "Sender …" : "Send til leaderboard 🏆"}
        </button>
      </div>
      {submitError && <ErrorBox error={submitError} />}
      {submission && (
        <div className="notice">
          🏆 «{submission.team}» fikk nDCG@10 <strong>{fmt(submission.summary["ndcg@10"])}</strong> på{" "}
          {submission.name}
          {submission.mode === "solution" && " (løsningsforslaget – telles ikke med)"}.{" "}
          <a href={submission.leaderboard_url} target="_blank" rel="noreferrer">
            Se leaderboardet
          </a>
        </div>
      )}

      {error && <ErrorBox error={error} />}
      {notImplemented && <div className="notice">🚧 {notImplemented}</div>}
      {result?.warning && <div className="notice">⚠️ {result.warning}</div>}

      {result && (
        <>
          <h2>
            Resultat: {result.name}{" "}
            <span className="muted">
              ({result.num_queries} spørsmål, {result.seconds} s)
            </span>
          </h2>
          <div className="cards">
            {METRICS.map((m) => (
              <div key={m.key} className={m.key === "ndcg@10" ? "card main" : "card"} title={m.help}>
                <div className="card-label">{m.label}</div>
                <div className="card-value">{fmt(result.summary[m.key])}</div>
              </div>
            ))}
          </div>

          <table className="table eval-table">
            <thead>
              <tr>
                <th>Spørsmål</th>
                <th>nDCG@10</th>
                <th>RR</th>
                <th>R@5</th>
                <th>Topp 10 (side)</th>
                <th>Fasit</th>
              </tr>
            </thead>
            <tbody>
              {result.queries.map((q) => (
                <QueryRow key={q.id} q={q} />
              ))}
            </tbody>
          </table>
        </>
      )}

      <h2>Historikk</h2>
      <p className="muted">Lagres bare i denne nettleseren.</p>
      <table className="table">
        <thead>
          <tr>
            <th>Tid</th>
            <th>Sett</th>
            <th>Navn</th>
            {METRICS.map((m) => (
              <th key={m.key}>{m.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {visible.map((h, i) => (
            <tr key={i}>
              <td>{new Date(h.at).toLocaleTimeString("no")}</td>
              <td>{h.set}</td>
              <td>
                {entryMode(h) === "solution" && "🎓 "}
                {entryLabel(h)}
              </td>
              {METRICS.map((m) => (
                <td key={m.key}>{fmt(h.summary[m.key])}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {visible.length > 0 && (
        <button
          className="link"
          onClick={() => {
            // Tøm bare kjøringene for gjeldende modus
            const rest = history.filter((h) => entryMode(h) !== currentMode);
            setHistory(rest);
            saveHistory(rest);
          }}
        >
          Tøm historikk
        </button>
      )}
    </section>
  );
}

function QueryRow({ q }) {
  const seen = new Set();
  const status = q["ndcg@10"] >= 0.8 ? "good" : q["mrr@10"] > 0 ? "ok" : "bad";
  const icon = { good: "✅", ok: "🟡", bad: "❌" }[status];

  return (
    <tr>
      <td>
        {icon} <span className="muted">{q.id}</span> {q.query}
        {q.duplicates > 0 && (
          <div className="small warn">⚠️ {q.duplicates} duplikate sider i resultatet</div>
        )}
      </td>
      <td>{fmt(q["ndcg@10"])}</td>
      <td>{fmt(q["mrr@10"])}</td>
      <td>{fmt(q["recall@5"])}</td>
      <td className="pages">
        {q.returned_pages.map((p, i) => {
          const dup = p !== null && seen.has(p);
          if (p !== null) seen.add(p);
          const grade = dup ? 0 : q.relevant[p] || 0;
          return (
            <span key={i} className={`page g${grade}${dup ? " dup" : ""}`}>
              {p ?? "–"}
            </span>
          );
        })}
      </td>
      <td className="pages">
        {Object.entries(q.relevant).map(([p, g]) => (
          <span key={p} className={`page g${g}`} title={g === 2 ? "Svært relevant" : "Delvis relevant"}>
            {p}
          </span>
        ))}
      </td>
    </tr>
  );
}
