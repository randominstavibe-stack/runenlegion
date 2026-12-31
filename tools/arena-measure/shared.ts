/**
 * Gemeinsame Fenster und Statistik für die FPS-Messungen (Node und Browser).
 * Eine Änderung der Zeitfenster gilt dadurch automatisch für beide Werkzeuge.
 */

export interface MeasureWindow {
  key: string;
  label: string;
  from: number;
  to: number;
}

export const MEASURE_WINDOWS: MeasureWindow[] = [
  { key: 'ruhig', label: 'Ruhig (1,2–5,5 s)', from: 1200, to: 5500 },
  { key: 'doppel-ult', label: 'Doppel-Ult (7,0–10,0 s)', from: 7000, to: 10000 },
  { key: 'dicht', label: 'Dicht (10,5–14,5 s)', from: 10500, to: 14500 },
  { key: 'gesamt', label: 'Gesamt (1,2–14,5 s)', from: 1200, to: 14500 },
];

export const MEASURE_DURATION_MS = 15_500;

export interface Stats {
  avgMs: number;
  p95Ms: number;
  maxMs: number;
  fps: number;
}

export function round(value: number, digits = 2): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
}

export function computeStats(values: number[]): Stats {
  const sorted = [...values].sort((a, b) => a - b);
  const avg = values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);
  return {
    avgMs: round(avg),
    p95Ms: round(percentile(sorted, 0.95)),
    maxMs: round(sorted[sorted.length - 1] ?? 0),
    fps: round(1000 / Math.max(0.001, avg), 1),
  };
}
