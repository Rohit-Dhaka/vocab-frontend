
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Eye,
  EyeOff,
  Check,
  X,
  ChevronLeft,
  ChevronRight,
  Volume2,
  Shuffle,
  MoreVertical,
  Settings2,
  RotateCcw,
  Trophy,
  Image as ImageIcon,
  Languages,
  Brain,
  BarChart3,
  ListChecks,
} from "lucide-react";
import { getWords, updateWord } from "../api";

// --------------------------------------------------
// Constants
// --------------------------------------------------

const MAX_WORDS = 1000;
const MAX_HISTORY = 100;

const LANG_KEY = "practice-language";
const HIDE_MEANING_KEY = "practice-hide-meaning";
const SETTINGS_KEY = "practice-settings";
const MODE_KEY = "practice-mode";
const LEVEL_KEY = "practice-level";

const LANGUAGES = [
  { value: "", label: "All" },
  { value: "english", label: "English" },
  { value: "german", label: "German" },
];

const LEVELS = [
  { value: "", label: "All levels" },
  { value: "A1", label: "A1" },
  { value: "A2", label: "A2" },
  { value: "B1", label: "B1" },
  { value: "B2", label: "B2" },
  { value: "C1", label: "C1" },
  { value: "C2", label: "C2" },
];

const LANG_CODE = {
  english: "en-US",
  german: "de-DE",
};

const STATUSES = [
  { value: "not_started", label: "Not started" },
  { value: "in_progress", label: "In progress" },
  { value: "done", label: "Done" },
];

// Practice feature settings
const DEFAULT_SETTINGS = {
  showImage: true,
  showPronunciation: true,
  showMeaning: true,
  showProgress: true,
  showStatus: true,
  showAnswerTest: true,
  priorityMode: true,
};

