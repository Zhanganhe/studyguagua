import {
  CHAPTERS,
  KNOWLEDGE_POINTS,
  QUESTIONS,
  getBossQuestions,
  getChapterById,
  getKnowledgeQuestionsByNode,
} from './questions.js';
import { EXTENSIONS } from './extensions.js';
import {
  POINTS,
  STORAGE_KEY,
  answerQuestion,
  createProgress,
  getAccuracy,
  getChapterStats,
  getDateKey,
  getMistakeQuestions,
  getTotalStars,
  isKnowledgePointDone,
  pickDailyQuestion,
  prepareQuestion,
  recordBossResult,
} from './game-logic.js';

const app = document.getElementById('app');
const toastEl = document.getElementById('toast');

const THINKING_LINES = [
  '慢慢想，饼干等你。',
  '先看题干，再排除。',
  '不着急，一步一步来。',
  '这题的关键藏在条件里。',
];

const CORRECT_LINES = [
  '答对啦！真棒，饼干给你鼓掌。',
  '漂亮，这条思路记住了。',
  '就是这样，稳稳的。',
  '这一分拿得很踏实。',
];

const WRONG_LINES = [
  '没关系，记住这个思路就好。',
  '错一次也是在学习。',
  '饼干陪你再走一遍。',
  '先把解析看明白，就赚到了。',
];

const CONFETTI_COLORS = ['#e88d7d', '#f2c66d', '#6fb3a8', '#8d9fd0', '#b18fc4'];
const AUTO_ADVANCE_MS = 3000;

let progress = loadProgress();
let screen = 'home';
let activeChapterId = null;
let session = null;
let toastTimer = 0;
let autoAdvanceTimer = 0;

function loadProgress() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createProgress();
    return normalizeProgress(JSON.parse(raw));
  } catch {
    return createProgress();
  }
}

function normalizeProgress(raw) {
  const base = createProgress();
  if (!raw || typeof raw !== 'object') return base;

  return {
    ...base,
    ...raw,
    answers:
      raw.answers && typeof raw.answers === 'object' ? raw.answers : {},
    mistakes: Array.isArray(raw.mistakes)
      ? [...new Set(raw.mistakes.filter((id) => typeof id === 'string'))]
      : [],
    boss: raw.boss && typeof raw.boss === 'object' ? raw.boss : {},
    daily:
      raw.daily && typeof raw.daily === 'object'
        ? { ...base.daily, ...raw.daily }
        : base.daily,
    points: Number.isFinite(raw.points) ? raw.points : 0,
    totalAnswered: Number.isFinite(raw.totalAnswered) ? raw.totalAnswered : 0,
    totalCorrect: Number.isFinite(raw.totalCorrect) ? raw.totalCorrect : 0,
  };
}

function saveProgress() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Storage can be unavailable in private browsing modes.
  }
}

