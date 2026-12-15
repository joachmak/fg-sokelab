import { useState } from "react";
import SearchPage from "./pages/SearchPage.jsx";
import DocumentsPage from "./pages/DocumentsPage.jsx";
import EvalPage from "./pages/EvalPage.jsx";
import InsightPage from "./pages/InsightPage.jsx";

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

  return (
    <div className="app">
      <header className="header">
        <h1>
          Søkelab <span className="muted">· PDF-søk</span>
        </h1>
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
      </header>
      <main>
        <Page />
      </main>
    </div>
  );
}