const normalize = (text) =>
  String(text ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");

const toHttps = (url) => (url || "").replace(/^http:\/\//i, "https://");

const getProgress = (word) => {
  const progress = Number(word.progress);
  return Number.isFinite(progress)
    ? Math.min(100, Math.max(0, progress))
    : 0;
};

const getStatus = (word) => word.status || "not_started";

const getPracticeWeight = (word) =>
  1 + Math.floor(getProgress(word) / 20);

const shuffle = (list) => {
  const array = [...list];

  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }

  return array;
};

const speak = (text, lang) => {
  if (!text || !("speechSynthesis" in window)) return;

  window.speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = lang;
  utterance.rate = 0.85;

  window.speechSynthesis.speak(utterance);
};

// --------------------------------------------------
// Weighted priority bag
// Higher progress words are grouped first.
// Within the same progress level, order is shuffled.
// Each word receives repeat tickets based on progress.
// --------------------------------------------------

const createWeightedBag = (pool, priorityMode = true) => {
  const groups = new Map();

  for (const [id, word] of pool.entries()) {
    const progress = getProgress(word);

    if (!groups.has(progress)) {
      groups.set(progress, []);
    }

    groups.get(progress).push({ id, word });
  }

  const levels = [...groups.keys()].sort((a, b) =>
    priorityMode ? b - a : a - b,
  );

  const tickets = [];

  for (const progress of levels) {
    const words = shuffle(groups.get(progress));

    for (const { id, word } of words) {
      const weight = getPracticeWeight(word);

      for (let i = 0; i < weight; i++) {
        tickets.push(id);
      }
    }
  }

  return tickets;
};

// Accept full meaning or individual comma/semicolon/slash meanings.
const isCorrect = (answer, word) => {
  const typed = normalize(answer);

  if (!typed) return false;

  return [word.hindiMeaning, word.englishMeaning].some((meaning) => {
    const full = normalize(meaning);

    const parts = full.split(/[,;/]/).map(normalize).filter(Boolean);

    return typed === full || parts.includes(typed);
  });
};

// --------------------------------------------------
// Skeleton
// --------------------------------------------------

const Bone = ({ className = "" }) => (
  <div className={`animate-pulse rounded-xl bg-slate-200 ${className}`} />
);

function WordCardSkeleton() {
  return (
    <div
      className="mx-auto max-w-md space-y-3 px-4 pb-4"
      aria-busy="true"
      aria-label="Loading words"
    >
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white px-4 py-5">
        <div className="flex items-center justify-center gap-3">
          <Bone className="h-10 w-44" />
          <Bone className="h-10 w-10 rounded-full" />
        </div>

        <div className="flex gap-2">
          <Bone className="h-11 flex-1 rounded-2xl" />
          <Bone className="h-11 flex-1 rounded-2xl" />
        </div>
      </div>

      <Bone className="h-24 w-full rounded-2xl" />
      <Bone className="h-40 w-full rounded-2xl" />
      <Bone className="h-28 w-full rounded-2xl" />
    </div>
  );
}

// --------------------------------------------------
// Word image
// --------------------------------------------------

function WordImage({ image, alt }) {
  const [failed, setFailed] = useState(false);
  const url = toHttps(image?.url);

  useEffect(() => {
    setFailed(false);
  }, [url]);

  if (!url) return null;

  if (failed) {
    return (
      <p className="mx-auto mt-4 w-fit rounded-xl bg-white/15 px-3 py-2 text-xs">
        Image failed to load
      </p>
    );
  }

  return (
    <img
      src={url}
      alt={alt || "Vocabulary"}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="mx-auto mt-4 max-h-48 max-w-full rounded-2xl border border-white/40 bg-white/10 object-cover"
    />
  );
}

// --------------------------------------------------
// Toggle
// --------------------------------------------------

function Toggle({ checked, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${
        checked
          ? "border-indigo-600 bg-indigo-600"
          : "border-slate-300 bg-slate-200"
      }`}
    >
      <span
        className={`inline-block h-4 w-4 rounded-full bg-white transition-transform ${
          checked ? "translate-x-5" : "translate-x-1"
        }`}
      />
    </button>
  );
}

// --------------------------------------------------
// Settings item
// --------------------------------------------------

function SettingItem({ icon: Icon, label, description, checked, onChange }) {
  return (
    <div className="flex items-center justify-between gap-3 py-3">
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600">
          <Icon size={17} />
        </div>

        <div className="min-w-0">
          <p className="text-sm font-medium text-slate-800">{label}</p>
          {description && (
            <p className="text-xs text-slate-400">{description}</p>
          )}
        </div>
      </div>

      <Toggle checked={checked} onChange={onChange} label={label} />
    </div>
  );
}

// --------------------------------------------------
// Word card
// --------------------------------------------------

function WordCard({
  word,
  hideMeaningMode,
  settings,
  onDone,
  onUpdate,
})  {
  const [status, setStatus] = useState(getStatus(word));
  const [progress, setProgress] = useState(getProgress(word));
  const [level, setLevel] = useState(word.level || "A1");
  const [saveState, setSaveState] = useState("");

  const [revealed, setRevealed] = useState(!hideMeaningMode);
  const [answer, setAnswer] = useState("");
  const [result, setResult] = useState(null);

  const saved = useRef({
    status: getStatus(word),
    progress: getProgress(word),
    level: word.level || "A1",
  });

  const latest = useRef({ status, progress, level });

  latest.current = { status, progress, level };

  const changeStatus = (next) => {
    setStatus(next);

    if (next === "not_started") {
      setProgress(0);
    } else if (next === "done") {
      setProgress(100);
    } else if (progress < 1 || progress > 99) {
      setProgress(50);
    }
  };

  const changeProgress = (value) => {
    const next = Number(value);

    setProgress(next);
    setStatus(
      next === 0
        ? "not_started"
        : next === 100
          ? "done"
          : "in_progress",
    );
  };

  // Auto save
  useEffect(() => {
    const previous = saved.current;

    if (
      previous.status === status &&
      previous.progress === progress &&
      previous.level === level
    ) {
      return;
    }

    setSaveState("saving");

    const snapshot = { status, progress, level };

    const timer = setTimeout(async () => {
      try {
        await updateWord(word._id, snapshot);

        saved.current = snapshot;
        setSaveState("saved");

        onUpdate(word._id, snapshot);

        if (snapshot.status === "done") {
          onDone(word._id);
        }
      } catch (err) {
        setSaveState(err.message || "Unable to save changes");
      }
    }, 500);

    return () => clearTimeout(timer);
  }, [status, progress, level, word._id, onDone, onUpdate]);

  // Flush pending save when leaving card
  useEffect(() => {
    return () => {
      const previous = saved.current;
      const current = latest.current;

      if (
        previous.status === current.status &&
        previous.progress === current.progress &&
        previous.level === current.level
      ) {
        return;
      }

      const snapshot = { ...current };
      saved.current = snapshot;

      updateWord(word._id, snapshot)
        .then(() => {
          onUpdate(word._id, snapshot);

          if (snapshot.status === "done") {
            onDone(word._id);
          }
        })
        .catch(() => {});
    };
  }, [word._id, onDone, onUpdate]);

  const checkAnswer = (e) => {
    e.preventDefault();
    setResult(isCorrect(answer, word) ? "correct" : "wrong");
  };

  const lang = LANG_CODE[word.language] || "en-US";
  const isGerman = word.language === "german";

  return (
    <div className="mx-auto max-w-md space-y-3 px-4 pb-4">
      {/* Word hero */}
      <div
        className={`relative overflow-hidden rounded-2xl border px-3 py-4 text-center text-white ${
          isGerman
            ? "border-rose-500 bg-gradient-to-br from-rose-500 to-orange-500"
            : "border-indigo-600 bg-gradient-to-br from-indigo-600 to-violet-600"
        }`}
      >
        {settings.showImage && <WordImage image={word.image} alt={word.word} />}

        <span className="absolute left-2 top-2 rounded-full border border-white/30 bg-white/15 px-2 py-1 text-[11px] font-semibold uppercase tracking-wide">
          {level}
        </span>

        <div className="mt-5 flex items-center justify-center gap-3">
          <h2 className="break-words text-4xl font-extrabold leading-tight">
            {word.word}
          </h2>

          <button
            type="button"
            onClick={() => speak(word.word, lang)}
            aria-label="Listen to the word"
            className="shrink-0 rounded-full border border-white/30 bg-white/15 p-2.5 active:scale-95"
          >
            <Volume2 size={20} />
          </button>
        </div>

        {settings.showPronunciation && (
          <div className="mt-4 grid grid-cols-2 gap-2">
            {[
              {
                label: "English pronunciation",
                text: word.pronunciationEnglish,
              },
              {
                label: "Hindi pronunciation",
                text: word.pronunciationHindi,
              },
            ].map((item) => (
              <div
                key={item.label}
                className="flex min-w-0 items-center justify-between gap-2 rounded-2xl border border-white/20 bg-white/10 px-3 py-2.5"
              >
                <p className="min-w-0 break-words text-left text-sm font-medium">
                  {item.text || (
                    <span className="text-white/60">Not added</span>
                  )}
                </p>

                <button
                  type="button"
                  disabled={!item.text}
                  onClick={() => speak(item.text, lang)}
                  aria-label={`Listen to ${item.label}`}
                  className="shrink-0 rounded-full border border-white/30 bg-white/15 p-2 disabled:opacity-30"
                >
                  <Volume2 size={16} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Meaning */}
      {settings.showMeaning && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                Meaning
              </p>

              {revealed ? (
                <div className="space-y-1">
                  <p className="break-words text-lg font-semibold text-slate-800">
                    {word.hindiMeaning || "Meaning not added"}
                  </p>

                  <p className="break-words text-sm text-slate-500">
                    {word.englishMeaning || "English meaning not added"}
                  </p>
                </div>
              ) : (
                <div className="space-y-2" aria-label="Meaning hidden">
                  <div className="h-5 w-3/4 rounded-lg bg-slate-100" />
                  <div className="h-4 w-1/2 rounded-lg bg-slate-100" />

                  <p className="pt-1 text-xs text-slate-400">
                    Try to remember the meaning before revealing it.
                  </p>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setRevealed((value) => !value)}
              aria-label={revealed ? "Hide meaning" : "Show meaning"}
              className={`rounded-xl border p-2.5 ${
                revealed
                  ? "border-indigo-600 bg-indigo-600 text-white"
                  : "border-slate-200 bg-slate-100 text-slate-600"
              }`}
            >
              {revealed ? <EyeOff size={20} /> : <Eye size={20} />}
            </button>
          </div>
        </div>
      )}

      {/* Status and progress */}
      {(settings.showStatus || settings.showProgress) && (
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4">
          {settings.showStatus && (
            <div className="grid grid-cols-3 gap-2">
              {STATUSES.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => changeStatus(item.value)}
                  className={`rounded-xl border px-1 py-2 text-xs font-semibold ${
                    status === item.value
                      ? item.value === "done"
                        ? "border-emerald-600 bg-emerald-600 text-white"
                        : "border-indigo-600 bg-indigo-600 text-white"
                      : "border-slate-200 bg-slate-50 text-slate-600"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}

          {settings.showProgress && (
            <div>
              <div className="mb-2 flex justify-between text-xs font-medium text-slate-500">
                <label htmlFor={`progress-${word._id}`}>
                  Learning progress
                </label>

                <span className="font-semibold text-indigo-600">
                  {progress}%
                </span>
              </div>

              <input
                id={`progress-${word._id}`}
                type="range"
                min="0"
                max="100"
                value={progress}
                onChange={(e) => changeProgress(e.target.value)}
                className="w-full touch-none accent-indigo-600"
              />

              <div className="mt-1 flex justify-between text-[10px] text-slate-400">
                <span>Not started</span>
                <span>In progress</span>
                <span>Completed</span>
              </div>
            </div>
          )}

          <p role="status" className="min-h-4 text-xs text-slate-400">
            {saveState === "saving" && "Saving changes..."}
            {saveState === "saved" && "Changes saved"}
            {saveState &&
              saveState !== "saving" &&
              saveState !== "saved" && (
                <span className="text-red-600">{saveState}</span>
              )}
          </p>
        </div>
      )}

      {/* Answer test */}
      {settings.showAnswerTest && (
        <form
          onSubmit={checkAnswer}
          className="rounded-2xl border border-slate-200 bg-white p-4"
        >
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
            Test your memory
          </p>

          <div className="flex gap-2">
            <input
              value={answer}
              onChange={(e) => {
                setAnswer(e.target.value);
                setResult(null);
              }}
              placeholder="Type the meaning in Hindi or English"
              className={`min-w-0 flex-1 rounded-xl border bg-slate-50 px-3 py-2.5 text-sm outline-none ${
                result === "correct"
                  ? "border-emerald-500 bg-emerald-50"
                  : result === "wrong"
                    ? "border-red-500 bg-red-50"
                    : "border-slate-200 focus:border-indigo-500"
              }`}
            />

            <button
              type="submit"
              className="rounded-xl border border-indigo-600 bg-indigo-600 px-4 text-sm font-semibold text-white active:scale-95"
            >
              Check
            </button>
          </div>

          {result === "correct" && (
            <p className="mt-2 flex items-center gap-1 text-sm font-medium text-emerald-600">
              <Check size={16} />
              Correct!
            </p>
          )}

          {result === "wrong" && (
            <p className="mt-2 flex items-center gap-1 text-sm font-medium text-red-600">
              <X size={16} />
              Wrong, try again.
            </p>
          )}
        </form>
      )}
    </div>
  );
}

