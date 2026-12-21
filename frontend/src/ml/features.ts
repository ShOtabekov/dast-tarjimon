// features.ts — построение вектора признаков из ключевых точек руки.
// Сдвигаем точки к запястью (точка 0) и масштабируем по максимальному
// расстоянию, чтобы жест не зависел от положения и размера руки в кадре.
// Одна рука = 21 точка * 3 координаты = 63 признака.

import type { HandLandmark } from "../components/gestureRecognizer";

export const VECTOR_SIZE = 63;

export function landmarksToVector(landmarks: HandLandmark[]): number[] {
  if (!landmarks || landmarks.length < 21) {
    return new Array(VECTOR_SIZE).fill(0);
  }
  const pts = landmarks
    .slice(0, 21)
    .map((p) => [p.x, p.y, p.z] as [number, number, number]);

  const wrist = pts[0];
  const centered = pts.map(
    ([x, y, z]) => [x - wrist[0], y - wrist[1], z - wrist[2]] as [number, number, number],
  );

  let maxDist = 0;
  for (const [x, y, z] of centered) {
    const d = Math.hypot(x, y, z);
    if (d > maxDist) maxDist = d;
  }
  const scale = maxDist > 1e-6 ? maxDist : 1;

  const vec: number[] = [];
  for (const [x, y, z] of centered) {
    vec.push(x / scale, y / scale, z / scale);
  }
  return vec;
}

export function featureColumns(): string[] {
  const cols: string[] = [];
  for (let p = 0; p < 21; p++) {
    for (const a of ["x", "y", "z"]) cols.push(`p${p}_${a}`);
  }
  return cols;
}
