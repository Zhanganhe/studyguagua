import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CHAPTERS,
  KNOWLEDGE_POINTS,
  QUESTIONS,
} from '../src/questions.js';
import {
  POINTS,
  answerQuestion,
  createProgress,
  getChapterStats,
  getDateKey,
  getMistakeQuestions,
  getTotalStars,
  isBossUnlocked,
  isKnowledgePointDone,
  pickDailyQuestion,
  prepareQuestion,
  recordBossResult,
} from '../src/game-logic.js';

const chapter = CHAPTERS[0];
const points = KNOWLEDGE_POINTS[chapter.id];
const knowledgeQuestions = QUESTIONS.filter(
  (question) => question.chapterId === chapter.id && question.kind === 'knowledge',
);
const bossQuestions = QUESTIONS.filter(
  (question) => question.chapterId === chapter.id && question.kind === 'boss',
);

function solveAllKnowledge(progress) {
  return knowledgeQuestions.reduce(
    (next, question) =>
      answerQuestion(next, question, question.answer).progress,
    progress,
  );
}

test('createProgress starts with a clean study record', () => {
  const progress = createProgress();

  assert.equal(progress.points, 0);
  assert.equal(progress.totalAnswered, 0);
  assert.equal(progress.totalCorrect, 0);
  assert.deepEqual(progress.answers, {});
  assert.deepEqual(progress.mistakes, []);
  assert.deepEqual(progress.boss, {});
});

test('correct answer earns points and records the knowledge point', () => {
  const question = knowledgeQuestions[0];
  const result = answerQuestion(createProgress(), question, question.answer);

  assert.equal(result.correct, true);
  assert.equal(result.pointsEarned, POINTS.knowledge);
  assert.equal(result.progress.totalCorrect, 1);
  assert.equal(result.progress.answers[question.id].correct, true);
  assert.deepEqual(result.progress.mistakes, []);
});

test('wrong answer adds a mistake and still gives encouragement points', () => {
  const question = knowledgeQuestions[0];
  const wrongIndex = (question.answer + 1) % question.options.length;
  const result = answerQuestion(createProgress(), question, wrongIndex);

  assert.equal(result.correct, false);
  assert.equal(result.pointsEarned, POINTS.effort);
  assert.ok(result.progress.mistakes.includes(question.id));
  assert.equal(result.progress.answers[question.id].correct, false);
  assert.equal(result.progress.totalCorrect, 0);
});

test('answering a mistake correctly removes it from the mistake notebook', () => {
  const question = knowledgeQuestions[0];
  const wrongIndex = (question.answer + 1) % question.options.length;
  const failed = answerQuestion(createProgress(), question, wrongIndex).progress;
  const fixed = answerQuestion(failed, question, question.answer).progress;

  assert.ok(!fixed.mistakes.includes(question.id));
  assert.equal(fixed.answers[question.id].correct, true);
});

test('只答对每个知识点的第一道题，不算完成该知识点', () => {
  let progress = createProgress();

  for (const point of points) {
    const first = knowledgeQuestions.find(
      (question) => question.nodeId === point.id,
    );
    progress = answerQuestion(progress, first, first.answer).progress;
  }

  assert.equal(isKnowledgePointDone(progress, chapter.id, points[0].id), false);
  assert.equal(isBossUnlocked(progress, chapter.id), false);
  assert.equal(getChapterStats(progress, chapter.id).done, 0);
});

test('boss stays locked until every question of all knowledge points is correct', () => {
  let progress = createProgress();
  assert.equal(isBossUnlocked(progress, chapter.id), false);

  progress = answerQuestion(
    progress,
    knowledgeQuestions[0],
    knowledgeQuestions[0].answer,
  ).progress;
  assert.equal(isBossUnlocked(progress, chapter.id), false);

  progress = solveAllKnowledge(progress);
  assert.equal(isBossUnlocked(progress, chapter.id), true);
});

