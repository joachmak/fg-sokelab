// Ferdig: bryter mellom deltakernes kode og løsningsforslaget (fasilitator/losning/).
import { useState } from "react";

export default function ModeSwitch({ status, onChange, onExplain }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  if (!status) return null;
  const on = status.mode === "solution";
  const idx = status.solution_index || {};
  const building = on && idx.pending > 0;

  async function toggle() {
    setBusy(true);
    setError(null);
    try {
      await onChange(on ? "participant" : "solution");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={on ? "mode-switch on" : "mode-switch"}>
      <button
        role="switch"
        aria-checked={on}
        className="switch"
        onClick={toggle}
        disabled={busy || !status.solution_available}
        aria-label="Bruk løsningsforslaget"
      >
        <span className="switch-knob" />
      </button>
      <div className="mode-text">
        <div className="mode-title">
          {on ? "🎓 Løsningsforslaget brukes" : "Deres kode brukes"}
        </div>
        <div className="small muted">
          {!status.solution_available ? (
            <>Løsningsforslaget finnes ikke i <code>{status.solution_dir}</code> – bryteren er bare for fasilitator.</>
          ) : on ? (
            <>
              Hele appen (Søk, Evaluering og denne siden) bruker <code>{status.solution_dir}</code>, med egen indeks{" "}
              <code>{status.solution_index_name}</code>. Deres kode og indeks er urørt.{" "}
              {onExplain && (
                <button className="link" onClick={onExplain}>
                  Slik virker løsningen ↓
                </button>
              )}
            </>
          ) : (
            <>
              Slå på for å bruke <code>{status.solution_dir}</code> i hele appen. Den bruker en egen indeks, så deres
              indeks blir ikke rørt.
            </>
          )}
        </div>
        {building && (
          <div className="mode-progress">
            <span className="spinner" /> Bygger indeksen for løsningsforslaget … {idx.indexed} av {idx.total}{" "}
            {idx.total === 1 ? "PDF" : "PDF-er"} ferdig (tar et par minutter – følg med i <code>docker compose logs -f indexer</code>)
          </div>
        )}
        {on && idx.failed > 0 && (
          <div className="small warn">⚠️ {idx.failed} PDF-er feilet i løsningsforslagets indeksering – se loggen.</div>
        )}
        {error && <div className="small warn">{error}</div>}
      </div>
    </div>
  );
}