function escapeHtml(value) {
  const escapes = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  };

  return String(value).replace(/[&<>"']/g, (character) => escapes[character]);
}

function starMarkup(count, total = 3) {
  const stars = Array.from({ length: total }, (_, index) => {
    const className = index < count ? 'star is-on' : 'star';
    return `<span class="${className}" aria-hidden="true">★</span>`;
  }).join('');

  return `<span class="stars" role="img" aria-label="${count} 颗星">${stars}</span>`;
}

function resultStarsMarkup(count, total = 3) {
  const stars = Array.from({ length: total }, (_, index) => {
    const className = index < count ? 'is-on' : '';
    return `<span class="${className}" aria-hidden="true">★</span>`;
  }).join('');

  return `<div class="result-stars" role="img" aria-label="${count} 颗星">${stars}</div>`;
}

function pointTitle(chapterId, nodeId) {
  const point = (KNOWLEDGE_POINTS[chapterId] ?? []).find(
    (item) => item.id === nodeId,
  );
  return point?.title ?? '知识点';
}

function questionLabel(question) {
  const chapter = getChapterById(question.chapterId);
  const chapterTitle = chapter?.title ?? '数学';
  if (question.kind === 'boss') return `${chapterTitle} · 章节 Boss`;
  return `${chapterTitle} · ${pointTitle(question.chapterId, question.nodeId)}`;
}

function lineFor(lines, index) {
  return lines[index % lines.length];
}

function showToast(text) {
  clearTimeout(toastTimer);
  toastEl.textContent = text;
  toastEl.classList.add('is-visible');
  toastTimer = window.setTimeout(() => {
    toastEl.classList.remove('is-visible');
  }, 2400);
}

function clearAutoAdvance() {
  if (!autoAdvanceTimer) return;
  window.clearTimeout(autoAdvanceTimer);
  autoAdvanceTimer = 0;
}

function scrollToTop() {
  app.scrollTop = 0;
  window.scrollTo(0, 0);
}

function scheduleAutoAdvance() {
  clearAutoAdvance();
  autoAdvanceTimer = window.setTimeout(() => {
    autoAdvanceTimer = 0;
    if (!session || session.finished || !session.answered || !session.correct) return;
    nextQuestion();
  }, AUTO_ADVANCE_MS);
}

function topbar({ action, eyebrow, title, subtitle }) {
  return `
    <header class="topbar">
      <button class="icon-button" type="button" data-action="${action}" aria-label="返回">
        ←
      </button>
      <div class="topbar-copy">
        <p class="eyebrow">${escapeHtml(eyebrow)}</p>
        <h1>${escapeHtml(title)}</h1>
        ${subtitle ? `<small>${escapeHtml(subtitle)}</small>` : ''}
      </div>
    </header>
  `;
}

function navigate(nextScreen) {
  clearAutoAdvance();
  screen = nextScreen;
  if (screen !== 'quiz') session = null;
  scrollToTop();
  render();
}

function openChapter(chapterId) {
  if (!getChapterById(chapterId)) return;
  activeChapterId = chapterId;
  navigate('chapter');
}

function openQuiz(config) {
  clearAutoAdvance();
  session = {
    ...config,
    index: 0,
    correctCount: 0,
    answered: false,
    selected: null,
    correct: null,
    pointsEarned: 0,
    finished: false,
    bossCleared: false,
  };
  screen = 'quiz';
  scrollToTop();
  render();
}

function attemptFor(questionId) {
  return progress.answers[questionId]?.attempts ?? 0;
}

function prepareQuizQuestion(question) {
  return prepareQuestion(question, attemptFor(question.id));
}

function startNodeQuiz(chapterId, nodeId) {
  const point = (KNOWLEDGE_POINTS[chapterId] ?? []).find(
    (item) => item.id === nodeId,
  );
  const questions = getKnowledgeQuestionsByNode(chapterId, nodeId);

  if (!point || questions.length === 0) {
    showToast('这个知识点暂时还没准备好。');
    return;
  }

  activeChapterId = chapterId;
  openQuiz({
    mode: 'node',
    chapterId,
    nodeId,
    title: point.title,
    questions: questions.map(prepareQuizQuestion),
    total: questions.length,
    returnTo: 'chapter',
  });
}

function startBossQuiz(chapterId) {
  const chapter = getChapterById(chapterId);
  const questions = getBossQuestions(chapterId).map(prepareQuizQuestion);
  const stats = getChapterStats(progress, chapterId);

  if (!chapter || questions.length === 0) {
    showToast('Boss 暂时不在家。');
    return;
  }
  if (!stats.bossUnlocked) {
    showToast('先把 6 个知识点都答对，Boss 才会出现。');
    return;
  }

  activeChapterId = chapterId;
  openQuiz({
    mode: 'boss',
    chapterId,
    title: '章节 Boss',
    questions,
    total: questions.length,
    returnTo: 'chapter',
  });
}

function startDaily() {
  const dateKey = getDateKey();

  if (progress.daily.date === dateKey) {
    showToast(
      progress.daily.correct
        ? '今天的每日一题已经答对啦。'
        : '今天的每日一题已经完成，去错题本看看吧。',
    );
    return;
  }

  const question = pickDailyQuestion(QUESTIONS, dateKey);
  openQuiz({
    mode: 'daily',
    dateKey,
    title: '每日一题',
    questions: [prepareQuizQuestion(question)],
    total: 1,
    returnTo: 'home',
  });
}

function startMistakeReview(questionId = null) {
  const pool = questionId
    ? getMistakeQuestions(progress).filter((question) => question.id === questionId)
    : getMistakeQuestions(progress);

  if (pool.length === 0) {
    showToast('错题本已经空啦。');
    return;
  }

  openQuiz({
    mode: 'review',
    title: '错题复习',
    questions: pool.map(prepareQuizQuestion),
    total: pool.length,
    returnTo: 'mistakes',
  });
}

function chooseAnswer(index) {
  if (!session || session.answered || session.finished) return;

  clearAutoAdvance();

  const question = session.questions[session.index];
  const result = answerQuestion(progress, question, index, {
    mode: session.mode === 'daily' ? 'daily' : 'practice',
    dateKey: session.dateKey ?? getDateKey(),
  });

  progress = result.progress;
  let pointsEarned = result.pointsEarned;

  if (session.mode === 'daily' && result.correct) {
    pointsEarned += POINTS.dailyBonus;
    progress = {
      ...progress,
      points: progress.points + POINTS.dailyBonus,
    };
  }

  saveProgress();

  session.answered = true;
  session.selected = index;
  session.correct = result.correct;
  session.pointsEarned = pointsEarned;

  if (result.correct) session.correctCount += 1;

  render();

  if (result.correct) scheduleAutoAdvance();
}

function nextQuestion() {
  clearAutoAdvance();
  if (!session || !session.answered || session.finished) return;

  if (session.index < session.questions.length - 1) {
    session.index += 1;
    session.answered = false;
    session.selected = null;
    session.correct = null;
    session.pointsEarned = 0;
    scrollToTop();
    render();
    return;
  }

  finishQuiz();
}

function finishQuiz() {
  clearAutoAdvance();
  if (!session) return;

  if (session.mode === 'boss') {
    const result = recordBossResult(
      progress,
      session.chapterId,
      session.correctCount,
      session.total,
    );
    progress = result.progress;
    session.pointsEarned += result.pointsEarned;
    session.bossCleared = result.cleared;
    saveProgress();
  }

  session.finished = true;
  scrollToTop();
  render();
}

function render() {
  if (screen === 'chapter' && !getChapterById(activeChapterId)) {
    screen = 'map';
  }
  if (screen === 'quiz' && !session) {
    screen = 'map';
  }

  switch (screen) {
    case 'home':
      renderHome();
      break;
    case 'map':
      renderMap();
      break;
    case 'chapter':
      renderChapter();
      break;
    case 'quiz':
      renderQuiz();
      break;
    case 'mistakes':
      renderMistakes();
      break;
    default:
      renderHome();
      break;
  }

  bindActions();
}

function renderHome() {
  const totalStars = getTotalStars(progress);
  const clearedChapters = CHAPTERS.filter(
    (chapter) => getChapterStats(progress, chapter.id).bossCleared,
  ).length;
  const accuracy = getAccuracy(progress);
  const dailyDone = progress.daily.date === getDateKey();
  const dailyCorrect = progress.daily.correct;
  const mistakeCount = progress.mistakes.length;

  const heroLine =
    totalStars === 0
      ? '今天也一起慢慢来。'
      : clearedChapters >= CHAPTERS.length
        ? '11 章全部通关，饼干为你骄傲。'
        : `已经点亮 ${totalStars} 颗星，继续往前走吧。`;

  app.innerHTML = `
    <section class="screen home-screen">
      <div class="home-hero">
        <div class="hero-bubble">${escapeHtml(heroLine)}</div>
        <img class="hero-biscuit" src="assets/biscuit-front.png" alt="饼干猫" />
        <h1 class="hero-title">饼干数学闯关</h1>
        <div class="hero-tags">
          <span class="mini-tag">11 章</span>
          <span class="mini-tag">66 个知识点</span>
          <span class="mini-tag">396 道知识题</span>
          <span class="mini-tag">22 道 Boss 题</span>
        </div>
        <p class="home-dedication">from 呱呱</p>
      </div>

      <div class="stats-grid">
        <div class="stat-card">
          <strong>${totalStars}</strong>
          <span>星星 / 33</span>
        </div>
        <div class="stat-card">
          <strong>${progress.points}</strong>
          <span>小鱼干</span>
        </div>
        <div class="stat-card">
          <strong>${accuracy}%</strong>
          <span>正确率</span>
        </div>
      </div>

      <div class="action-stack">
        <button class="primary-button" type="button" data-action="map">
          继续闯关
        </button>
        <div class="quick-grid">
          <button class="quick-card" type="button" data-action="daily">
            <strong>每日一题</strong>
            <small>${dailyDone ? (dailyCorrect ? '今天已经答对' : '今天已经作答') : '用一道题热热身'}</small>
          </button>
          <button class="quick-card" type="button" data-action="mistakes">
            <strong>错题本</strong>
            <small>${mistakeCount ? `${mistakeCount} 道题等你再看一眼` : '目前空空的'}</small>
          </button>
        </div>
      </div>

      <p class="home-note">
        已通关 ${clearedChapters} / ${CHAPTERS.length} 章 · 每个知识点 6 道题 + 每章 2 道 Boss 题
      </p>
    </section>
  `;
}

function chapterCard(chapter, index) {
  const stats = getChapterStats(progress, chapter.id);
  const bossLabel = stats.bossCleared
    ? 'Boss 已通过'
    : stats.bossUnlocked
      ? 'Boss 已开启'
      : 'Boss 未开启';

  return `
    <button
      class="chapter-card"
      type="button"
      style="--tone:${chapter.tone}"
      data-action="open-chapter"
      data-chapter="${chapter.id}"
    >
      <span class="chapter-badge" aria-hidden="true">${chapter.short}</span>
      <span class="chapter-main">
        <span class="chapter-top">
          <span class="chapter-index">第 ${index + 1} 章</span>
          ${starMarkup(stats.stars)}
        </span>
        <span class="chapter-title">${escapeHtml(chapter.title)}</span>
        <span class="chapter-desc">${escapeHtml(chapter.intro)}</span>
        <span class="progress-track">
          <span style="width:${stats.percent}%"></span>
        </span>
        <span class="chapter-meta">
          <span>${stats.done}/${stats.total} 知识点</span>
          <span>${bossLabel}</span>
        </span>
      </span>
    </button>
  `;
}

function renderMap() {
  const totalStars = getTotalStars(progress);
  const clearedChapters = CHAPTERS.filter(
    (chapter) => getChapterStats(progress, chapter.id).bossCleared,
  ).length;

  app.innerHTML = `
    <section class="screen">
      ${topbar({
        action: 'home',
        eyebrow: 'Chapter Map',
        title: '章节地图',
        subtitle: '从任意一章开始，先把知识点一颗颗点亮。',
      })}

      <div class="map-summary">
        <div>
          <strong>${totalStars} / 33 颗星</strong>
          <span>已通关 ${clearedChapters} / ${CHAPTERS.length} 章</span>
        </div>
        ${starMarkup(Math.min(3, Math.ceil(totalStars / 11)), 3)}
      </div>

      <div class="chapter-list">
        ${CHAPTERS.map((chapter, index) => chapterCard(chapter, index)).join('')}
      </div>

      <button class="ghost-button" type="button" data-action="mistakes" style="margin-top:14px">
        打开错题本
      </button>
      <p class="footer-note">
        每个知识点有 6 道题，全部答对后点亮；6 个知识点完成后挑战 Boss。Boss 两题都答对，就能点亮这一章的 3 颗星。
      </p>
    </section>
  `;
}

function renderChapter() {
  const chapter = getChapterById(activeChapterId);
  const chapterIndex = CHAPTERS.findIndex((item) => item.id === chapter.id);
  const stats = getChapterStats(progress, chapter.id);
  const points = KNOWLEDGE_POINTS[chapter.id] ?? [];

  const bossCopy = stats.bossCleared
    ? '两题都答对过，这一章已经点亮。'
    : stats.bossUnlocked
      ? '两题都答对即可通过。答错会看到解析。'
      : '先答对 6 个知识点，Boss 才会出现。';

  const bossAction = stats.bossCleared
    ? '再挑战'
    : stats.bossUnlocked
      ? '去挑战'
      : '未开启';

  app.innerHTML = `
    <section class="screen">
      ${topbar({
        action: 'map',
        eyebrow: `第 ${chapterIndex + 1} 章`,
        title: chapter.title,
        subtitle: chapter.intro,
      })}

      <div class="chapter-hero" style="--tone:${chapter.tone}">
        <div class="chapter-hero-top">
          <div class="chapter-badge" aria-hidden="true">${chapter.short}</div>
          <div>
            <h2>${escapeHtml(chapter.title)}</h2>
            <p>${escapeHtml(chapter.intro)}</p>
          </div>
        </div>
        <div class="chapter-hero-stats">
          <span class="pill">${starMarkup(stats.stars)}</span>
          <span class="pill ${stats.done === stats.total ? 'is-good' : ''}">
            ${stats.done}/${stats.total} 知识点
          </span>
          <span class="pill ${stats.bossCleared ? 'is-good' : 'is-warm'}">
            ${stats.bossCleared ? 'Boss 已通过' : stats.bossUnlocked ? 'Boss 已开启' : 'Boss 未开启'}
          </span>
        </div>
      </div>

      <div class="node-list">
        ${points
          .map((point, index) => {
            const done = isKnowledgePointDone(progress, chapter.id, point.id);
            const questionCount = getKnowledgeQuestionsByNode(
              chapter.id,
              point.id,
            ).length;
            return `
              <button
                class="node-card ${done ? 'is-done' : ''}"
                type="button"
                data-action="start-node"
                data-chapter="${chapter.id}"
                data-node="${point.id}"
              >
                <span class="node-index">${index + 1}</span>
                <span class="node-copy">
                  <strong>${escapeHtml(point.title)}</strong>
                  <small>${done ? '已经拿下，点这里复习' : `${questionCount} 道题，全部答对点亮`}</small>
                </span>
                <span class="node-state">${done ? '复习' : '去学'}</span>
              </button>
            `;
          })
          .join('')}
      </div>

      <button
        class="boss-card ${stats.bossCleared ? 'is-cleared' : ''}"
        type="button"
        data-action="start-boss"
        data-chapter="${chapter.id}"
        ${stats.bossUnlocked ? '' : 'disabled'}
      >
        <span class="boss-mark">BOSS</span>
        <span class="boss-copy">
          <strong>章节 Boss</strong>
          <small>${bossCopy}</small>
        </span>
        <span class="boss-action">${bossAction}</span>
      </button>

      <p class="footer-note">
        答错会自动进入错题本；复习答对后，它会自己离开。
      </p>
    </section>
  `;
}

function renderQuiz() {
  if (session.finished) {
    renderQuizResult();
    return;
  }

  const question = session.questions[session.index];
  const chapter = getChapterById(question.chapterId);
  const label = questionLabel(question);
  const extension = EXTENSIONS[question.id] ?? EXTENSIONS[question.nodeId] ?? '';
  const isLastQuestion = session.index === session.questions.length - 1;
  const backAction =
    session.mode === 'review'
      ? 'mistakes'
      : session.mode === 'daily'
        ? 'home'
        : 'chapter';

  const modeLabel =
    session.mode === 'boss'
      ? '章节 Boss'
      : session.mode === 'daily'
        ? '每日一题'
        : session.mode === 'review'
          ? '错题复习'
          : '知识点';

  const speech = session.answered
    ? session.correct
      ? lineFor(CORRECT_LINES, session.index)
      : lineFor(WRONG_LINES, session.index)
    : lineFor(THINKING_LINES, session.index);

  const biscuitClass = session.answered
    ? session.correct
      ? 'is-happy'
      : 'is-encouraging'
    : '';

  const options = question.options
    .map((option, index) => {
      const letter = String.fromCharCode(65 + index);
      let stateClass = '';

      if (session.answered) {
        if (index === question.answer) stateClass = 'is-correct';
        else if (index === session.selected) stateClass = 'is-wrong';
        else stateClass = 'is-muted';
      }

      return `
        <button
          class="option-button ${stateClass}"
          type="button"
          data-action="choose"
          data-index="${index}"
          ${session.answered ? 'disabled' : ''}
        >
          <span class="option-letter">${letter}</span>
          <span>${escapeHtml(option)}</span>
        </button>
      `;
    })
    .join('');

  const feedback = session.answered
    ? `
      <div class="feedback ${session.correct ? 'is-correct' : 'is-wrong'}" role="status">
        <div class="feedback-title">
          <span>${session.correct ? '答对啦，饼干夸夸你' : '没关系，这样想'}</span>
          <span>+${session.pointsEarned} ${session.correct ? '小鱼干' : '鼓励'}</span>
        </div>
        ${
          session.correct
            ? ''
            : `<p><strong>正确答案：</strong>${escapeHtml(question.options[question.answer])}</p>`
        }
        <p>${escapeHtml(question.explanation)}</p>
        ${
          extension
            ? `
              <div class="knowledge-extra">
                <span class="knowledge-extra-label">知识面拓展</span>
                <p>${escapeHtml(extension)}</p>
              </div>
            `
            : ''
        }
      </div>
    `
    : '';

  const progressBars = session.questions
    .map((_, index) => {
      const done = index < session.index || (index === session.index && session.answered);
      const current = index === session.index && !session.answered;
      return `<span class="${done ? 'is-done' : ''} ${current ? 'is-current' : ''}"></span>`;
    })
    .join('');

  app.innerHTML = `
    <section class="screen quiz-screen">
      ${topbar({
        action: backAction,
        eyebrow: modeLabel,
        title: session.title,
        subtitle: `${chapter?.title ?? '数学'} · 第 ${session.index + 1}/${session.questions.length} 题`,
      })}
      <div class="quiz-progress" aria-hidden="true">${progressBars}</div>

      <div class="quiz-stage">
        <div class="quiz-biscuit-wrap">
          <img
            class="quiz-biscuit ${biscuitClass}"
            src="assets/biscuit-front.png"
            alt="饼干猫"
          />
        </div>
        <div class="speech-bubble ${session.answered && session.correct ? 'is-praise' : ''}">
          ${session.answered && session.correct ? '<span class="praise-label">饼干夸夸</span>' : ''}
          ${escapeHtml(speech)}
        </div>
        ${
          session.answered && session.correct
            ? `
              <div class="praise-pop" aria-hidden="true">
                <span style="left:18%; top:18%; animation-delay:0s">♥</span>
                <span style="left:78%; top:12%; animation-delay:.12s">✦</span>
                <span style="left:86%; top:38%; animation-delay:.24s">♥</span>
              </div>
            `
            : ''
        }
        ${
          session.answered
            ? `<span class="float-point ${session.correct ? '' : 'is-effort'}" style="left:50%; top:43%">
                +${session.pointsEarned}
              </span>`
            : ''
        }
      </div>

      <article class="question-card">
        <span class="question-tag">${escapeHtml(label)}</span>
        <h2 class="question-prompt">${escapeHtml(question.prompt)}</h2>
        <div class="options">${options}</div>
        ${feedback}
        ${
          session.answered
            ? session.correct
              ? `
                <div class="auto-advance" role="status">
                  <div class="auto-advance-copy">
                    <span>${isLastQuestion ? '正在收好这一题，马上看结果' : '饼干夸夸中，马上下一题'}</span>
                    <span class="auto-advance-dot" aria-hidden="true"></span>
                  </div>
                  <div class="auto-advance-track" aria-hidden="true">
                    <span style="animation-duration:${AUTO_ADVANCE_MS}ms"></span>
                  </div>
                  <button class="auto-advance-skip" type="button" data-action="next">
                    立即${isLastQuestion ? '看结果' : '下一题'}
                  </button>
                </div>
              `
              : `<button class="primary-button next-button" type="button" data-action="next">
                  ${isLastQuestion ? '看看结果' : '下一题'}
                </button>`
            : ''
        }
      </article>
    </section>
  `;
}

function renderQuizResult() {
  const chapter = session.chapterId
    ? getChapterById(session.chapterId)
    : null;
  const chapterIndex = chapter
    ? CHAPTERS.findIndex((item) => item.id === chapter.id) + 1
    : 0;
  const allCorrect = session.correctCount === session.total;

  let title = '这一轮完成';
  let description = '';
  let stars = null;
  let buttons = '';

  if (session.mode === 'node') {
    title = allCorrect ? '这个知识点拿下了' : '再记一次，就会更熟';
    description = allCorrect
      ? `饼干把“${session.title}”收进小篮子。下一颗知识点在等你。`
      : '这次没答对也没关系，解析已经写在刚才的题里。';
    buttons = `
      <button class="primary-button" type="button" data-action="chapter">返回章节</button>
      <button class="secondary-button" type="button" data-action="retry-node">再练一次</button>
    `;
  } else if (session.mode === 'boss') {
    if (session.bossCleared) {
      title = 'Boss 通过！';
      description = `第 ${chapterIndex} 章「${chapter.title}」点亮 3 颗星。可以继续下一章，也可以回来复习。`;
      stars = 3;
      const nextChapter = CHAPTERS[CHAPTERS.findIndex((item) => item.id === chapter.id) + 1];
      buttons = nextChapter
        ? `
          <button class="primary-button" type="button" data-action="open-chapter" data-chapter="${nextChapter.id}">
            下一章
          </button>
          <button class="secondary-button" type="button" data-action="chapter">回章节</button>
        `
        : `
          <button class="primary-button" type="button" data-action="map">回到章节地图</button>
          <button class="secondary-button" type="button" data-action="chapter">回章节</button>
        `;
    } else {
      title = '差一点点';
      description = `Boss 需要两题都答对。你已经答对 ${session.correctCount}/${session.total}，再看一眼解析，饼干陪你重来。`;
      buttons = `
        <button class="primary-button" type="button" data-action="retry-boss">再挑战</button>
        <button class="secondary-button" type="button" data-action="chapter">返回章节</button>
      `;
    }
  } else if (session.mode === 'daily') {
    title = allCorrect ? '今日份数学完成' : '今天先记住这个思路';
    description = allCorrect
      ? `这道每日一题答对啦，饼干给你多记了一笔小鱼干。`
      : '每日一题已经记录，错题本里也能找到它。';
    buttons = `
      <button class="primary-button" type="button" data-action="home">回首页</button>
      ${
        allCorrect
          ? ''
          : '<button class="secondary-button" type="button" data-action="mistakes">去错题本</button>'
      }
    `;
  } else {
    title = '错题复习完成';
    description = `这轮复习了 ${session.total} 道题，答对 ${session.correctCount} 道。答对的题已经从错题本移走。`;
    buttons = `
      <button class="primary-button" type="button" data-action="mistakes">返回错题本</button>
      <button class="secondary-button" type="button" data-action="home">回首页</button>
    `;
  }

  const backAction = session.returnTo ?? 'home';

  app.innerHTML = `
    <section class="screen">
      ${topbar({
        action: backAction,
        eyebrow: '本轮结果',
        title: session.title,
        subtitle: chapter ? chapter.title : '饼干数学闯关',
      })}

      <div class="result-card">
        ${stars === 3 ? confettiMarkup() : ''}
        <img class="result-biscuit" src="assets/biscuit-front.png" alt="饼干猫" />
        <h2>${escapeHtml(title)}</h2>
        <p>${escapeHtml(description)}</p>
        ${stars ? resultStarsMarkup(stars) : ''}
        <div class="result-stats">
          <span class="result-stat">
            <strong>${session.correctCount}/${session.total}</strong>
            答对
          </span>
          <span class="result-stat">
            <strong>+${session.pointsEarned}</strong>
            小鱼干
          </span>
        </div>
        <div class="action-stack">${buttons}</div>
      </div>
    </section>
  `;
}

function confettiMarkup() {
  return `
    <div class="confetti" aria-hidden="true">
      ${Array.from({ length: 20 }, (_, index) => {
        const color = CONFETTI_COLORS[index % CONFETTI_COLORS.length];
        const left = (index * 37 + 9) % 100;
        const delay = (index % 7) * 0.07;
        return `<span style="left:${left}%; background:${color}; animation-delay:${delay}s"></span>`;
      }).join('')}
    </div>
  `;
}

function renderMistakes() {
  const mistakes = getMistakeQuestions(progress);

  const cards = mistakes
    .map((question) => {
      const chapter = getChapterById(question.chapterId);
      const point =
        question.kind === 'boss'
          ? '章节 Boss'
          : pointTitle(question.chapterId, question.nodeId);

      return `
        <article class="mistake-card">
          <div class="mistake-top">
            <span>${escapeHtml(chapter?.title ?? '数学')}</span>
            <span>${escapeHtml(point)}</span>
          </div>
          <h3>${escapeHtml(question.prompt)}</h3>
          <p class="answer-line">
            正确答案：${escapeHtml(question.options[question.answer])}
          </p>
          <details>
            <summary>看解析和拓展</summary>
            <p>${escapeHtml(question.explanation)}</p>
            <p class="knowledge-extra-inline">
              <strong>知识面拓展：</strong>${escapeHtml(EXTENSIONS[question.id] ?? EXTENSIONS[question.nodeId] ?? '')}
            </p>
          </details>
          <div class="mistake-actions">
            <button
              class="secondary-button"
              type="button"
              data-action="review-one"
              data-question="${question.id}"
            >
              重练这道
            </button>
          </div>
        </article>
      `;
    })
    .join('');

  app.innerHTML = `
    <section class="screen">
      ${topbar({
        action: 'home',
        eyebrow: '复习小篮子',
        title: '错题本',
        subtitle: mistakes.length
          ? `${mistakes.length} 道题等你再看一眼。`
          : '没有错题，也可以去章节里逛逛。',
      })}

      ${
        mistakes.length
          ? `
            <button class="primary-button" type="button" data-action="review-all">
              全部重练
            </button>
            <div class="mistake-list" style="margin-top:12px">${cards}</div>
          `
          : `
            <div class="empty-state">
              <img src="assets/biscuit-front.png" alt="饼干猫" />
              <h2>错题本空空的</h2>
              <p>答错的题会自动来到这里。复习答对后，它会自己离开。</p>
              <button class="secondary-button" type="button" data-action="map" style="margin-top:14px">
                去章节地图
              </button>
            </div>
          `
      }

      <p class="footer-note">
        错题不是包袱，是已经找到的薄弱点。
      </p>
    </section>
  `;
}

function bindActions() {
  app.querySelectorAll('[data-action]').forEach((element) => {
    element.addEventListener('click', () => {
      handleAction(element.dataset.action, element.dataset);
    });
  });
}

function handleAction(action, data) {
  switch (action) {
    case 'home':
      navigate('home');
      break;
    case 'map':
      navigate('map');
      break;
    case 'chapter':
      navigate('chapter');
      break;
    case 'mistakes':
      navigate('mistakes');
      break;
    case 'open-chapter':
      openChapter(data.chapter);
      break;
    case 'start-node':
      startNodeQuiz(data.chapter, data.node);
      break;
    case 'start-boss':
      startBossQuiz(data.chapter);
      break;
    case 'choose':
      chooseAnswer(Number(data.index));
      break;
    case 'next':
      nextQuestion();
      break;
    case 'retry-node':
      startNodeQuiz(session.chapterId, session.nodeId);
      break;
    case 'retry-boss':
      startBossQuiz(session.chapterId);
      break;
    case 'daily':
      startDaily();
      break;
    case 'review-all':
      startMistakeReview();
      break;
    case 'review-one':
      startMistakeReview(data.question);
      break;
    default:
      break;
  }
}

render();