test('chapter stars grow with knowledge completion and boss clearing', () => {
  let progress = createProgress();
  assert.equal(getChapterStats(progress, chapter.id).stars, 0);

  progress = solveAllKnowledge(progress);
  assert.equal(getChapterStats(progress, chapter.id).stars, 2);

  progress = recordBossResult(progress, chapter.id, 2, 2).progress;
  assert.equal(getChapterStats(progress, chapter.id).stars, 3);
  assert.equal(getChapterStats(progress, chapter.id).bossCleared, true);
});

test('旧版 Boss 记录要在全部知识题完成后才计入', () => {
  const recorded = recordBossResult(createProgress(), chapter.id, 2, 2).progress;
  const before = getChapterStats(recorded, chapter.id);

  assert.equal(before.bossCleared, false);
  assert.equal(before.stars, 0);

  const after = getChapterStats(solveAllKnowledge(recorded), chapter.id);
  assert.equal(after.bossCleared, true);
  assert.equal(after.stars, 3);
});

test('boss only clears when both boss questions are correct', () => {
  const progress = solveAllKnowledge(createProgress());
  const failed = recordBossResult(progress, chapter.id, 1, 2);
  const cleared = recordBossResult(failed.progress, chapter.id, 2, 2);

  assert.equal(failed.cleared, false);
  assert.equal(failed.progress.boss[chapter.id].cleared, false);
  assert.equal(cleared.cleared, true);
  assert.equal(cleared.progress.boss[chapter.id].cleared, true);
  assert.equal(cleared.progress.boss[chapter.id].best, 2);
});

test('total stars sum the chapter stars', () => {
  let progress = createProgress();
  progress = solveAllKnowledge(progress);
  progress = recordBossResult(progress, chapter.id, 2, 2).progress;

  assert.equal(getTotalStars(progress), 3);
});

test('daily question is deterministic for the same date', () => {
  const first = pickDailyQuestion(QUESTIONS, '2026-12-07');
  const second = pickDailyQuestion(QUESTIONS, '2026-12-07');
  const nextDay = pickDailyQuestion(QUESTIONS, '2026-12-08');

  assert.equal(first.id, second.id);
  assert.notEqual(first.id, nextDay.id);
  assert.equal(first.kind, 'knowledge');
});

test('daily mode records the date and result', () => {
  const question = pickDailyQuestion(QUESTIONS, '2026-12-07');
  const result = answerQuestion(createProgress(), question, question.answer, {
    mode: 'daily',
    dateKey: '2026-12-07',
  });

  assert.deepEqual(result.progress.daily, {
    date: '2026-12-07',
    questionId: question.id,
    correct: true,
  });
});

test('prepareQuestion shuffles options without changing the correct text', () => {
  const question = knowledgeQuestions[0];
  const prepared = prepareQuestion(question, 0);

  assert.notDeepEqual(prepared.options, question.options);
  assert.equal(
    prepared.options[prepared.answer],
    question.options[question.answer],
  );
  assert.equal(new Set(prepared.options).size, 4);
});

test('mistake questions return in most-recent-first order', () => {
  const first = knowledgeQuestions[0];
  const second = knowledgeQuestions[1];
  let progress = createProgress();
  progress = answerQuestion(
    progress,
    first,
    (first.answer + 1) % 4,
  ).progress;
  progress = answerQuestion(
    progress,
    second,
    (second.answer + 1) % 4,
  ).progress;

  assert.deepEqual(
    getMistakeQuestions(progress).map((question) => question.id),
    [second.id, first.id],
  );
});

test('date key uses the local calendar day', () => {
  assert.equal(getDateKey(new Date(2026, 11, 7, 23, 59)), '2026-12-07');
});

test('boss questions are not required for knowledge completion', () => {
  const progress = solveAllKnowledge(createProgress());
  const stats = getChapterStats(progress, chapter.id);

  assert.equal(stats.done, points.length);
  assert.equal(stats.total, points.length);
  assert.equal(stats.percent, 100);
  assert.equal(stats.bossUnlocked, true);
});
