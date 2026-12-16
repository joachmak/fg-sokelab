"use client";

import { useEffect, useRef, useState } from "react";
import type { Attempt } from "./api/leaderboard/route";

const H = 240;
const PAD = { top: 16, right: 24, bottom: 32, left: 48 };

const fmt = (x: number) => x.toFixed(3);
const time = (t: number) =>
  new Date(t).toLocaleTimeString("no", { hour: "2-digit", minute: "2-digit" });

// Utviklingen i nDCG@10 for ett lag: hvert forsøk som et punkt, og en trappelinje for beste så langt.
export default function HistoryChart({ history, reference }: { history: Attempt[]; reference?: number }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const points = history.map((h) => ({ t: new Date(h.at).getTime(), y: h.summary["ndcg@10"], s: h.summary }));
  let running = -Infinity;
  const bestSoFar = points.map((p) => (running = Math.max(running, p.y)));

  // Akser: tid på x, nDCG@10 på y (0 → litt over høyeste verdi, i steg på 0.1)
  const t0 = points[0]?.t ?? 0;
  const t1 = points[points.length - 1]?.t ?? 0;
  const span = Math.max(t1 - t0, 10 * 60_000); // minst 10 min, så ett forsøk havner midt i
  const tMin = t1 - t0 < span ? t0 - (span - (t1 - t0)) / 2 : t0;
  const tMax = tMin + span;
  const yTop = Math.min(1, Math.ceil((Math.max(...points.map((p) => p.y), reference ?? 0) + 0.05) * 10) / 10) || 0.1;

  const innerW = Math.max(0, width - PAD.left - PAD.right);
  const innerH = H - PAD.top - PAD.bottom;
  const x = (t: number) => PAD.left + ((t - tMin) / (tMax - tMin)) * innerW;
  const y = (v: number) => PAD.top + (1 - v / yTop) * innerH;

  const yTicks = Array.from({ length: Math.round(yTop / 0.1) + 1 }, (_, i) => i * 0.1).filter(
    (_, i, a) => a.length <= 6 || i % 2 === 0,
  );
  const xTicks = Array.from({ length: 5 }, (_, i) => tMin + (i / 4) * span);

  const step = points
    .map((p, i) => (i === 0 ? `M${x(p.t)},${y(bestSoFar[i])}` : `H${x(p.t)}V${y(bestSoFar[i])}`))
    .join("");

  const h = hover !== null ? points[hover] : null;

  return (
    <div className="history">
      <div className="legend muted">
        <span><i className="key-line" /> Beste så langt</span>
        <span><i className="key-dot" /> Forsøk</span>
        {reference !== undefined && <span><i className="key-ref" /> Løsningsforslag</span>}
      </div>
      <div className="chart" ref={wrap}>
        {width > 0 && (
          <svg width={width} height={H} role="img" aria-label="nDCG@10 per forsøk over tid">
            {yTicks.map((v) => (
              <g key={v}>
                <line className="grid" x1={PAD.left} x2={width - PAD.right} y1={y(v)} y2={y(v)} />
                <text className="tick" x={PAD.left - 8} y={y(v)} textAnchor="end" dominantBaseline="middle">
                  {v.toFixed(1)}
                </text>
              </g>
            ))}
            {xTicks.map((t) => (
              <text key={t} className="tick" x={x(t)} y={H - 8} textAnchor="middle">
                {time(t)}
              </text>
            ))}
            {reference !== undefined && (
              <line className="ref" x1={PAD.left} x2={width - PAD.right} y1={y(reference)} y2={y(reference)} />
            )}
            {h && <line className="crosshair" x1={x(h.t)} x2={x(h.t)} y1={PAD.top} y2={PAD.top + innerH} />}
            <path className="best" d={`${step}H${x(t1)}`} />
            {points.map((p, i) => (
              <g key={i} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
                <circle className={i === hover ? "dot active" : "dot"} cx={x(p.t)} cy={y(p.y)} r={i === hover ? 6 : 4.5} />
                <circle cx={x(p.t)} cy={y(p.y)} r={14} fill="transparent" />
              </g>
            ))}
          </svg>
        )}
        {h && (
          <div
            className="tooltip"
            style={{ left: Math.min(x(h.t) + 12, width - 180), top: Math.max(0, y(h.y) - 110) }}
          >
            <strong>
              Forsøk {hover! + 1} · {time(h.t)}
            </strong>
            <span>nDCG@10</span><b>{fmt(h.s["ndcg@10"])}</b>
            <span>MRR@10</span><b>{fmt(h.s["mrr@10"])}</b>
            <span>R@5</span><b>{fmt(h.s["recall@5"])}</b>
            <span>R@10</span><b>{fmt(h.s["recall@10"])}</b>
          </div>
        )}
      </div>
      <details>
        <summary className="muted">Vis alle forsøk som tabell</summary>
        <table className="attempts">
          <thead>
            <tr>
              <th>#</th>
              <th>Tid</th>
              <th className="num">nDCG@10</th>
              <th className="num">MRR@10</th>
              <th className="num">R@5</th>
              <th className="num">R@10</th>
            </tr>
          </thead>
          <tbody>
            {points.map((p, i) => (
              <tr key={i}>
                <td>{i + 1}</td>
                <td>{time(p.t)}</td>
                <td className="num">{fmt(p.s["ndcg@10"])}</td>
                <td className="num">{fmt(p.s["mrr@10"])}</td>
                <td className="num">{fmt(p.s["recall@5"])}</td>
                <td className="num">{fmt(p.s["recall@10"])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
