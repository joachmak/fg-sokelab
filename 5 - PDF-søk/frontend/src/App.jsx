import { useEffect, useState } from "react";
import { api } from "./api.js";
import SearchPage, { ErrorBox } from "./pages/SearchPage.jsx";
import DocumentsPage from "./pages/DocumentsPage.jsx";
import EvalPage from "./pages/EvalPage.jsx";
import InsightPage from "./pages/InsightPage.jsx";
import ThemeToggle from "./components/ThemeToggle.jsx";
import TeamGate from "./components/TeamGate.jsx";

const TABS = [
  { id: "search", label: "Søk", component: SearchPage },
  { id: "documents", label: "Dokumenter", component: DocumentsPage },
  { id: "eval", label: "Evaluering", component: EvalPage },
  { id: "insight", label: "🔬 Under panseret", component: InsightPage },
];

export default function App() {
  const [tab, setTabState] = useState(() => {
    const fromHash = window.location.hash.slice(1);
    return TABS.some((t) => t.id === fromHash) ? fromHash : "search";
  });
  const setTab = (id) => {
    setTabState(id);
    window.history.replaceState(null, "", `#${id}`);
  };
  const Page = TABS.find((t) => t.id === tab).component;

  // Bryteren deres kode ⇄ løsningsforslaget gjelder hele appen
  const [mode, setModeState] = useState(null);
  const building = mode?.mode === "solution" && mode.solution_index?.pending > 0;

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      api
        .mode()
        .then((m) => !cancelled && setModeState(m))
        .catch(() => {});
    load();
    const timer = setInterval(load, building ? 3000 : 10000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [building]);

  async function setMode(next) {
    setModeState(await api.setMode(next));
  }

  // Gruppenavnet må settes før appen kan brukes (det lagres på disk i backend/ og kan ikke endres her)
  const [team, setTeam] = useState(undefined); // undefined = laster, null = ikke satt
  const [teamError, setTeamError] = useState(null);
  const [leaderboardUrl, setLeaderboardUrl] = useState(null);

  useEffect(() => {
    api
      .team()
      .then((body) => {
        setTeam(body.team);
        setLeaderboardUrl(body.leaderboard_url);
      })
      .catch((err) => setTeamError(err));
  }, []);

  if (team === undefined) {
    return (
      <div className="app">
        {teamError ? <ErrorBox error={teamError} /> : <p className="muted">Laster …</p>}
      </div>
    );
  }
  if (team === null) {
    return <TeamGate onSaved={setTeam} />;
  }

  return (
    <div className="app">
      <header className="header">
        <h1>
          Søkelab <span className="muted">· PDF-søk</span>
        </h1>
        <span className="team-badge" title="Gruppenavnet brukes på leaderboardet">
          👥 {team}
        </span>
        <div className="header-right">
          <nav className="tabs">
            {TABS.map((t) => (
              <button
                key={t.id}
                className={t.id === tab ? "tab active" : "tab"}
                onClick={() => setTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </nav>
          {leaderboardUrl && (
            <a className="leaderboard-link" href={leaderboardUrl} target="_blank" rel="noreferrer">
              🏆 Leaderboard ↗
            </a>
          )}
          <ThemeToggle />
        </div>
      </header>
      {mode?.mode === "solution" && (
        <div className="solution-banner">
          🎓 <strong>Løsningsforslaget er aktivt</strong> – søk og evaluering bruker{" "}
          <code>{mode.solution_dir}</code>, ikke deres kode.
          {building && " Indeksen bygges fortsatt …"}{" "}
          <button className="link" onClick={() => setTab("insight")}>
            Endre i Under panseret
          </button>
        </div>
      )}
      <main>
        <Page mode={mode} onModeChange={setMode} team={team} />
      </main>
    </div>
  );
}
