// dataset.ts — хранение собранных образцов жестов.
// Данные сохраняются в localStorage браузера (офлайн) и могут быть
// выгружены в CSV для резервной копии или обучения в Python.

import { featureColumns } from "./features";

export interface GestureSample {
  label: string;
  vector: number[];
}

const STORAGE_KEY = "dastai_dataset";

export function loadDataset(): GestureSample[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as GestureSample[]) : [];
  } catch {
    return [];
  }
}

export function saveDataset(samples: GestureSample[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(samples));
  } catch {
    // localStorage переполнен — игнорируем, данные остаются в памяти
  }
}

export function countByLabel(samples: GestureSample[]): Record<string, number> {
  const m: Record<string, number> = {};
  for (const s of samples) m[s.label] = (m[s.label] || 0) + 1;
  return m;
}

export function toCSV(samples: GestureSample[]): string {
  const header = [...featureColumns(), "label"].join(",");
  const rows = samples.map((s) =>
    [...s.vector.map((v) => v.toFixed(6)), s.label].join(","),
  );
  return [header, ...rows].join("\n");
}

export function downloadCSV(samples: GestureSample[], filename = "dastai_dataset.csv"): void {
  const blob = new Blob([toCSV(samples)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function fromCSV(text: string): GestureSample[] {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 2) return [];
  const out: GestureSample[] = [];
  for (let i = 1; i < lines.length; i++) {
    const parts = lines[i].split(",");
    if (parts.length < 2) continue;
    const label = parts[parts.length - 1];
    const vector = parts.slice(0, parts.length - 1).map(Number);
    out.push({ label, vector });
  }
  return out;
}
