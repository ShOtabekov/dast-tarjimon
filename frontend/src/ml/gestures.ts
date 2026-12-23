// gestures.ts — распознавание статичных жестов через готовый модуль fingerpose.
// Точки от MediaPipe Tasks (нормализованные {x,y,z}) передаём как массив [x,y,z];
// fingerpose считает сгибы и направления пальцев (инвариантно к масштабу).
import {
  Finger,
  FingerCurl,
  FingerDirection,
  GestureDescription,
  GestureEstimator,
} from "fingerpose";
import {
  GESTURES,
  type GestureInfo,
  type HandLandmark,
} from "../components/gestureRecognizer";

function setCurls(
  d: GestureDescription,
  fingers: number[],
  curl: number,
  conf = 1.0,
): void {
  for (const f of fingers) d.addCurl(f, curl, conf);
}

const FOUR = [Finger.Index, Finger.Middle, Finger.Ring, Finger.Pinky];

// OPEN_PALM — Салом (все пять пальцев разогнуты)
const openPalm = new GestureDescription("OPEN_PALM");
setCurls(openPalm, [Finger.Thumb, ...FOUR], FingerCurl.NoCurl, 1.0);

// FIST — Мушт (кулак)
const fist = new GestureDescription("FIST");
setCurls(fist, FOUR, FingerCurl.FullCurl, 1.0);
fist.addCurl(Finger.Thumb, FingerCurl.HalfCurl, 0.8);
fist.addCurl(Finger.Thumb, FingerCurl.FullCurl, 0.8);

// THUMBS_UP — Хуб (большой палец вверх)
const thumbsUp = new GestureDescription("THUMBS_UP");
thumbsUp.addCurl(Finger.Thumb, FingerCurl.NoCurl, 1.0);
thumbsUp.addDirection(Finger.Thumb, FingerDirection.VerticalUp, 1.0);
thumbsUp.addDirection(Finger.Thumb, FingerDirection.DiagonalUpLeft, 0.5);
thumbsUp.addDirection(Finger.Thumb, FingerDirection.DiagonalUpRight, 0.5);
setCurls(thumbsUp, FOUR, FingerCurl.FullCurl, 1.0);

// POINTING — Як (1): только указательный
const pointing = new GestureDescription("POINTING");
pointing.addCurl(Finger.Index, FingerCurl.NoCurl, 1.0);
setCurls(pointing, [Finger.Middle, Finger.Ring, Finger.Pinky], FingerCurl.FullCurl, 1.0);
pointing.addCurl(Finger.Thumb, FingerCurl.HalfCurl, 0.5);
pointing.addCurl(Finger.Thumb, FingerCurl.FullCurl, 0.5);

// TWO_FINGERS — Ду (2)
const two = new GestureDescription("TWO_FINGERS");
setCurls(two, [Finger.Index, Finger.Middle], FingerCurl.NoCurl, 1.0);
setCurls(two, [Finger.Ring, Finger.Pinky], FingerCurl.FullCurl, 1.0);
two.addCurl(Finger.Thumb, FingerCurl.HalfCurl, 0.5);
two.addCurl(Finger.Thumb, FingerCurl.FullCurl, 0.5);

// THREE_FINGERS — Се (3)
const three = new GestureDescription("THREE_FINGERS");
setCurls(three, [Finger.Index, Finger.Middle, Finger.Ring], FingerCurl.NoCurl, 1.0);
three.addCurl(Finger.Pinky, FingerCurl.FullCurl, 1.0);
three.addCurl(Finger.Thumb, FingerCurl.HalfCurl, 0.5);
three.addCurl(Finger.Thumb, FingerCurl.FullCurl, 0.5);

// FOUR_FINGERS — Чор (4)
const four = new GestureDescription("FOUR_FINGERS");
setCurls(four, FOUR, FingerCurl.NoCurl, 1.0);
four.addCurl(Finger.Thumb, FingerCurl.HalfCurl, 0.9);
four.addCurl(Finger.Thumb, FingerCurl.FullCurl, 0.9);

// PINKY_UP — Ангушти хурд (мизинец)
const pinkyUp = new GestureDescription("PINKY_UP");
pinkyUp.addCurl(Finger.Pinky, FingerCurl.NoCurl, 1.0);
setCurls(pinkyUp, [Finger.Index, Finger.Middle, Finger.Ring], FingerCurl.FullCurl, 1.0);
pinkyUp.addCurl(Finger.Thumb, FingerCurl.HalfCurl, 0.5);
pinkyUp.addCurl(Finger.Thumb, FingerCurl.FullCurl, 0.5);

const DESCRIPTIONS = [openPalm, fist, thumbsUp, pointing, two, three, four, pinkyUp];
const estimator = new GestureEstimator(DESCRIPTIONS);

const MIN_SCORE = 8.5;

export function recognizeWithFingerpose(
  landmarks: HandLandmark[],
): GestureInfo | null {
  if (!landmarks || landmarks.length < 21) return null;

  const lm = landmarks
    .slice(0, 21)
    .map((p) => [p.x, p.y, p.z] as [number, number, number]);

  let gestures: { name: string; score: number }[];
  try {
    gestures = estimator.estimate(lm, MIN_SCORE).gestures ?? [];
  } catch {
    return null;
  }

  if (gestures.length === 0) return null;

  const best = gestures.reduce((a, b) => (b.score > a.score ? b : a));
  const info = (GESTURES as Record<string, GestureInfo>)[best.name];
  if (!info) return null;

  return {
    ...info,
    confidence: Math.min(1, best.score / 10),
  };
}
