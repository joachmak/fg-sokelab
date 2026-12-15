// Ferdig: bryter mellom lys og mørk modus. Valget huskes i nettleseren;
// uten valg følger appen systemets innstilling.
import { useEffect, useState } from "react";

const KEY = "sokelab-theme";
const media = window.matchMedia("(prefers-color-scheme: dark)");

function stored() {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : null;
  } catch {
    return null;
  }
}

export default function ThemeToggle() {
  const [theme, setTheme] = useState(() => stored() || (media.matches ? "dark" : "light"));
  const [chosen, setChosen] = useState(() => stored() !== null);

  // Følg systemet til brukeren har valgt selv
  useEffect(() => {
    if (chosen) return;
    const onChange = (e) => setTheme(e.matches ? "dark" : "light");
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [chosen]);

  useEffect(() => {
    if (chosen) document.documentElement.dataset.theme = theme;
  }, [theme, chosen]);

  function toggle() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    setChosen(true);
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // localStorage er ikke tilgjengelig – valget gjelder bare denne fanen
    }
  }

  const label = theme === "dark" ? "Bytt til lys modus" : "Bytt til mørk modus";
  return (
    <button className="theme-toggle" onClick={toggle} title={label} aria-label={label}>
      {theme === "dark" ? "☀️" : "🌙"}
    </button>
  );
}
