import { cn } from "@/lib/utils";

interface SparklineProps {
  values: number[];
  className?: string;
}

/**
 * Flat area sparkline (single-color line, 10% fill, no gradients).
 * Decorative: the KPI card carries the accessible trend text.
 */
export function Sparkline({ values, className }: SparklineProps) {
  const w = 92;
  const h = 34;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const range = max - min || 1;
  const pts = values.map((v, i) => ({
    x: 3 + (i / (values.length - 1)) * (w - 10),
    y: h - 5 - ((v - min) / range) * (h - 12),
  }));
  const line = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const area = `${line} L${pts[pts.length - 1].x.toFixed(1)},${h} L${pts[0].x.toFixed(1)},${h} Z`;
  const last = pts[pts.length - 1];

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className={cn("h-8 w-[92px] shrink-0", className)} aria-hidden="true">
      <path d={area} fill="currentColor" fillOpacity={0.1} />
      <path d={line} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={last.x} cy={last.y} r={3} fill="currentColor" />
      <circle cx={last.x} cy={last.y} r={5.5} fill="currentColor" fillOpacity={0.15} />
    </svg>
  );
}
