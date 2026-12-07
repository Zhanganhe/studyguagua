import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CHAPTERS,
  KNOWLEDGE_POINTS,
  QUESTIONS,
} from '../src/questions.js';

const EXPECTED_TITLES = [
  '集合与逻辑',
  '不等式',
  '函数',
  '指数函数与对数函数',
  '三角函数',
  '数列',
  '平面向量',
  '平面解析几何',
  '立体几何',
  '概率与统计初步',
  '排列组合与二项式定理',
];

test('题库覆盖河南对口招生公共数学的 11 章', () => {
  assert.deepEqual(
    CHAPTERS.map((chapter) => chapter.title),
    EXPECTED_TITLES,
  );
  assert.equal(new Set(CHAPTERS.map((chapter) => chapter.id)).size, 11);
});

test('每章有 6 个知识点，每个知识点对应 6 道知识题', () => {
  for (const chapter of CHAPTERS) {
    const points = KNOWLEDGE_POINTS[chapter.id];
    assert.equal(points.length, 6, `${chapter.title} 应有 6 个知识点`);

    for (const point of points) {
      const matches = QUESTIONS.filter(
        (question) =>
          question.chapterId === chapter.id &&
          question.nodeId === point.id &&
          question.kind === 'knowledge',
      );
      assert.equal(matches.length, 6, `${point.title} 应恰好有 6 道题`);
    }
  }
});

test('每章有 2 道 Boss 题', () => {
  for (const chapter of CHAPTERS) {
    const bossQuestions = QUESTIONS.filter(
      (question) =>
        question.chapterId === chapter.id && question.kind === 'boss',
    );
    assert.equal(bossQuestions.length, 2, `${chapter.title} 应有 2 道 Boss 题`);
  }
});

test('题目标识唯一，选项、答案和解析完整', () => {
  const ids = new Set();

  for (const question of QUESTIONS) {
    assert.ok(!ids.has(question.id), `重复题目 ID: ${question.id}`);
    ids.add(question.id);
    assert.equal(question.options.length, 4, `${question.id} 应有 4 个选项`);
    assert.equal(
      new Set(question.options).size,
      4,
      `${question.id} 的选项不能重复`,
    );
    assert.ok(
      Number.isInteger(question.answer) &&
        question.answer >= 0 &&
        question.answer < question.options.length,
      `${question.id} 的答案下标无效`,
    );
    assert.ok(question.prompt.trim().length > 0, `${question.id} 缺少题干`);
    assert.ok(
      question.explanation.trim().length > 0,
      `${question.id} 缺少解析`,
    );
    assert.ok(
      ['knowledge', 'boss'].includes(question.kind),
      `${question.id} 的题型无效`,
    );
  }
});

test('全题库共 418 题：396 道知识题 + 22 道 Boss 题', () => {
  assert.equal(QUESTIONS.length, 418);
  assert.equal(
    QUESTIONS.filter((question) => question.kind === 'knowledge').length,
    396,
  );
  assert.equal(
    QUESTIONS.filter((question) => question.kind === 'boss').length,
    22,
  );
});