// --------------------------------------------------
// Practice page
// --------------------------------------------------

export default function Practice() {
  const [language, setLanguage] = useState(() => {
    try {
      const saved = localStorage.getItem(LANG_KEY);
      return LANGUAGES.some((item) => item.value === saved) ? saved : "";
    } catch {
      return "";
    }
  });

  const [levelFilter, setLevelFilter] = useState(() => {
    try {
      const saved = localStorage.getItem(LEVEL_KEY) || "";
      return LEVELS.some((item) => item.value === saved) ? saved : "";
    } catch {
      return "";
    }
  });

  const [hideMeaningMode, setHideMeaningMode] = useState(() => {
    try {
      return localStorage.getItem(HIDE_MEANING_KEY) === "true";
    } catch {
      return false;
    }
  });

  const [settings, setSettings] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}");
      return { ...DEFAULT_SETTINGS, ...saved };
    } catch {
      return DEFAULT_SETTINGS;
    }
  });

  // unfinished or completed mode
  const [practiceMode, setPracticeMode] = useState(() => {
    try {
      return localStorage.getItem(MODE_KEY) === "done" ? "done" : "unfinished";
    } catch {
      return "unfinished";
    }
  });

  const [menuOpen, setMenuOpen] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [, forceRender] = useState(0);

  const refresh = useCallback(() => {
    forceRender((value) => value + 1);
  }, []);

  const poolRef = useRef(new Map());
  const bagRef = useRef([]);
  const seqRef = useRef([]);
  const cursorRef = useRef(0);
  const genRef = useRef(0);
  const touchRef = useRef(null);

  // Draw next word according to progress priority.
  const drawNext = useCallback((excludeId) => {
    const pool = poolRef.current;

    if (pool.size === 0) return null;

    // Remove tickets for words no longer in the practice pool.
    bagRef.current = bagRef.current.filter((id) => pool.has(id));

    if (bagRef.current.length === 0) {
      bagRef.current = createWeightedBag(pool, settings.priorityMode);
    }

    if (!bagRef.current.length) return null;

    // Prefer not to repeat the current word immediately.
    let index = 0;

    if (pool.size > 1 && excludeId != null) {
      const alternate = bagRef.current.findIndex((id) => id !== excludeId);

      if (alternate !== -1) {
        index = alternate;
      }
    }

    const [id] = bagRef.current.splice(index, 1);

    return pool.has(id) ? id : drawNext(excludeId);
  }, [settings.priorityMode]);

  const next = useCallback(() => {
    const sequence = seqRef.current;

    // Move forward in existing history first.
    if (cursorRef.current < sequence.length - 1) {
      cursorRef.current += 1;
    } else {
      const currentId = sequence[cursorRef.current] ?? null;
      const id = drawNext(currentId);

      if (!id) return;

      sequence.push(id);
      cursorRef.current = sequence.length - 1;

      if (sequence.length > MAX_HISTORY) {
        sequence.shift();
        cursorRef.current -= 1;
      }
    }

    window.speechSynthesis?.cancel();
    refresh();
  }, [drawNext, refresh]);

  const previous = useCallback(() => {
    if (cursorRef.current === 0) return;

    cursorRef.current -= 1;

    window.speechSynthesis?.cancel();
    refresh();
  }, [refresh]);

  // Remove word from active practice pool.
  const removeWord = useCallback(
    (id) => {
      const pool = poolRef.current;
      const sequence = seqRef.current;

      if (!pool.has(id) && !sequence.includes(id)) return;

      pool.delete(id);
      bagRef.current = bagRef.current.filter((ticket) => ticket !== id);

      const oldCursor = cursorRef.current;

      const keptBefore = sequence
        .slice(0, oldCursor)
        .filter((item) => item !== id).length;

      const nextSequence = sequence.filter((item) => item !== id);

      seqRef.current = nextSequence;
      cursorRef.current = keptBefore;

      if (cursorRef.current >= nextSequence.length) {
        const lastId = nextSequence[nextSequence.length - 1] ?? null;
        const nextId = drawNext(lastId);

        if (nextId) {
          nextSequence.push(nextId);
          cursorRef.current = nextSequence.length - 1;
        } else {
          cursorRef.current = Math.max(0, nextSequence.length - 1);
        }
      }

      refresh();
    },
    [drawNext, refresh],
  );

  
