import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  Divider,
  MenuItem,
  Paper,
  Select,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { FilesetResolver, HandLandmarker } from "@mediapipe/tasks-vision";

import type { HandLandmark } from "./gestureRecognizer";
import { landmarksToVector, VECTOR_SIZE } from "../ml/features";
import {
  type GestureSample,
  loadDataset,
  saveDataset,
  countByLabel,
  downloadCSV,
  fromCSV,
} from "../ml/dataset";
import { trainModel, saveModel, type TrainResult } from "../ml/model";

interface TrainingViewProps {
  onClose?: () => void;
}

const WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm";
const MODEL_URL = "/models/hand_landmarker.task";

// Статический набор жестов (надёжен для покадровой модели).
// Числа — статичные формы руки; слова сверяйте по spreadthesign / Slovo.
// Можно добавить свой жест в поле ниже.
const PRESET_LABELS = ["Салом", "Рахмат", "Ҳа", "Не", "Як", "Ду", "Се", "Чор", "Панҷ"];

export default function TrainingView({ onClose }: TrainingViewProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const landmarkerRef = useRef<HandLandmarker | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const animationRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const samplesRef = useRef<GestureSample[]>(loadDataset());
  const recordingRef = useRef(false);
  const labelRef = useRef<string>(PRESET_LABELS[0]);
  const autoStopAtRef = useRef(0);

  const [isInitializing, setIsInitializing] = useState(true);
  const [isCameraRunning, setIsCameraRunning] = useState(false);
  const [error, setError] = useState("");
  const [recording, setRecording] = useState(false);
  const [currentLabel, setCurrentLabel] = useState<string>(PRESET_LABELS[0]);
  const [customLabel, setCustomLabel] = useState("");
  const [tick, setTick] = useState(0); // для обновления счётчиков
  const [result, setResult] = useState<TrainResult | null>(null);
  const [training, setTraining] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [targetCount, setTargetCount] = useState(200);

  const counts = useMemo(
    () => countByLabel(samplesRef.current),
    [tick],
  );
  const total = samplesRef.current.length;

  // Обновляем счётчики на экране раз в 200 мс
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 200);
    return () => clearInterval(id);
  }, []);

  const drawLandmarks = useCallback(
    (landmarks: HandLandmark[], width: number, height: number) => {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (!canvas || !ctx) return;
      canvas.width = width;
      canvas.height = height;
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = recordingRef.current ? "#FF5252" : "#2EA98C";
      for (const lm of landmarks) {
        ctx.beginPath();
        ctx.arc((1 - lm.x) * width, lm.y * height, 5, 0, Math.PI * 2);
        ctx.fill();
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
      const res = landmarker.detectForVideo(video, performance.now());
      if (res.landmarks.length > 0) {
        const landmarks = res.landmarks[0] as HandLandmark[];
        drawLandmarks(landmarks, video.videoWidth, video.videoHeight);
        if (recordingRef.current) {
          const vector = landmarksToVector(landmarks);
          samplesRef.current.push({ label: labelRef.current, vector });
          if (autoStopAtRef.current > 0 && samplesRef.current.length >= autoStopAtRef.current) {
            recordingRef.current = false;
            autoStopAtRef.current = 0;
            setRecording(false);
            saveDataset(samplesRef.current);
          }
        }
      } else {
        const canvas = canvasRef.current;
        canvas?.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height);
      }
    } catch (e) {
      console.error("Ошибка распознавания:", e);
    }
    animationRef.current = requestAnimationFrame(detectFrame);
  }, [drawLandmarks]);

  const startCamera = useCallback(async () => {
    setError("");
    try {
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
      if (animationRef.current !== null) cancelAnimationFrame(animationRef.current);
      animationRef.current = requestAnimationFrame(detectFrame);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось запустить камеру.");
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
    recordingRef.current = false;
    setRecording(false);
    setIsCameraRunning(false);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function init() {
      setIsInitializing(true);
      try {
        const vision = await FilesetResolver.forVisionTasks(WASM_URL);
        const lm = await HandLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: MODEL_URL, delegate: "CPU" },
          runningMode: "VIDEO",
          numHands: 1,
          minHandDetectionConfidence: 0.55,
          minHandPresenceConfidence: 0.55,
          minTrackingConfidence: 0.55,
        });
        if (cancelled) {
          lm.close();
          return;
        }
        landmarkerRef.current = lm;
      } catch (e) {
        console.error(e);
        if (!cancelled)
          setError("Не удалось загрузить MediaPipe или модель hand_landmarker.task.");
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

  const effectiveLabel = customLabel.trim() || currentLabel;

  const toggleRecording = () => {
    labelRef.current = effectiveLabel;
    recordingRef.current = !recordingRef.current;
    setRecording(recordingRef.current);
  };

  const startAuto = () => {
    if (!isCameraRunning || recording || countdown !== null) return;
    labelRef.current = effectiveLabel;
    let n = 3;
    setCountdown(n);
    const id = setInterval(() => {
      n -= 1;
      if (n <= 0) {
        clearInterval(id);
        setCountdown(null);
        autoStopAtRef.current = samplesRef.current.length + Math.max(10, targetCount);
        recordingRef.current = true;
        setRecording(true);
      } else {
        setCountdown(n);
      }
    }, 1000);
  };

  const persist = () => {
    saveDataset(samplesRef.current);
    setTick((t) => t + 1);
  };

  const clearLabel = (label: string) => {
    samplesRef.current = samplesRef.current.filter((s) => s.label !== label);
    saveDataset(samplesRef.current);
    setTick((t) => t + 1);
  };

  const clearAll = () => {
    samplesRef.current = [];
    saveDataset(samplesRef.current);
    setResult(null);
    setTick((t) => t + 1);
  };

  const importCSV = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || "");
      const imported = fromCSV(text).filter(
        (s) => s.vector.length === VECTOR_SIZE && s.vector.every((v) => Number.isFinite(v)),
      );
      samplesRef.current = samplesRef.current.concat(imported);
      saveDataset(samplesRef.current);
      setError(imported.length ? "" : "В файле не найдено корректных строк (ожидается CSV из этой же программы).");
      setTick((t) => t + 1);
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const handleTrain = () => {
    setError("");
    const labelsCount = Object.keys(counts).length;
    if (labelsCount < 2) {
      setError("Нужно минимум 2 разных жеста для обучения.");
      return;
    }
    setTraining(true);
    // даём UI перерисоваться перед тяжёлым обучением
    setTimeout(() => {
      try {
        const { model, result: res } = trainModel(samplesRef.current);
        saveModel(model, res.labels);
        setResult(res);
      } catch (e) {
        setError("Ошибка обучения: " + (e instanceof Error ? e.message : String(e)));
      } finally {
        setTraining(false);
      }
    }, 50);
  };

  return (
    <Stack spacing={2}>
      {onClose && (
        <Button variant="text" onClick={() => { stopCamera(); onClose(); }} sx={{ alignSelf: "flex-start" }}>
          ← Назад
        </Button>
      )}

      <Typography variant="h5" sx={{ fontWeight: 700 }}>
        Сбор данных и обучение модели
      </Typography>
      <Typography color="text.secondary">
        Запишите по 150–300 образцов на каждый жест (меняя положение руки и освещение),
        затем обучите модель. Все данные остаются в браузере.
      </Typography>

      {error && <Alert severity="error">{error}</Alert>}

      <Paper variant="outlined" sx={{ position: "relative", overflow: "hidden", borderRadius: 3, bgcolor: "#111", minHeight: 260 }}>
        <Box component="video" ref={videoRef} autoPlay muted playsInline
          sx={{ width: "100%", display: "block", transform: "scaleX(-1)", minHeight: 260, objectFit: "cover" }} />
        <Box component="canvas" ref={canvasRef}
          sx={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }} />
        {!isCameraRunning && (
          <Box sx={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: "white", bgcolor: "rgba(0,0,0,0.45)", p: 2, textAlign: "center" }}>
            <Typography>{isInitializing ? "Загрузка модели..." : "Нажмите «Включить камеру»"}</Typography>
          </Box>
        )}
        {countdown !== null && (
          <Box sx={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: "white", bgcolor: "rgba(0,0,0,0.5)" }}>
            <Typography sx={{ fontSize: 120, fontWeight: 800 }}>{countdown}</Typography>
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
      </Stack>

      <Paper variant="outlined" sx={{ p: 2, borderRadius: 3 }}>
        <Stack spacing={2}>
          <Typography sx={{ fontWeight: 600 }}>Запись жеста</Typography>
          <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", gap: 1, alignItems: "center" }}>
            <Select size="small" value={currentLabel} onChange={(e) => setCurrentLabel(e.target.value)} sx={{ minWidth: 140 }}>
              {PRESET_LABELS.map((l) => <MenuItem key={l} value={l}>{l}</MenuItem>)}
            </Select>
            <TextField size="small" label="или свой жест" value={customLabel} onChange={(e) => setCustomLabel(e.target.value)} />
            <Button
              variant={recording ? "contained" : "outlined"}
              color={recording ? "error" : "primary"}
              onClick={toggleRecording}
              disabled={!isCameraRunning}
            >
              {recording ? `■ Стоп (${effectiveLabel})` : `● Запись (${effectiveLabel})`}
            </Button>
            <TextField
              size="small"
              type="number"
              label="Образцов"
              value={targetCount}
              onChange={(e) => setTargetCount(Math.max(10, Number(e.target.value) || 0))}
              sx={{ width: 110 }}
            />
            <Button
              variant="contained"
              color="secondary"
              onClick={startAuto}
              disabled={!isCameraRunning || recording || countdown !== null}
            >
              ● Авто ({targetCount})
            </Button>
          </Stack>
          <Typography variant="body2" color="text.secondary">
            Всего образцов: {total}
          </Typography>
          <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", gap: 1 }}>
            {Object.entries(counts).map(([label, n]) => (
              <Chip key={label} label={`${label}: ${n}`} onDelete={() => clearLabel(label)} />
            ))}
          </Stack>
          <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", gap: 1 }}>
            <Button size="small" variant="outlined" onClick={persist}>Сохранить в браузере</Button>
            <Button size="small" variant="outlined" onClick={() => downloadCSV(samplesRef.current)}>Скачать CSV</Button>
            <Button size="small" variant="outlined" onClick={() => fileInputRef.current?.click()}>Загрузить CSV</Button>
            <input ref={fileInputRef} type="file" accept=".csv" style={{ display: "none" }} onChange={importCSV} />
            <Button size="small" variant="text" color="error" onClick={clearAll}>Очистить всё</Button>
          </Stack>
        </Stack>
      </Paper>

      <Paper variant="outlined" sx={{ p: 2, borderRadius: 3 }}>
        <Stack spacing={2}>
          <Typography sx={{ fontWeight: 600 }}>Обучение модели (Random Forest)</Typography>
          <Box>
            <Button variant="contained" onClick={handleTrain} disabled={training || total < 10}>
              {training ? "Обучение..." : "Обучить модель"}
            </Button>
          </Box>

          {result && (
            <Stack spacing={1}>
              <Divider />
              <Typography variant="h6" color="primary">
                Точность (accuracy): {(result.accuracy * 100).toFixed(1)}%
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Жестов: {result.labels.length} · Обучение: {result.nTrain} · Тест: {result.nTest}
              </Typography>

              <Typography sx={{ fontWeight: 600, mt: 1 }}>Матрица ошибок</Typography>
              <Box sx={{ overflowX: "auto" }}>
                <Box component="table" sx={{ borderCollapse: "collapse", "& td, & th": { border: "1px solid #ddd", px: 1, py: 0.5, textAlign: "center", fontSize: 13 } }}>
                  <thead>
                    <tr>
                      <th></th>
                      {result.labels.map((l) => <th key={l}>{l}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {result.confusion.map((row, i) => (
                      <tr key={result.labels[i]}>
                        <th>{result.labels[i]}</th>
                        {row.map((v, j) => (
                          <td key={j} style={{ background: i === j && v > 0 ? "#E6F4EF" : undefined, fontWeight: i === j ? 700 : 400 }}>{v}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </Box>
              </Box>
              <Alert severity="success">
                Модель сохранена в браузере. Эту точность и матрицу можно вставить в описание и презентацию.
              </Alert>
            </Stack>
          )}
        </Stack>
      </Paper>
    </Stack>
  );
}
