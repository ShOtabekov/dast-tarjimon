import { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  Paper,
  Stack,
  Typography,
} from "@mui/material";
import { FilesetResolver, HandLandmarker } from "@mediapipe/tasks-vision";

import {
  GESTURES,
  UNKNOWN_GESTURE,
  recognizeGesture,
  type GestureId,
  type GestureInfo,
  type HandLandmark,
} from "./gestureRecognizer";
import { recognizeWithFingerpose } from "../ml/gestures";
import { landmarksToVector } from "../ml/features";
import { loadModel, predictLabel } from "../ml/model";
import type { RandomForestClassifier } from "ml-random-forest";

interface PracticeViewProps {
  onClose?: () => void;
}

const WASM_URL =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm";
const MODEL_URL = "/models/hand_landmarker.task";
const HOLD_MS = 700;
const NEXT_DELAY = 1200;

const CONNECTIONS: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

const EMOJI: Record<string, string> = {
  OPEN_PALM: "\u270b",
  FIST: "\u270a",
  THUMBS_UP: "\ud83d\udc4d",
  POINTING: "\u261d\ufe0f",
  TWO_FINGERS: "\u270c\ufe0f",
  THREE_FINGERS: "\ud83e\udd1f",
  FOUR_FINGERS: "\ud83d\udd90\ufe0f",
  PINKY_UP: "\ud83e\udd19",
};

type GKey = keyof typeof GESTURES;
const KEYS = Object.keys(GESTURES) as GKey[];

