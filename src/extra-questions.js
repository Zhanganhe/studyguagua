import { c01Extra } from './extra/c01.js';
import { c02Extra } from './extra/c02.js';
import { c03Extra } from './extra/c03.js';
import { c04Extra } from './extra/c04.js';
import { c05Extra } from './extra/c05.js';
import { c06Extra } from './extra/c06.js';
import { c07Extra } from './extra/c07.js';
import { c08Extra } from './extra/c08.js';
import { c09Extra } from './extra/c09.js';
import { c10Extra } from './extra/c10.js';
import { c11Extra } from './extra/c11.js';

const EXTRA_BY_CHAPTER = {
  c01: c01Extra,
  c02: c02Extra,
  c03: c03Extra,
  c04: c04Extra,
  c05: c05Extra,
  c06: c06Extra,
  c07: c07Extra,
  c08: c08Extra,
  c09: c09Extra,
  c10: c10Extra,
  c11: c11Extra,
};

function buildExtraQuestions() {
  const questions = [];

  for (const [chapterId, nodes] of Object.entries(EXTRA_BY_CHAPTER)) {
    for (const [nodeId, items] of Object.entries(nodes)) {
      items.forEach(([prompt, options, explanation], index) => {
        questions.push({
          id: `${nodeId}-q${index + 2}`,
          chapterId,
          nodeId,
          kind: 'knowledge',
          prompt,
          options,
          answer: 0,
          explanation,
        });
      });
    }
  }

  return questions;
}

export const EXTRA_QUESTIONS = buildExtraQuestions();
