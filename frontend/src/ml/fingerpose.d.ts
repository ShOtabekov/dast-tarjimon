declare module "fingerpose" {
  export const Finger: {
    Thumb: number; Index: number; Middle: number; Ring: number; Pinky: number;
    all: number[];
  };
  export const FingerCurl: { NoCurl: number; HalfCurl: number; FullCurl: number };
  export const FingerDirection: {
    VerticalUp: number; VerticalDown: number;
    HorizontalLeft: number; HorizontalRight: number;
    DiagonalUpRight: number; DiagonalUpLeft: number;
    DiagonalDownRight: number; DiagonalDownLeft: number;
  };
  export class GestureDescription {
    constructor(name: string);
    addCurl(finger: number, curl: number, confidence: number): void;
    addDirection(finger: number, direction: number, confidence: number): void;
    setWeight(finger: number, weight: number): void;
  }
  export class GestureEstimator {
    constructor(knownGestures: GestureDescription[]);
    estimate(
      landmarks: number[][],
      minScore: number,
    ): { poseData: unknown[]; gestures: { name: string; score: number }[] };
  }
}
