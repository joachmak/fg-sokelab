"use client";

import { Fragment, useEffect, useState } from "react";
import type { Row } from "./api/leaderboard/route";
import HistoryChart from "./HistoryChart";

type Data = { open: boolean; teams: Row[]; solution: Row[] };

const fmt = (x: number) => x.toFixed(3);
const time = (iso: string) =>
  new Date(iso).toLocaleTimeString("no", {
    hour: "2-digit",
    minute: "2-digit",
  });
const MEDALS = ["🥇", "🥈", "🥉"];

export default function Leaderboard() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState(false);
  // Hvilket lag som er klikket opp (mode:lag, samme nøkkel som i API-et)
  const [open, setOpen] = useState<string | null>(null);
  const key = (r: Row) => `${r.mode}:${r.team.toLowerCase()}`;
  const reference = data?.solution[0]?.summary["ndcg@10"];

  const row = (r: Row, className: string, rank: React.ReactNode, team: React.ReactNode) => {
    const k = key(r);
    const expanded = open === k;
    const toggle = () => setOpen(expanded ? null : k);
    return (
      <Fragment key={k}>
        <tr
          className={`${className} clickable${expanded ? " expanded" : ""}`}
          onClick={toggle}
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), toggle())}
          tabIndex={0}
          aria-expanded={expanded}
        >
          <td className="rank">{rank}</td>
          <td className="team">{team}</td>
          <td className="num main">{fmt(r.summary["ndcg@10"])}</td>
          <td className="num">{fmt(r.summary["mrr@10"])}</td>
          <td className="num">{fmt(r.summary["recall@5"])}</td>
          <td className="num">{fmt(r.summary["recall@10"])}</td>
          <td className="num">{r.submissions}</td>
          <td className="num">{time(r.at)}</td>
        </tr>
        {expanded && (
          <tr className="detail">
            <td colSpan={8}>
              <HistoryChart history={r.history} reference={r.mode === "solution" ? undefined : reference} />
            </td>
          </tr>
        )}
      </Fragment>
    );
  };

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const res = await fetch("/api/leaderboard", { cache: "no-store" });
        if (!res.ok) throw new Error();
        const body = await res.json();
        if (alive) {
          setData(body);
          setError(false);
        }
      } catch {
        if (alive) setError(true);
      }
    };
    load();
    const id = setInterval(load, 5000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  return (
    <main>
      <header>
        <h1>🏆 Søkelab – PDF-søk</h1>
        <p className="muted">
          Skjult testsett · rangert på beste nDCG@10 per lag · klikk på et lag for å se utviklingen
          {data && (
            <span className={data.open ? "pill open" : "pill"}>
              {data.open ? "Åpent for innsending" : "Stengt"}
            </span>
          )}
          {error && <span className="pill warn">Mister kontakt …</span>}
        </p>
      </header>

      {data && data.teams.length === 0 && data.solution.length === 0 && (
        <p className="empty">
          Ingen innsendinger enda. Trykk «Send til leaderboard 🏆» i fanen
          Evaluering.
        </p>
      )}

      {data && (data.teams.length > 0 || data.solution.length > 0) && (
        <table>
          <thead>
            <tr>
              <th className="rank">#</th>
              <th>Lag</th>
              <th className="num main">nDCG@10</th>
              <th className="num">MRR@10</th>
              <th className="num">R@5</th>
              <th className="num">R@10</th>
              <th className="num">Forsøk</th>
              <th className="num">Tid</th>
            </tr>
          </thead>
          <tbody>
            {data.teams.map((r, i) => row(r, i < 3 ? `top top${i + 1}` : "", MEDALS[i] ?? i + 1, r.team))}
            {data.solution.map((r) =>
              row(r, "solution", "🎓", <>{r.team} <span className="muted">(løsningsforslag)</span></>),
            )}
          </tbody>
        </table>
      )}
    </main>
  );
}
