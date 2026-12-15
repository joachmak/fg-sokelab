import { useState } from "react";
import { api } from "../api.js";
import { ErrorBox } from "../pages/SearchPage.jsx";

// Vises før resten av appen så lenge gruppenavnet ikke er satt.
export default function TeamGate({ onSaved }) {
  const [name, setName] = useState("");
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  async function save(e) {
    e.preventDefault();
    const team = name.trim();
    if (!team) return;
    setSaving(true);
    setError(null);
    try {
      onSaved((await api.setTeam(team)).team);
    } catch (err) {
      setError(err);
      setSaving(false);
    }
  }

  return (
    <div className="team-gate">
      <form className="team-gate-card" onSubmit={save}>
        <h1>
          Søkelab <span className="muted">· PDF-søk</span>
        </h1>
        <h2>Hva heter gruppen deres?</h2>
        <p className="muted">
          Navnet vises på leaderboardet når dere sender inn en evaluering
        </p>
        <input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={40}
          placeholder="Gruppenavn"
        />
        <button type="submit" disabled={saving || !name.trim()}>
          {saving ? "Lagrer …" : "Lagre"}
        </button>
        {error && <ErrorBox error={error} />}
      </form>
    </div>
  );
}
