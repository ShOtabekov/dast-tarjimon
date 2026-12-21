// model.ts — обучение и использование модели Random Forest в браузере.
// Обучение идёт на собранных образцах, с разбиением на train/test (80/20),
// после чего считается точность (accuracy) и матрица ошибок.

import { RandomForestClassifier } from "ml-random-forest";
import type { GestureSample } from "./dataset";

export interface TrainResult {
  accuracy: number;
  labels: string[];
  confusion: number[][];
  nTrain: number;
  nTest: number;
}

const MODEL_KEY = "dastai_model";

function shuffle<T>(arr: T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function trainModel(
  samples: GestureSample[],
): { model: RandomForestClassifier; result: TrainResult } {
  const labels = Array.from(new Set(samples.map((s) => s.label))).sort();
  const labelIndex = new Map(labels.map((l, i) => [l, i]));

  const data = shuffle(samples);
  const split = Math.max(1, Math.floor(data.length * 0.8));
  const train = data.slice(0, split);
  const test = data.slice(split);

  const Xtrain = train.map((s) => s.vector);
  const ytrain = train.map((s) => labelIndex.get(s.label) as number);

  const rf = new RandomForestClassifier({
    nEstimators: 100,
    seed: 42,
    maxFeatures: 0.8,
    replacement: true,
  });
  rf.train(Xtrain, ytrain);

  const testSet = test.length > 0 ? test : train;
  const preds = rf.predict(testSet.map((s) => s.vector));

  const confusion = labels.map(() => labels.map(() => 0));
  let correct = 0;
  testSet.forEach((s, i) => {
    const actual = labelIndex.get(s.label) as number;
    const pred = preds[i];
    if (confusion[actual] && confusion[actual][pred] !== undefined) {
      confusion[actual][pred]++;
    }
    if (actual === pred) correct++;
  });
  const accuracy = testSet.length ? correct / testSet.length : 0;

  return {
    model: rf,
    result: { accuracy, labels, confusion, nTrain: train.length, nTest: testSet.length },
  };
}

export function saveModel(model: RandomForestClassifier, labels: string[]): void {
  try {
    localStorage.setItem(
      MODEL_KEY,
      JSON.stringify({ model: model.toJSON(), labels }),
    );
  } catch {
    // переполнение localStorage — модель остаётся в памяти текущей сессии
  }
}

export function loadModel(): { model: RandomForestClassifier; labels: string[] } | null {
  try {
    const raw = localStorage.getItem(MODEL_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { model: unknown; labels: string[] };
    return { model: RandomForestClassifier.load(parsed.model), labels: parsed.labels };
  } catch {
    return null;
  }
}

export function predictLabel(
  model: RandomForestClassifier,
  labels: string[],
  vector: number[],
): string {
  const idx = model.predict([vector])[0];
  return labels[idx] ?? "UNKNOWN";
}
