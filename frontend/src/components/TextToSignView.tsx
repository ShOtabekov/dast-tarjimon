import { useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  InputAdornment,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import SearchIcon from "@mui/icons-material/Search";
import SignLanguageIcon from "@mui/icons-material/SignLanguage";

import { GESTURES } from "./gestureRecognizer";

interface TextToSignViewProps {
  onClose?: () => void;
}

interface Entry {
  id: string;
  emoji: string;
  tajik: string;
  name: string;
  description: string;
  keywords: string[];
}

// Схематичный значок формы руки (реальные фото/видео — на следующем этапе)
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

// Синонимы для поиска (таджикский + русский + латиница + цифры)
const KEYWORDS: Record<string, string[]> = {
  OPEN_PALM: ["салом", "привет", "здравствуй", "salom", "ладонь"],
  FIST: ["мушт", "кулак", "musht"],
  THUMBS_UP: ["хуб", "хорошо", "отлично", "хуб аст", "ok", "good"],
  POINTING: ["як", "1", "один", "yak"],
  TWO_FINGERS: ["ду", "2", "два", "du"],
  THREE_FINGERS: ["се", "3", "три", "se"],
  FOUR_FINGERS: ["чор", "4", "четыре", "chor"],
  PINKY_UP: ["ангушти хурд", "мизинец", "angushti hurd"],
};

const ENTRIES: Entry[] = Object.values(GESTURES).map((g) => ({
  id: g.id,
  emoji: EMOJI[g.id] ?? "\ud83d\udd90\ufe0f",
  tajik: g.tajik,
  name: g.name,
  description: g.description,
  keywords: KEYWORDS[g.id] ?? [],
}));

export default function TextToSignView({ onClose }: TextToSignViewProps) {
  const [query, setQuery] = useState("");

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return ENTRIES;
    return ENTRIES.filter(
      (e) =>
        e.tajik.toLowerCase().includes(q) ||
        e.name.toLowerCase().includes(q) ||
        e.keywords.some((k) => k.includes(q) || q.includes(k)),
    );
  }, [query]);

  return (
    <Stack spacing={2}>
      {onClose && (
        <Button
          variant="text"
          onClick={onClose}
          sx={{ alignSelf: "flex-start" }}
        >
          ← Назад
        </Button>
      )}

      <Typography variant="h5" sx={{ fontWeight: 700 }}>
        Текст → жест
      </Typography>

      <Typography color="text.secondary">
        Введите слово на таджикском или русском — покажем соответствующий
        жест.
      </Typography>

      <TextField
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Например: салом, ду, хуб…"
        fullWidth
        slotProps={{
          input: {
            startAdornment: (
              <InputAdornment position="start">
                <SearchIcon />
              </InputAdornment>
            ),
          },
        }}
      />

      {results.length === 0 ? (
        <Alert severity="info">
          Такого жеста пока нет в словаре. Доступные слова:{" "}
          {ENTRIES.map((e) => e.tajik).join(", ")}.
        </Alert>
      ) : (
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: {
              xs: "1fr 1fr",
              sm: "repeat(3, 1fr)",
            },
            gap: 2,
          }}
        >
          {results.map((e) => (
            <Paper
              key={e.id}
              variant="outlined"
              sx={{ p: 2, borderRadius: 3, textAlign: "center" }}
            >
              <Typography sx={{ fontSize: 56, lineHeight: 1 }}>
                {e.emoji}
              </Typography>

              <Typography
                variant="h6"
                sx={{ fontWeight: 700, mt: 1 }}
                lang="tg"
              >
                {e.tajik}
              </Typography>

              <Typography variant="body2" color="text.secondary">
                {e.name}
              </Typography>
            </Paper>
          ))}
        </Box>
      )}

      <Alert severity="info" icon={<SignLanguageIcon />}>
        Сейчас жесты показаны схематично (значок соответствует форме руки).
        Реальные фото и видео жестов добавим на следующем этапе.
      </Alert>
    </Stack>
  );
}