// Update local word and rebuild the priority bag.
const updateLocal = useCallback(
  (id, patch) => {
    const word = poolRef.current.get(id);

    if (!word) return;

    const updated = { ...word, ...patch };

    const shouldRemove =
      (practiceMode === "unfinished" && updated.status === "done") ||
      (practiceMode === "done" && updated.status !== "done");

    if (shouldRemove) {
      // Update first, then remove from pool and history properly.
      poolRef.current.set(id, updated);
      removeWord(id);
      return;
    }

    poolRef.current.set(id, updated);

    bagRef.current = createWeightedBag(
      poolRef.current,
      settings.priorityMode,
    );
  },
  [practiceMode, settings.priorityMode, removeWord],
);

  // Load practice pool
  const loadPool = useCallback(async () => {
    const generation = ++genRef.current;

    poolRef.current = new Map();
    bagRef.current = [];
    seqRef.current = [];
    cursorRef.current = 0;

    setLoading(true);
    setError("");
    refresh();

    try {
      const map = new Map();

      // Completed mode loads only Done.
      // Unfinished mode loads Not started and In progress.
      const sources =
        practiceMode === "done"
          ? ["done"]
          : ["in_progress", "not_started"];

      for (const status of sources) {
        let page = 1;

        while (map.size < MAX_WORDS) {
          const data = await getWords({
            status,
            language,
            level: levelFilter || undefined,
            page,
            limit: 100,
          });

          if (generation !== genRef.current) return;

          const vocabularies = data.vocabularies || [];

          vocabularies.forEach((word) => {
            const matchesLevel =
              !levelFilter ||
              String(word.level || "").toUpperCase() === levelFilter;

            if (matchesLevel && map.size < MAX_WORDS) {
              map.set(word._id, word);
            }
          });

          const totalPages = Number(data.pagination?.totalPages ?? 1);

          if (page >= totalPages || vocabularies.length === 0) {
            break;
          }

          page++;
        }

        if (map.size >= MAX_WORDS) break;
      }

      if (generation !== genRef.current) return;

      poolRef.current = map;
      bagRef.current = createWeightedBag(map, settings.priorityMode);

      const first = drawNext(null);

      if (first) {
        seqRef.current.push(first);
      }
    } catch (err) {
      if (generation === genRef.current) {
        setError(err.message || "Unable to load vocabulary.");
      }
    } finally {
      if (generation === genRef.current) {
        setLoading(false);
        refresh();
      }
    }
  }, [language, levelFilter, practiceMode, settings.priorityMode, drawNext, refresh]);

  useEffect(() => {
    window.speechSynthesis?.cancel();

    loadPool();

    return () => {
      genRef.current += 1;
      window.speechSynthesis?.cancel();
    };
  }, [loadPool]);

  // Settings persistence
  const changeSetting = (key, value) => {
    const updated = { ...settings, [key]: value };

    setSettings(updated);

    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(updated));
    } catch {}
  };

  const changeHideMeaningMode = (value) => {
    setHideMeaningMode(value);

    try {
      localStorage.setItem(HIDE_MEANING_KEY, String(value));
    } catch {}
  };

  const changeLanguage = (value) => {
    if (value === language) return;

    setLanguage(value);

    try {
      localStorage.setItem(LANG_KEY, value);
    } catch {}
  };

  const changeLevelFilter = (value) => {
    if (value === levelFilter) return;

    setLevelFilter(value);

    try {
      localStorage.setItem(LEVEL_KEY, value);
    } catch {}
  };

  const changePracticeMode = (value) => {
    if (value === practiceMode) return;

    setPracticeMode(value);

    try {
      localStorage.setItem(MODE_KEY, value);
    } catch {}

    setMenuOpen(false);
  };

  // Keyboard navigation
  useEffect(() => {
    const onKey = (event) => {
      if (event.target.closest?.("input, textarea, select, button")) return;

      if (event.key === "ArrowRight") next();
      if (event.key === "ArrowLeft") previous();
    };

    window.addEventListener("keydown", onKey);

    return () => window.removeEventListener("keydown", onKey);
  }, [next, previous]);

  // Swipe
  const onTouchStart = (event) => {
    if (event.target.closest?.("input, textarea, select, button")) {
      touchRef.current = null;
      return;
    }

    touchRef.current = {
      x: event.touches[0].clientX,
      y: event.touches[0].clientY,
    };
  };

  const onTouchEnd = (event) => {
    const start = touchRef.current;
    touchRef.current = null;

    if (!start) return;

    const dx = event.changedTouches[0].clientX - start.x;
    const dy = event.changedTouches[0].clientY - start.y;

    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      if (dx < 0) next();
      else previous();
    }
  };

  const word = poolRef.current.get(seqRef.current[cursorRef.current]);
  const poolSize = poolRef.current.size;

  const showSkeleton = loading && poolSize === 0;
  const empty = !loading && poolSize === 0;

  return (
    <div className="fixed inset-x-0 top-0 bottom-16 flex flex-col bg-slate-50">
      {/* Header */}
      <div className="relative shrink-0 border-b border-slate-200 bg-white px-4 pb-2 pt-2">
        <div className="mx-auto max-w-md">
          {/* Language tabs */}
          <div
            role="tablist"
            aria-label="Practice language"
            className="grid grid-cols-3 rounded-2xl border border-slate-200 bg-slate-100 p-1 pr-12"
          >
            {LANGUAGES.map((item) => {
              const active = language === item.value;

              return (
                <button
                  key={item.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => changeLanguage(item.value)}
                  className={`rounded-xl py-2 text-sm font-semibold transition-colors ${
                    active
                      ? item.value === "german"
                        ? "bg-rose-500 text-white"
                        : item.value === "english"
                          ? "bg-indigo-600 text-white"
                          : "border border-slate-200 bg-white text-slate-800"
                      : "text-slate-500"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          {/* CEFR level filter */}
          <div className="mt-2 flex items-center gap-2">
            <label
              htmlFor="practice-level-filter"
              className="shrink-0 text-xs font-semibold text-slate-500"
            >
              Level
            </label>
            <select
              id="practice-level-filter"
              value={levelFilter}
              onChange={(event) => changeLevelFilter(event.target.value)}
              className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 outline-none"
              aria-label="Filter vocabulary by CEFR level"
            >
              {LEVELS.map((item) => (
                <option key={item.value || "all"} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Three-dot button */}
        <button
          type="button"
          onClick={() => setMenuOpen((value) => !value)}
          aria-label="Practice settings"
          aria-expanded={menuOpen}
          className="absolute right-4 top-2 flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 active:scale-95"
        >
          <MoreVertical size={20} />
        </button>

        {/* Dropdown settings */}
        {menuOpen && (
          <>
            <button
              type="button"
              aria-label="Close settings"
              onClick={() => setMenuOpen(false)}
              className="fixed inset-0 z-40 cursor-default"
            />

            <div className="absolute right-4 top-14 z-50 w-[min(340px,calc(100vw-32px))] overflow-hidden rounded-2xl border border-slate-200 bg-white">
              <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
                <div className="flex items-center gap-2">
                  <Settings2 size={17} className="text-slate-500" />
                  <p className="text-sm font-bold text-slate-800">
                    Practice settings
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setMenuOpen(false)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
                >
                  <X size={17} />
                </button>
              </div>

              <div className="max-h-[65vh] overflow-y-auto px-4">
                {/* Practice mode */}
                <div className="border-b border-slate-100 py-3">
                  <p className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
                    <ListChecks size={15} />
                    Practice mode
                  </p>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => changePracticeMode("unfinished")}
                      className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                        practiceMode === "unfinished"
                          ? "border-indigo-600 bg-indigo-600 text-white"
                          : "border-slate-200 bg-slate-50 text-slate-600"
                      }`}
                    >
                      Unfinished
                    </button>

                    <button
                      type="button"
                      onClick={() => changePracticeMode("done")}
                      className={`flex items-center justify-center gap-1 rounded-xl border px-3 py-2 text-xs font-semibold ${
                        practiceMode === "done"
                          ? "border-emerald-600 bg-emerald-600 text-white"
                          : "border-slate-200 bg-slate-50 text-slate-600"
                      }`}
                    >
                      <Trophy size={14} />
                      Completed
                    </button>
                  </div>

                  <p className="mt-2 text-xs text-slate-400">
                    {practiceMode === "done"
                      ? "Practice words that you have already completed."
                      : "Practice words that are not completed yet."}
                  </p>
                </div>

                {/* Priority mode */}
                <SettingItem
                  icon={BarChart3}
                  label="Progress priority"
                  description="High progress words appear more often and first"
                  checked={settings.priorityMode}
                  onChange={(value) => changeSetting("priorityMode", value)}
                />

                <div className="border-b border-slate-100">
                  <SettingItem
                    icon={ImageIcon}
                    label="Word image"
                    description="Show vocabulary image"
                    checked={settings.showImage}
                    onChange={(value) => changeSetting("showImage", value)}
                  />

                  <SettingItem
                    icon={Languages}
                    label="Pronunciation"
                    description="Show pronunciation guides"
                    checked={settings.showPronunciation}
                    onChange={(value) =>
                      changeSetting("showPronunciation", value)
                    }
                  />

                  <SettingItem
                    icon={Brain}
                    label="Meaning"
                    description="Show meaning section"
                    checked={settings.showMeaning}
                    onChange={(value) => changeSetting("showMeaning", value)}
                  />

                  <SettingItem
                    icon={BarChart3}
                    label="Progress control"
                    description="Show learning progress slider"
                    checked={settings.showProgress}
                    onChange={(value) => changeSetting("showProgress", value)}
                  />

                  <SettingItem
                    icon={ListChecks}
                    label="Status controls"
                    description="Show Not started / In progress / Done"
                    checked={settings.showStatus}
                    onChange={(value) => changeSetting("showStatus", value)}
                  />

                  <SettingItem
                    icon={Brain}
                    label="Answer test"
                    description="Practice by typing the meaning"
                    checked={settings.showAnswerTest}
                    onChange={(value) => changeSetting("showAnswerTest", value)}
                  />
                </div>

                {/* Hide meaning toggle */}
                <div className="flex items-center justify-between gap-3 py-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600">
                      <EyeOff size={17} />
                    </div>

                    <div>
                      <p className="text-sm font-medium text-slate-800">
                        Hide meaning by default
                      </p>
                      <p className="text-xs text-slate-400">
                        Recall the meaning before revealing it
                      </p>
                    </div>
                  </div>

                  <Toggle
                    checked={hideMeaningMode}
                    onChange={changeHideMeaningMode}
                    label="Hide meaning by default"
                  />
                </div>

                {/* Reset settings */}
                <button
                  type="button"
                  onClick={() => {
                    setSettings(DEFAULT_SETTINGS);
                    setHideMeaningMode(false);

                    try {
                      localStorage.setItem(
                        SETTINGS_KEY,
                        JSON.stringify(DEFAULT_SETTINGS),
                      );
                      localStorage.setItem(HIDE_MEANING_KEY, "false");
                    } catch {}

                    setMenuOpen(false);
                  }}
                  className="mb-3 flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100"
                >
                  <RotateCcw size={15} />
                  Reset settings
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Error */}
      {error && (
        <div className="mx-4 mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-600">
          {error}
          <button
            type="button"
            onClick={loadPool}
            className="ml-2 font-semibold underline"
          >
            Retry
          </button>
        </div>
      )}

      {/* Word area */}
      <div
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
        className="flex-1 overflow-y-auto pt-3"
      >
        {showSkeleton && !error && <WordCardSkeleton />}

        {empty && !error && (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
            <div
              className={`rounded-2xl border p-4 text-3xl ${
                practiceMode === "done"
                  ? "border-indigo-200 bg-indigo-50"
                  : "border-emerald-200 bg-emerald-50"
              }`}
            >
              {practiceMode === "done" ? "📚" : "🎉"}
            </div>

            <p className="text-lg font-semibold text-slate-800">
              {practiceMode === "done"
                ? "No completed words"
                : "All done!"}
            </p>

            <p className="max-w-xs text-sm text-slate-500">
              {practiceMode === "done"
                ? "You don't have any completed words to practice yet."
                : "There are no unfinished words left to practice."}
            </p>

            {practiceMode === "done" ? (
              <button
                type="button"
                onClick={() => changePracticeMode("unfinished")}
                className="rounded-xl border border-indigo-600 bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white"
              >
                Practice unfinished words
              </button>
            ) : (
              <Link
                to="/add"
                className="rounded-xl border border-indigo-600 bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white"
              >
                Add new word
              </Link>
            )}
          </div>
        )}

        {word && (
          <WordCard
            key={word._id}
            word={word}
            hideMeaningMode={hideMeaningMode}
            settings={settings}
            onDone={removeWord}
            onUpdate={updateLocal}
          />
        )}
      </div>

      {/* Previous / Next */}
      <div className="shrink-0 border-t border-slate-200 bg-white px-4 py-1">
        <div className="mx-auto flex max-w-md gap-3">
          <button
            type="button"
            onClick={previous}
            disabled={cursorRef.current === 0 || !word}
            className="flex flex-1 items-center justify-center gap-1 rounded-br-full border border-slate-200 bg-slate-100 py-2.5 text-sm font-semibold text-slate-700 disabled:opacity-40"
          >
            <ChevronLeft size={18} />
            Previous
          </button>

          <div className="flex flex-col items-center justify-center">
            <Toggle
              checked={hideMeaningMode}
              onChange={changeHideMeaningMode}
              label="Hide meanings by default"
            />

            <div className="text-xs text-slate-500">
              {showSkeleton ? (
                <Bone className="h-4 w-24" />
              ) : (
                <p>
                  <b className="text-slate-700">{poolSize}</b>
                  <span className="ml-1">
                    {practiceMode === "done" ? "completed" : "words"}
                  </span>
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={next}
            disabled={!word}
            className="flex flex-1 items-center justify-center gap-1 rounded-bl-full rounded-sm border border-indigo-600 bg-indigo-600 py-2.5 text-sm font-semibold text-white disabled:opacity-40"
          >
            Next
            <ChevronRight size={18} />
          </button>
        </div>
      </div>
    </div>
  );
}