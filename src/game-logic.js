import {
  CHAPTERS,
  KNOWLEDGE_POINTS,
  QUESTIONS,
  getKnowledgeQuestionsByNode,
  getQuestionById,
} from './questions.js';

export const STORAGE_KEY = 'biscuitMathProgressV1';
export const POINTS = Object.freeze({
  knowledge: 10,
  boss: 20,
  review: 2,
  effort: 1,
  bossBonus: 30,
  dailyBonus: 15,
});

export function createProgress() {
  return {
    version: 1,
    answers: {},
    mistakes: [],
    boss: {},
    daily: {
      date: null,
      questionId: null,
      correct: false,
    },
    points: 0,
    totalAnswered: 0,
    totalCorrect: 0,
  };
}

export function getDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function answerQuestion(
  progress,
  question,
  selectedIndex,
  { mode = 'practice', dateKey = getDateKey() } = {},
) {
  const correct = selectedIndex === question.answer;
  const previous = progress.answers[question.id] ?? {
    attempts: 0,
    correct: false,
  };
  const firstCorrect = correct && !previous.correct;

  let pointsEarned = POINTS.effort;
  if (correct) {
    if (!firstCorrect) {
      pointsEarned = POINTS.review;
    } else if (question.kind === 'boss') {
      pointsEarned = POINTS.boss;
    } else {
      pointsEarned = POINTS.knowledge;
    }
  }

  const mistakes = correct
    ? progress.mistakes.filter((id) => id !== question.id)
    : [question.id, ...progress.mistakes.filter((id) => id !== question.id)];

  return {
    progress: {
      ...progress,
      answers: {
        ...progress.answers,
        [question.id]: {
          attempts: previous.attempts + 1,
          correct: previous.correct || correct,
          lastCorrect: correct,
          lastAt: Date.now(),
        },
      },
      mistakes,
      points: progress.points + pointsEarned,
      totalAnswered: progress.totalAnswered + 1,
      totalCorrect: progress.totalCorrect + (correct ? 1 : 0),
      daily:
        mode === 'daily'
          ? { date: dateKey, questionId: question.id, correct }
          : progress.daily,
    },
    correct,
    firstCorrect,
    pointsEarned,
  };
}

export function isKnowledgePointDone(progress, chapterId, pointId) {
  const questions = getKnowledgeQuestionsByNode(chapterId, pointId);
  return (
    questions.length > 0 &&
    questions.every((question) => progress.answers[question.id]?.correct)
  );
}

export function isBossUnlocked(progress, chapterId) {
  const points = KNOWLEDGE_POINTS[chapterId] ?? [];
  return (
    points.length > 0 &&
    points.every((point) => isKnowledgePointDone(progress, chapterId, point.id))
  );
}

export function getChapterStats(progress, chapterId) {
  const points = KNOWLEDGE_POINTS[chapterId] ?? [];
  const total = points.length;
  const done = points.filter((point) =>
    isKnowledgePointDone(progress, chapterId, point.id),
  ).length;
  const boss = progress.boss[chapterId] ?? {
    attempts: 0,
    best: 0,
    cleared: false,
  };

  let stars = 0;
  const allPointsDone = total > 0 && done === total;
  if (done >= Math.ceil(total / 2)) stars = 1;
  if (allPointsDone) stars = 2;
  if (allPointsDone && boss.cleared) stars = 3;

  return {
    done,
    total,
    percent: total === 0 ? 0 : Math.round((done / total) * 100),
    bossUnlocked: allPointsDone,
    bossCleared: allPointsDone && boss.cleared,
    bossBest: boss.best,
    bossAttempts: boss.attempts,
    stars,
  };
}

export function recordBossResult(progress, chapterId, correctCount, total) {
  const previous = progress.boss[chapterId] ?? {
    attempts: 0,
    best: 0,
    cleared: false,
  };
  const cleared = total > 0 && correctCount === total;
  const firstClear = cleared && !previous.cleared;
  const pointsEarned = firstClear ? POINTS.bossBonus : 0;

  return {
    progress: {
      ...progress,
      boss: {
        ...progress.boss,
        [chapterId]: {
          attempts: previous.attempts + 1,
          best: Math.max(previous.best, correctCount),
          cleared: previous.cleared || cleared,
        },
      },
      points: progress.points + pointsEarned,
    },
    cleared,
    firstClear,
    pointsEarned,
  };
}

export function getTotalStars(progress) {
  return CHAPTERS.reduce(
    (sum, chapter) => sum + getChapterStats(progress, chapter.id).stars,
    0,
  );
}

export function getMistakeQuestions(progress) {
  return progress.mistakes
    .map((id) => getQuestionById(id))
    .filter(Boolean);
}

export function getAccuracy(progress) {
  if (progress.totalAnswered === 0) return 0;
  return Math.round((progress.totalCorrect / progress.totalAnswered) * 100);
}

function hashString(value) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function pickDailyQuestion(questions, dateKey) {
  const pool = questions.filter((question) => question.kind === 'knowledge');
  if (pool.length === 0) throw new Error('Daily question pool is empty');
  return pool[hashString(`daily:${dateKey}`) % pool.length];
}

export function prepareQuestion(question, attempt = 0) {
  const indices = question.options.map((_, index) => index);
  const random = mulberry32(hashString(`${question.id}:${attempt}`));

  for (let index = indices.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [indices[index], indices[swapIndex]] = [
      indices[swapIndex],
      indices[index],
    ];
  }

  if (indices.every((value, index) => value === index)) {
    indices.push(indices.shift());
  }

  return {
    ...question,
    options: indices.map((index) => question.options[index]),
    answer: indices.indexOf(question.answer),
  };
}

export function getAllKnowledgeQuestions() {
  return QUESTIONS.filter((question) => question.kind === 'knowledge');
}
