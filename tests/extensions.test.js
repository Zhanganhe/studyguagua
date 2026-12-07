import test from 'node:test';
import assert from 'node:assert/strict';

import { QUESTIONS } from '../src/questions.js';
import { EXTENSIONS } from '../src/extensions.js';

test('每道题都能找到知识小拓展', () => {
  for (const question of QUESTIONS) {
    const text = EXTENSIONS[question.id] ?? EXTENSIONS[question.nodeId];
    assert.ok(
      typeof text === 'string' && text.trim().length >= 12,
      `${question.id} 缺少知识小拓展`,
    );
  }
});

test('知识小拓展没有多余的题目 ID', () => {
  const ids = new Set(QUESTIONS.map((question) => question.id));
  for (const id of Object.keys(EXTENSIONS)) {
    assert.ok(ids.has(id), `${id} 不是题库中的题目`);
  }
});
