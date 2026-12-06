"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { formatPHP, formatPHP0 } from "@/lib/format";
import { salesMtd } from "@/lib/data";
import { IconTriangleUp } from "@/components/ui/icons";

/**
 * Month-to-date sales as a flat area/line chart with a dashed daily-target
 * line. Hover or focus a day for its exact value. Colors: one accent series,
 * no gradients, no traffic-light banding.
 */
export function SalesMtdChart({ className }: { className?: string }) {
  const { days, targetDaily, scaleMax, todayIndex, mtdTotal, mtdDeltaPct, targetAchievedPct, remaining } = salesMtd;
  const [active, setActive] = useState<number | null>(null);

  const W = 560;
  const H = 210;
  const left = 48;
  const right = 14;
  const top = 14;
  const base = 184;
  const y = (v: number) => base - (v / scaleMax) * (base - top);
  const x = (i: number) => left + (i / (days.length - 1)) * (W - left - right);
  const pts = days.map((d, i) => ({ ...d, x: x(i), y: y(d.value) }));

  // Smooth cubic path through the points
  const line = pts.reduce((d, p, i) => {
    if (i === 0) return `M${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    const prev = pts[i - 1];
    const midX = ((prev.x + p.x) / 2).toFixed(1);
    return `${d} C${midX},${prev.y.toFixed(1)} ${midX},${p.y.toFixed(1)} ${p.x.toFixed(1)},${p.y.toFixed(1)}`;
  }, "");
  const area = `${line} L${pts[pts.length - 1].x.toFixed(1)},${base} L${pts[0].x.toFixed(1)},${base} Z`;

  const gridVals = [0, 50_000, 100_000, 150_000, 200_000];
  const activePt = active !== null ? pts[active] : null;
  const tipW = 128;
  const tipH = 30;
  const tipX = activePt ? Math.min(Math.max(activePt.x - tipW / 2, left), W - right - tipW) : 0;
  const tipY = activePt ? Math.max(activePt.y - tipH - 12, 2) : 0;

  return (
    <article className={cn("card p-5", className)}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[16px] font-extrabold tracking-tight">Sales — Month to Date</h2>
        <span className="inline-flex h-[30px] items-center gap-1.5 rounded-full bg-peach px-3 text-xs font-semibold text-primary">
          Target Achieved <b className="font-extrabold">{targetAchievedPct}%</b>
        </span>
      </div>

      <div className="mt-4 flex flex-wrap items-end gap-3">
        <p className="text-[34px] font-extrabold leading-none tracking-tight">{formatPHP0(mtdTotal)}</p>
        <p className="flex items-center gap-1.5 pb-1 text-xs font-bold text-success">
          <IconTriangleUp className="size-2.5" />
          +{mtdDeltaPct}%
          <span className="font-semibold text-ink-3">vs same period last month</span>
        </p>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-semibold text-ink-2">
        <span className="inline-flex items-center gap-1.5">
          <i className="size-2 rounded-full bg-primary" /> Daily sales
        </span>
        <span className="inline-flex items-center gap-1.5 text-ink-3">
          <i className="w-4 border-t border-dashed border-ink-3" aria-hidden="true" />
          Target {formatPHP0(targetDaily)}/day
        </span>
      </div>

      <div className="mt-3">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="h-auto w-full"
          role="img"
          aria-label={`Line chart of daily sales for ${salesMtd.month} against a ${formatPHP0(targetDaily)} daily target. Six days recorded, ranging ${formatPHP0(Math.min(...days.map((d) => d.value)))} to ${formatPHP0(Math.max(...days.map((d) => d.value)))}; today is above target.`}
        >
          {gridVals.map((g) => (
            <g key={g}>
              <line x1={left} x2={W - right} y1={y(g)} y2={y(g)} stroke="var(--color-line)" strokeDasharray={g === 0 ? undefined : "3 4"} />
              <text x={left - 8} y={y(g) + 3.5} textAnchor="end" fontSize={10} fill="var(--color-ink-4)">
                {g === 0 ? "0" : `${g / 1000}K`}
              </text>
            </g>
          ))}

          {/* Daily target reference */}
          <line x1={left} x2={W - right} y1={y(targetDaily)} y2={y(targetDaily)} stroke="var(--color-ink-3)" strokeDasharray="5 4" />

          {/* Area + line */}
          <path d={area} fill="var(--color-chart-orange)" fillOpacity={0.08} />
          <path d={line} fill="none" stroke="var(--color-chart-orange)" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />

          {/* Hover guide */}
          {activePt && (
            <line x1={activePt.x} x2={activePt.x} y1={top} y2={base} stroke="var(--color-ink-4)" strokeDasharray="3 3" />
          )}

          {/* Points */}
          {pts.map((p, i) => {
            const today = i === todayIndex;
            const isActive = active === i;
            return (
              <g key={p.label}>
                {(today || isActive) && <circle cx={p.x} cy={p.y} r={today ? 9 : 7} fill="var(--color-chart-orange)" fillOpacity={0.15} />}
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={today ? 5 : isActive ? 4.5 : 3.5}
                  fill={today || isActive ? "var(--color-primary)" : "var(--color-card)"}
                  stroke="var(--color-chart-orange)"
                  strokeWidth={2}
                />
                <text
                  x={p.x}
                  y={base + 17}
                  textAnchor="middle"
                  fontSize={10}
                  fontWeight={today ? 800 : 600}
                  fill={today ? "var(--color-ink)" : "var(--color-ink-4)"}
                >
                  {p.label}
                </text>
              </g>
            );
          })}

          {/* Hit areas */}
          {pts.map((p, i) => {
            const x0 = i === 0 ? left : (pts[i - 1].x + p.x) / 2;
            const x1 = i === days.length - 1 ? W - right : (p.x + pts[i + 1].x) / 2;
            return (
              <rect
                key={`hit-${p.label}`}
                x={x0}
                y={top}
                width={x1 - x0}
                height={base - top}
                fill="transparent"
                tabIndex={0}
                role="img"
                aria-label={`${p.label}: ${formatPHP(p.value)}`}
                className="cursor-pointer outline-none"
                onMouseEnter={() => setActive(i)}
                onMouseLeave={() => setActive(null)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
              />
            );
          })}

          {/* Tooltip */}
          {activePt && (
            <g pointerEvents="none">
              <rect x={tipX} y={tipY} width={tipW} height={tipH} rx={8} fill="var(--color-ink)" />
              <circle cx={tipX + 12} cy={tipY + tipH / 2} r={3} fill="var(--color-vivid)" />
              <text x={tipX + 21} y={tipY + tipH / 2 + 3.5} fontSize={10.5} fontWeight={700} fill="var(--color-app)">
                {`${activePt.label} · ${formatPHP0(activePt.value)}`}
              </text>
            </g>
          )}
        </svg>
      </div>

      <p className="mt-3 text-xs font-medium text-ink-3">
        {remaining.from}–{remaining.to}: {formatPHP0(remaining.amountToTarget)} left to reach the{" "}
        {formatPHP0(remaining.monthTarget)} month target.
      </p>
    </article>
  );
}
