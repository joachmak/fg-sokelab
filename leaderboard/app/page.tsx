"use client";

import { useEffect, useState } from "react";
import type { Row } from "./api/leaderboard/route";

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
          Skjult testsett · rangert på beste nDCG@10 per lag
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
            {data.teams.map((r, i) => (
              <tr key={r.team} className={i < 3 ? `top top${i + 1}` : ""}>
                <td className="rank">{MEDALS[i] ?? i + 1}</td>
                <td className="team">{r.team}</td>
                <td className="num main">{fmt(r.summary["ndcg@10"])}</td>
                <td className="num">{fmt(r.summary["mrr@10"])}</td>
                <td className="num">{fmt(r.summary["recall@5"])}</td>
                <td className="num">{fmt(r.summary["recall@10"])}</td>
                <td className="num">{r.submissions}</td>
                <td className="num">{time(r.at)}</td>
              </tr>
            ))}
            {data.solution.map((r) => (
              <tr key={`solution:${r.team}`} className="solution">
                <td className="rank">🎓</td>
                <td className="team">
                  {r.team} <span className="muted">(løsningsforslag)</span>
                </td>
                <td className="num main">{fmt(r.summary["ndcg@10"])}</td>
                <td className="num">{fmt(r.summary["mrr@10"])}</td>
                <td className="num">{fmt(r.summary["recall@5"])}</td>
                <td className="num">{fmt(r.summary["recall@10"])}</td>
                <td className="num">{r.submissions}</td>
                <td className="num">{time(r.at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