export default function PracticeView({ onClose }: PracticeViewProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const landmarkerRef = useRef<HandLandmarker | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const animationRef = useRef<number | null>(null);
  const modelRef = useRef<{ model: RandomForestClassifier; labels: string[] } | null>(null);

  const targetRef = useRef<GKey>(KEYS[0]);
  const holdRef = useRef<{ id: string; since: number }>({ id: "", since: 0 });
  const lockRef = useRef(false);

  const [isInitializing, setIsInitializing] = useState(true);
  const [isCameraRunning, setIsCameraRunning] = useState(false);
  const [error, setError] = useState("");
  const [target, setTarget] = useState<GestureInfo>(GESTURES[KEYS[0]]);
  const [live, setLive] = useState<GestureInfo>(UNKNOWN_GESTURE);
  const [score, setScore] = useState({ correct: 0, total: 0 });
  const [streak, setStreak] = useState(0);
  const [status, setStatus] = useState<"idle" | "correct">("idle");

  const nextTarget = useCallback(() => {
    let pick = targetRef.current;
    while (pick === targetRef.current && KEYS.length > 1) {
      pick = KEYS[Math.floor(Math.random() * KEYS.length)];
    }
    targetRef.current = pick;
    setTarget(GESTURES[pick]);
  }, []);

  useEffect(() => {
    const first = KEYS[Math.floor(Math.random() * KEYS.length)];
    targetRef.current = first;
    setTarget(GESTURES[first]);
    modelRef.current = loadModel();
  }, []);

  const classify = useCallback((landmarks: HandLandmark[]): GestureInfo => {
    const trained = modelRef.current;
    if (trained) {
      const label = predictLabel(
        trained.model,
        trained.labels,
        landmarksToVector(landmarks),
      );
      if (label && label !== "UNKNOWN") {
        return { id: label as GestureId, name: label, tajik: label, description: "Модель ИИ" };
      }
    }
    const fp = recognizeWithFingerpose(landmarks);
    if (fp) return fp;
    return recognizeGesture(landmarks);
  }, []);

  const drawLandmarks = useCallback(
    (landmarks: HandLandmark[], width: number, height: number) => {
      const canvas = canvasRef.current;
      const context = canvas?.getContext("2d");
      if (!canvas || !context) return;

      canvas.width = width;
      canvas.height = height;
      context.clearRect(0, 0, width, height);

      const point = (i: number) => ({
        x: (1 - landmarks[i].x) * width,
        y: landmarks[i].y * height,
      });

      context.lineWidth = 3;
      context.strokeStyle = "#00E676";
      context.fillStyle = "#FFEB3B";
      context.lineCap = "round";

      for (const [a, b] of CONNECTIONS) {
        const p = point(a);
        const q = point(b);
        context.beginPath();
        context.moveTo(p.x, p.y);
        context.lineTo(q.x, q.y);
        context.stroke();
      }
      for (let i = 0; i < landmarks.length; i++) {
        const p = point(i);
        context.beginPath();
        context.arc(p.x, p.y, 5, 0, Math.PI * 2);
        context.fill();
      }
    },
    [],
  );

  const detectFrame = useCallback(() => {
    const video = videoRef.current;
    const landmarker = landmarkerRef.current;

    if (!video || !landmarker || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
      animationRef.current = requestAnimationFrame(detectFrame);
      return;
    }

    try {
      const result = landmarker.detectForVideo(video, performance.now());

      if (result.landmarks.length > 0) {
        const landmarks = result.landmarks[0] as HandLandmark[];
        drawLandmarks(landmarks, video.videoWidth, video.videoHeight);

        const detected = classify(landmarks);
        setLive(detected);

        if (!lockRef.current && detected.id === targetRef.current) {
          const now = Date.now();
          if (holdRef.current.id === detected.id) {
            if (now - holdRef.current.since >= HOLD_MS) {
              lockRef.current = true;
              setStatus("correct");
              setScore((s) => ({ correct: s.correct + 1, total: s.total + 1 }));
              setStreak((s) => s + 1);
              window.setTimeout(() => {
                nextTarget();
                setStatus("idle");
                holdRef.current = { id: "", since: 0 };
                lockRef.current = false;
              }, NEXT_DELAY);
            }
          } else {
            holdRef.current = { id: detected.id, since: now };
          }
        } else if (detected.id !== targetRef.current) {
          holdRef.current = { id: "", since: 0 };
        }
      } else {
        const canvas = canvasRef.current;
        const context = canvas?.getContext("2d");
        if (canvas && context) context.clearRect(0, 0, canvas.width, canvas.height);
        setLive(UNKNOWN_GESTURE);
        holdRef.current = { id: "", since: 0 };
      }
    } catch (e) {
      console.error("Ошибка распознавания:", e);
    }

    animationRef.current = requestAnimationFrame(detectFrame);
  }, [drawLandmarks, classify, nextTarget]);

  const startCamera = useCallback(async () => {
    setError("");
    try {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;

      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Браузер не поддерживает камеру. Откройте через localhost.");
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;

      const video = videoRef.current;
      if (!video) throw new Error("Видеоэлемент не найден.");
      video.srcObject = stream;
      await video.play();

      setIsCameraRunning(true);
      holdRef.current = { id: "", since: 0 };
      lockRef.current = false;

      if (animationRef.current !== null) cancelAnimationFrame(animationRef.current);
      animationRef.current = requestAnimationFrame(detectFrame);
    } catch (e) {
      const name = e instanceof Error ? e.name : "";
      if (name === "NotReadableError") {
        setError("Камера занята другой программой или вкладкой.");
      } else if (name === "NotAllowedError") {
        setError("Доступ к камере запрещён. Разрешите камеру в браузере.");
      } else {
        setError(e instanceof Error ? e.message : "Не удалось запустить камеру.");
      }
      setIsCameraRunning(false);
    }
  }, [detectFrame]);

  const stopCamera = useCallback(() => {
    if (animationRef.current !== null) {
      cancelAnimationFrame(animationRef.current);
      animationRef.current = null;
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.srcObject = null;
    }
    setIsCameraRunning(false);
    setLive(UNKNOWN_GESTURE);
    holdRef.current = { id: "", since: 0 };
    lockRef.current = false;
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function init() {
      setIsInitializing(true);
      setError("");
      try {
        const vision = await FilesetResolver.forVisionTasks(WASM_URL);
        const landmarker = await HandLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: MODEL_URL, delegate: "CPU" },
          runningMode: "VIDEO",
          numHands: 1,
          minHandDetectionConfidence: 0.55,
          minHandPresenceConfidence: 0.55,
          minTrackingConfidence: 0.55,
        });
        if (cancelled) {
          landmarker.close();
          return;
        }
        landmarkerRef.current = landmarker;
      } catch (e) {
        console.error("Ошибка инициализации MediaPipe:", e);
        if (!cancelled) {
          setError("Не удалось загрузить MediaPipe или модель. Проверьте интернет и public/models/hand_landmarker.task.");
        }
      } finally {
        if (!cancelled) setIsInitializing(false);
      }
    }
    void init();
    return () => {
      cancelled = true;
      if (animationRef.current !== null) cancelAnimationFrame(animationRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      landmarkerRef.current?.close();
      landmarkerRef.current = null;
    };
  }, []);

  const accuracy =
    score.total > 0 ? Math.round((score.correct / score.total) * 100) : 0;

  return (
    <Stack spacing={2}>
      {onClose && (
        <Button
          variant="text"
          onClick={() => {
            stopCamera();
            onClose();
          }}
          sx={{ alignSelf: "flex-start" }}
        >
          ← Назад
        </Button>
      )}

      <Typography variant="h5" sx={{ fontWeight: 700 }}>
        Тренажёр жестов
      </Typography>
      <Typography color="text.secondary">
        Повторяйте показанный жест перед камерой — приложение проверит и посчитает очки.
      </Typography>

      <Paper
        variant="outlined"
        sx={{
          p: 3,
          borderRadius: 3,
          textAlign: "center",
          bgcolor: status === "correct" ? "#dcfce7" : "#f8fafc",
          borderColor: status === "correct" ? "#16a34a" : "#e2e8f0",
        }}
      >
        <Typography color="text.secondary" variant="body2">
          Покажите жест
        </Typography>
        <Typography sx={{ fontSize: 64, lineHeight: 1.2 }}>
          {EMOJI[target.id] ?? "\ud83d\udd90\ufe0f"}
        </Typography>
        <Typography variant="h4" sx={{ fontWeight: 800 }} lang="tg">
          {target.tajik}
        </Typography>
        <Typography color="text.secondary">{target.name}</Typography>
        {status === "correct" && (
          <Typography sx={{ mt: 1, fontWeight: 700 }} color="success.main">
            Верно! 🎉
          </Typography>
        )}
      </Paper>

      {error && <Alert severity="error">{error}</Alert>}

      <Paper
        variant="outlined"
        sx={{ position: "relative", overflow: "hidden", borderRadius: 3, bgcolor: "#111", minHeight: 240 }}
      >
        <Box
          component="video"
          ref={videoRef}
          autoPlay
          muted
          playsInline
          sx={{ width: "100%", display: "block", transform: "scaleX(-1)", minHeight: 240, objectFit: "cover" }}
        />
        <Box
          component="canvas"
          ref={canvasRef}
          sx={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }}
        />
        {!isCameraRunning && (
          <Box
            sx={{
              position: "absolute", inset: 0, display: "grid", placeItems: "center",
              color: "white", bgcolor: "rgba(0,0,0,0.45)", p: 2, textAlign: "center",
            }}
          >
            <Typography>
              {isInitializing ? "Загрузка модели..." : "Нажмите «Включить камеру»"}
            </Typography>
          </Box>
        )}
      </Paper>

      <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", gap: 1 }}>
        <Button variant="contained" onClick={() => void startCamera()} disabled={isInitializing || isCameraRunning}>
          Включить камеру
        </Button>
        <Button variant="outlined" onClick={stopCamera} disabled={!isCameraRunning}>
          Остановить
        </Button>
        <Button
          variant="outlined"
          onClick={() => {
            holdRef.current = { id: "", since: 0 };
            lockRef.current = false;
            setStatus("idle");
            nextTarget();
          }}
        >
          Пропустить
        </Button>
        <Button
          variant="text"
          color="error"
          onClick={() => {
            setScore({ correct: 0, total: 0 });
            setStreak(0);
          }}
        >
          Сбросить счёт
        </Button>
      </Stack>

      <Paper variant="outlined" sx={{ p: 2, borderRadius: 3 }}>
        <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", gap: 1, alignItems: "center" }}>
          <Chip color="success" label={`Правильно: ${score.correct}`} />
          <Chip variant="outlined" label={`Попыток: ${score.total}`} />
          <Chip variant="outlined" label={`Серия: ${streak}`} />
          <Chip variant="outlined" label={`Точность: ${accuracy}%`} />
          <Box sx={{ flexGrow: 1 }} />
          <Typography variant="body2" color="text.secondary">
            Вы показываете:{" "}
            <b lang="tg">{live.id === "UNKNOWN" ? "—" : live.tajik}</b>
            {live.confidence != null && live.id !== "UNKNOWN"
              ? ` (${Math.round(live.confidence * 100)}%)`
              : ""}
          </Typography>
        </Stack>
      </Paper>
    </Stack>
  );
}
