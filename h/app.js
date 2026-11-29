const STORAGE_KEY = 'hanzi-lesson-1-v2';
const DAY = 86400000;
const INTERVALS = [1, 2, 4, 7, 14];
const speakerIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 10v4h4l5 4V6l-5 4zM17 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12"/></svg>';
const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const escapeHTML = value => String(value).replace(/[&<>'"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[char]));

function loadState() {
  try {
    const old = JSON.parse(localStorage.getItem('hanzi-lesson-1-v1') || '{}');
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    const legacyBest = Number(saved.best || old.best) || 0;
    return {
      learned: new Set((saved.learned || old.learned || []).map(Number)),
      bests: saved.bests || (legacyBest ? { 1: legacyBest } : {}),
      reviews: saved.reviews || {},
      findStats: saved.findStats && typeof saved.findStats === 'object' && !Array.isArray(saved.findStats) ? saved.findStats : {},
      written: new Set(saved.written || []),
      lesson: lessons[Number(saved.lesson)] ? Number(saved.lesson) : 1
    };
  } catch {
    return { learned: new Set(), bests: {}, reviews: {}, findStats: {}, written: new Set(), lesson: 1 };
  }
}

const saved = loadState();
const state = {
  view: 'words', lesson: saved.lesson, filter: 'all', search: '',
  learned: saved.learned, bests: saved.bests, reviews: saved.reviews, findStats: saved.findStats, written: saved.written,
  cardIndex: 0, revealed: false, direction: 'meaning', quiz: null, find: null,
  findMode: 'guided', findScope: 'lesson', writer: null, writerVersion: 0, writeChar: '你', writeMode: 'show'
};
let activeWords = [];
let activeCharacters = [];

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      learned: [...state.learned], bests: state.bests, reviews: state.reviews,
      findStats: state.findStats, written: [...state.written], lesson: state.lesson
    }));
  } catch {}
}

let toastTimer;
function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
}

function speak(word, button) {
  if (!('speechSynthesis' in window)) return toast('Bu brauzerda ovozli talaffuz mavjud emas.');
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(word.hanzi);
  utterance.lang = 'zh-CN';
  utterance.rate = 0.78;
  const chineseVoice = window.speechSynthesis.getVoices().find(voice => voice.lang.toLowerCase().startsWith('zh'));
  if (chineseVoice) utterance.voice = chineseVoice;
  $$('.icon-button.speaking').forEach(el => el.classList.remove('speaking'));
  if (button) {
    button.classList.add('speaking');
    utterance.onend = utterance.onerror = () => button.classList.remove('speaking');
  }
  window.speechSynthesis.speak(utterance);
}

function isDue(word) {
  return !state.learned.has(word.id) || !state.reviews[word.id] || state.reviews[word.id].due <= Date.now();
}

function updateProgress() {
  const count = activeWords.filter(word => state.learned.has(word.id)).length;
  const percent = Math.round(count / activeWords.length * 100);
  $('#goal-label').textContent = `${state.lesson}-dars natijasi`;
  $('#goal-percent').textContent = `${percent}%`;
  $('#goal-bar').style.width = `${percent}%`;
  $('#goal-count').textContent = count;
  $('#goal-total').textContent = activeWords.length;
  $('#learned-stat').textContent = count;
  $('#due-count').textContent = activeWords.filter(isDue).length;
  $('#best-stat').textContent = state.bests[state.lesson] ? `${state.bests[state.lesson]}%` : '—';
}

function reviewLabel(wordId) {
  const review = state.reviews[wordId];
  if (!review || !state.learned.has(wordId)) return '';
  if (review.due <= Date.now()) return 'Hozir takrorlang';
  const days = Math.ceil((review.due - Date.now()) / DAY);
  return days < 1 ? 'Bugun yana qaytadi' : `${days} kundan keyin takror`;
}

function renderLesson() {
  const lesson = lessons[state.lesson];
  const heroWord = words.find(word => word.hanzi === lesson.hero) || activeWords[0];
  document.title = `Hanzi — ${state.lesson}-dars: ${lesson.title}`;
  $('#lesson-select').value = state.lesson;
  $('#topbar-lesson').textContent = `${state.lesson}-dars`;
  $('#lesson-label').textContent = `${state.lesson}-DARS · ${lesson.title.toLocaleUpperCase('uz')}`;
  $('#words-title').textContent = lesson.headline;
  $('#lesson-description').textContent = `${lesson.description} Darsda ${activeWords.length} ta New Words yozuvi bor.`;
  $('#hero-character').textContent = lesson.hero;
  $('#hero-character').classList.toggle('long', lesson.hero.length > 2);
  $('#hero-pinyin').textContent = `${heroWord.pinyin} · ${heroWord.meaning}`;
  $('#words-stat').textContent = activeWords.length;
  $('#find-kicker').textContent = `${state.lesson}-DARS · HANZINI TOPISH`;
  $('#quiz-kicker').textContent = `${state.lesson}-DARS · TEST`;
}

function renderWords() {
  const query = state.search.trim().toLocaleLowerCase();
  const filtered = activeWords.filter(word => {
    const matchesFilter = state.filter === 'all' || (state.filter === 'learned' && state.learned.has(word.id)) || (state.filter === 'learning' && !state.learned.has(word.id));
    return matchesFilter && (!query || `${word.hanzi} ${word.pinyin} ${word.meaning}`.toLocaleLowerCase().includes(query));
  });
  $('#word-grid').innerHTML = filtered.map(word => {
    const learned = state.learned.has(word.id);
    return `<article class="word-card${learned ? ' learned' : ''}">
      <div class="word-card-top"><span class="type-pill">${escapeHTML(word.type)}</span>${learned ? '<span class="learned-badge">✓ O‘rganilgan</span>' : `<span class="word-number">№ ${word.order}</span>`}</div>
      <div class="word-main"><div><h3 class="word-hanzi" lang="zh">${word.hanzi}</h3><p class="word-pinyin">${word.pinyin}</p></div><button class="icon-button" data-speak="${word.id}" aria-label="${word.hanzi} talaffuzini tinglash">${speakerIcon}</button></div>
      <p class="word-meaning">${escapeHTML(word.meaning)}</p><p class="review-date">${reviewLabel(word.id)}</p>
      <div class="word-note" id="note-${word.id}" hidden><strong>${escapeHTML(word.parts)}</strong><p>${escapeHTML(word.story)}</p><small>Yodlash hikoyasi, etimologiya emas.</small></div>
      <div class="word-footer"><button class="note-toggle" data-note="${word.id}">Yodlash usuli</button><button class="learn-toggle" data-learned="${word.id}">${learned ? 'Belgilashni olish' : 'O‘rgandim deb belgilash'}</button></div>
    </article>`;
  }).join('');
  $('#visible-count').textContent = `${filtered.length} / ${activeWords.length} ta so‘z`;
  $('#empty-state').hidden = filtered.length > 0;
  updateProgress();
}

function switchView(view) {
  state.view = view;
  $$('.view').forEach(el => {
    el.hidden = el.id !== `view-${view}`;
    el.classList.toggle('active', el.id === `view-${view}`);
  });
  $$('.nav-item').forEach(el => {
    const active = el.dataset.view === view;
    el.classList.toggle('active', active);
    if (active) el.setAttribute('aria-current', 'page');
    else el.removeAttribute('aria-current');
  });
  if (view === 'cards') renderCard();
  if (view === 'quiz' && !state.quiz) renderQuizStart();
  if (view === 'find' && !state.find) renderFindStart();
  if (view === 'write') mountWriter();
  window.scrollTo({ top: 0, behavior: 'smooth' });
  document.dispatchEvent(new CustomEvent('hanzi:viewchange', { detail: view }));
}

function setLesson(lesson, initial = false) {
  state.lesson = Number(lesson);
  activeWords = words.filter(word => word.lesson === state.lesson).sort((a, b) => a.order - b.order);
  activeCharacters = [...new Set(activeWords.flatMap(word => [...word.hanzi]))];
  state.cardIndex = 0;
  state.revealed = false;
  state.quiz = null;
  state.find = null;
  state.search = '';
  state.filter = 'all';
  state.writeChar = activeCharacters.includes(state.writeChar) ? state.writeChar : activeCharacters[0];
  $('#search').value = '';
  $$('.filter').forEach(button => button.classList.toggle('active', button.dataset.filter === 'all'));
  renderLesson();
  renderWords();
  refreshCharacterPicker();
  if (!initial) persist();
  if (state.view === 'cards') renderCard();
  if (state.view === 'quiz') renderQuizStart();
  if (state.view === 'find') renderFindStart();
  if (state.view === 'write') mountWriter();
}

function renderCard() {
  const word = activeWords[state.cardIndex];
  const meaningMode = state.direction === 'meaning';
  const review = state.reviews[word.id] || { step: 0 };
  $('#card-position').textContent = `${state.cardIndex + 1} / ${activeWords.length} · ${activeWords.filter(isDue).length} ta takror`;
  $('#card-bar').style.width = `${(state.cardIndex + 1) / activeWords.length * 100}%`;
  $('#card-type').textContent = word.type;
  $('#recall-prompt').textContent = meaningMode ? 'MA’NOSIDAN HANZINI ESLANG' : 'HANZINING MA’NOSINI ESLANG';
  $('#card-hanzi').textContent = word.hanzi;
  $('#card-pinyin').textContent = word.pinyin;
  $('#card-meaning').textContent = word.meaning;
  $('#card-hanzi').classList.toggle('concealed-text', meaningMode && !state.revealed);
  $('#card-pinyin').classList.toggle('concealed-text', meaningMode && !state.revealed);
  $('#card-answer').classList.toggle('concealed', !meaningMode && !state.revealed);
  $('#card-answer').setAttribute('aria-hidden', String(!meaningMode && !state.revealed));
  $('#answer-label').textContent = meaningMode ? 'SAVOL: O‘ZBEKCHA MA’NOSI' : 'O‘ZBEKCHA MA’NOSI';
  $('#reveal-card').innerHTML = state.revealed ? 'Javobni yashirish <kbd>Space</kbd>' : 'Javobni ko‘rsatish <kbd>Space</kbd>';
  $('#card-note').hidden = !state.revealed;
  $('#card-story').textContent = word.story;
  $('#card-parts').textContent = word.parts;
  $('#good-interval').textContent = `${INTERVALS[Math.min(review.step + 1, 4)]} kundan keyin`;
  $('#easy-interval').textContent = `${INTERVALS[Math.min(review.step + 2, 4)]} kundan keyin`;
  $$('[data-direction]').forEach(button => button.classList.toggle('active', button.dataset.direction === state.direction));
}

function moveCard(direction, dueOnly = false) {
  let pool = activeWords;
  if (dueOnly) {
    const due = activeWords.filter(word => isDue(word) && word.id !== activeWords[state.cardIndex].id);
    if (due.length) pool = due;
  }
  const current = pool.findIndex(word => word.id === activeWords[state.cardIndex].id);
  const next = pool[(current + direction + pool.length) % pool.length];
  state.cardIndex = activeWords.findIndex(word => word.id === next.id);
  state.revealed = false;
  renderCard();
}

function reviewWord(grade) {
  const word = activeWords[state.cardIndex];
  const old = state.reviews[word.id] || { step: 0, reviews: 0 };
  let step, due;
  if (grade === 'hard') {
    step = 0;
    due = Date.now() + 600000;
    state.learned.delete(word.id);
  } else {
    step = Math.min(old.step + (grade === 'easy' ? 2 : 1), 4);
    due = Date.now() + INTERVALS[step] * DAY;
    state.learned.add(word.id);
  }
  state.reviews[word.id] = { step, due, reviews: old.reviews + 1 };
  persist();
  updateProgress();
  moveCard(1, true);
}

function flagDifficult(word) {
  const old = state.reviews[word.id] || { reviews: 0 };
  state.learned.delete(word.id);
  state.reviews[word.id] = { step: 0, due: Date.now() + 600000, reviews: old.reviews + 1 };
  persist();
  updateProgress();
}

function markRecognized(word) {
  const old = state.reviews[word.id] || { reviews: 0 };
  state.learned.add(word.id);
  state.reviews[word.id] = { step: Math.max(old.step || 0, 0), due: Date.now() + DAY, reviews: old.reviews + 1 };
  persist();
  updateProgress();
}

function shuffled(items) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function renderQuizStart() {
  const count = Math.min(10, activeWords.length);
  $('#quiz-area').innerHTML = `<div class="quiz-start"><div class="quiz-start-icon" lang="zh">试</div><h2>${count} ta savolga tayyormisiz?</h2><p>Savollar ${state.lesson}-darsdagi ${activeWords.length} ta so‘zdan tasodifiy tanlanadi. Javob berganingizdan keyin to‘g‘ri variant ko‘rsatiladi.</p><div class="quiz-meta"><span>${count} savol</span><span>4 variant</span><span>Vaqt cheklanmagan</span></div><button class="primary-button" id="start-quiz">Testni boshlash <span aria-hidden="true">→</span></button></div>`;
}

function startQuiz() {
  state.quiz = { questions: shuffled(activeWords).slice(0, Math.min(10, activeWords.length)), index: 0, score: 0, answered: false, options: {} };
  renderQuiz();
}

function quizOptions(word) {
  if (!state.quiz.options[word.id]) state.quiz.options[word.id] = shuffled([word, ...shuffled(activeWords.filter(item => item.id !== word.id)).slice(0, 3)]);
  return state.quiz.options[word.id];
}

function renderQuiz() {
  const quiz = state.quiz;
  if (!quiz) return renderQuizStart();
  if (quiz.index >= quiz.questions.length) return renderQuizResult();
  const word = quiz.questions[quiz.index];
  const options = quizOptions(word);
  $('#quiz-area').innerHTML = `<div class="quiz-card"><div class="quiz-status"><span>Savol <strong>${quiz.index + 1} / ${quiz.questions.length}</strong></span><span>To‘g‘ri javob: <strong>${quiz.score}</strong></span></div><div class="progress-track"><span style="width:${quiz.index / quiz.questions.length * 100}%"></span></div><div class="quiz-prompt"><span>BU SO‘ZNING MA’NOSI QAYSI?</span><h2 lang="zh">${word.hanzi}</h2><p>${word.pinyin}</p></div><div class="quiz-options">${options.map((option, index) => `<button class="quiz-option" data-answer="${option.id}" ${quiz.answered ? 'disabled' : ''}><span class="option-letter">${String.fromCharCode(65 + index)}</span><span>${escapeHTML(option.meaning)}</span></button>`).join('')}</div><button class="primary-button quiz-next" id="next-question" hidden>${quiz.index === quiz.questions.length - 1 ? 'Natijani ko‘rish' : 'Keyingi savol'} <span aria-hidden="true">→</span></button></div>`;
}

function answerQuiz(answerId) {
  const quiz = state.quiz;
  if (!quiz || quiz.answered) return;
  quiz.answered = true;
  const word = quiz.questions[quiz.index];
  if (answerId === word.id) quiz.score++;
  else flagDifficult(word);
  $$('.quiz-option').forEach(button => {
    const id = Number(button.dataset.answer);
    button.disabled = true;
    if (id === word.id) button.classList.add('correct');
    if (id === answerId && answerId !== word.id) button.classList.add('wrong');
  });
  $('.quiz-status span:last-child strong').textContent = quiz.score;
  $('#next-question').hidden = false;
  $('#next-question').focus();
}

function renderQuizResult() {
  const quiz = state.quiz;
  const percent = Math.round(quiz.score / quiz.questions.length * 100);
  const isNewBest = percent > (state.bests[state.lesson] || 0);
  if (isNewBest) {
    state.bests[state.lesson] = percent;
    persist();
    updateProgress();
  }
  const message = percent >= 80 ? 'Ajoyib natija! So‘zlarni yaxshi eslab qolibsiz.' : percent >= 50 ? 'Yaxshi boshlanish. Kartochkalarni takrorlab, yana urinib ko‘ring.' : 'Mashq davom etsin. Avval kartochkalardagi ma’nolarni takrorlang.';
  $('#quiz-area').innerHTML = `<div class="quiz-result"><span class="section-kicker">TEST YAKUNLANDI</span><div class="result-score">${quiz.score}/${quiz.questions.length}</div><h2>${percent >= 80 ? 'Barakalla!' : 'Yaxshi urinish!'}</h2><p>${message}${isNewBest ? ' Bu sizning eng yaxshi natijangiz.' : ''}</p><div class="result-actions"><button class="secondary-button" data-go="cards">Kartochkalar</button><button class="primary-button" id="restart-quiz">Qayta ishlash <span aria-hidden="true">↻</span></button></div></div>`;
}

function findStat(wordId) {
  const stats = state.findStats[wordId];
  return stats && typeof stats === 'object' ? stats : { attempts: 0, correct: 0, wrong: 0, streak: 0, confusions: {} };
}

function difficultFindWords() {
  return activeWords.filter(word => {
    const stats = findStat(word.id);
    return Number(stats.wrong) > 0 && Number(stats.streak || 0) < 2;
  });
}

function weightedFindOrder(pool) {
  return pool.map(word => {
    const stats = findStat(word.id);
    const weight = Math.max(0.6, 1.6 + Number(stats.wrong || 0) * 2 + (isDue(word) ? 0.7 : 0) - Math.min(Number(stats.streak || 0), 4) * 0.35);
    return { word, rank: Math.random() ** (1 / weight) };
  }).sort((a, b) => b.rank - a.rank).map(entry => entry.word);
}

function findSimilarity(word, candidate) {
  const shared = [...new Set(candidate.hanzi)].filter(char => word.hanzi.includes(char)).length;
  const radicalList = '氵讠亻口木女心忄艹宀钅辶阝犭礻';
  const wordParts = new Set([...word.parts].filter(char => radicalList.includes(char)));
  const sharedParts = [...candidate.parts].filter(char => wordParts.has(char)).length;
  const stats = findStat(word.id);
  const other = findStat(candidate.id);
  const confusion = Number((stats.confusions || {})[candidate.id] || 0) + Number((other.confusions || {})[word.id] || 0);
  const lengthScore = word.hanzi.length === candidate.hanzi.length ? 1.2 : -Math.abs(word.hanzi.length - candidate.hanzi.length) * 0.4;
  return shared * 4 + sharedParts * 1.4 + confusion * 2 + lengthScore + (word.type === candidate.type ? 0.35 : 0);
}

function mixedFindCandidates() {
  const byHanzi = new Map();
  words.forEach(word => {
    if (word.lesson <= state.lesson) byHanzi.set(word.hanzi, word);
  });
  return [...byHanzi.values()];
}

function buildFindBoard(target, candidates = activeWords) {
  const count = matchMedia('(max-width: 700px)').matches ? 6 : 8;
  const unique = new Map();
  candidates.forEach(word => {
    if (word.id !== target.id && word.hanzi !== target.hanzi && !unique.has(word.hanzi)) unique.set(word.hanzi, word);
  });
  const ranked = [...unique.values()].map(word => ({ word, score: findSimilarity(target, word) })).sort((a, b) => b.score - a.score || a.word.order - b.word.order);
  const similar = shuffled(ranked.slice(0, Math.min(ranked.length, (count - 1) * 2)).map(entry => entry.word));
  const selected = similar.slice(0, Math.ceil((count - 1) * 0.65));
  const selectedIds = new Set(selected.map(word => word.id));
  const remainder = shuffled(ranked.map(entry => entry.word).filter(word => !selectedIds.has(word.id)));
  return shuffled([target, ...selected, ...remainder.slice(0, count - 1 - selected.length)]);
}

function findFeedback(word) {
  const game = state.find;
  if (!game.answered) return `<strong>Doskadagi hanzini tanlang</strong><span>${game.mode === 'guided' ? 'Pinyin va ma’noni o‘qing, so‘ng belgini bosing.' : 'Avval ma’nodan hanzini eslang. Pinyin javobdan keyin ochiladi.'}</span>`;
  const recovered = Number(game.mistakes[word.id] || 0) > 0;
  if (game.lastCorrect) return `<strong>To‘g‘ri — ${word.hanzi}</strong><span>${recovered ? `+${game.lastPoints} ball. Endi to‘g‘ri topdingiz; bu so‘z hali qiyinlar ro‘yxatida qoladi.` : `+${game.lastPoints} ball. Seriya davom etmoqda!`}</span>`;
  const repeatIn = game.queue.slice(1).findIndex(item => item.id === word.id);
  const schedule = repeatIn === 0 ? 'Bu so‘z keyingi savolda yana chiqadi.' : `Bu so‘z ${repeatIn} ta savoldan keyin yana chiqadi.`;
  return `<strong>To‘g‘ri javob: ${word.hanzi}</strong><span>${escapeHTML(word.story)}</span><small>${schedule} Hikoyani o‘qib, obrazni eslab qoling.</small>`;
}

function renderFindStart() {
  const difficult = difficultFindWords();
  if (!difficult.length && state.findScope === 'difficult') state.findScope = 'lesson';
  const mixedCount = mixedFindCandidates().length;
  const sessionCount = state.findScope === 'mixed' ? Math.min(20, mixedCount) : state.findScope === 'difficult' ? difficult.length : activeWords.length;
  $('#find-area').innerHTML = `<div class="find-start"><div class="find-start-demo" aria-hidden="true"><span>工作</span><span class="demo-missed">里</span><span>米饭</span><span>谁</span></div><span class="section-kicker">AQILLI DOSKA</span><h2>${sessionCount} ta hanzini toping</h2><p>Har safar kichik doska ochiladi. O‘xshash hanzilar diqqatingizni sinaydi, xato so‘z qisqa tanaffusdan keyin, takroriy xato esa tezroq qaytadi.</p><div class="find-start-options"><span class="find-option-label">SAVOL TURI</span><div class="find-mode-switch" role="group" aria-label="Savol turi"><button data-find-mode="guided" class="${state.findMode === 'guided' ? 'active' : ''}" aria-pressed="${state.findMode === 'guided'}"><strong>Pinyin + ma’no</strong><small>Yordam bilan topish</small></button><button data-find-mode="recall" class="${state.findMode === 'recall' ? 'active' : ''}" aria-pressed="${state.findMode === 'recall'}"><strong>Faqat ma’no</strong><small>Yoddan eslash</small></button></div><div class="find-scope-switch" role="group" aria-label="Mashq doirasi"><button data-find-scope="lesson" class="${state.findScope === 'lesson' ? 'active' : ''}" aria-pressed="${state.findScope === 'lesson'}">Butun dars · ${activeWords.length}</button><button data-find-scope="mixed" class="${state.findScope === 'mixed' ? 'active' : ''}" aria-pressed="${state.findScope === 'mixed'}">Aralash · 1–${state.lesson}</button>${difficult.length ? `<button data-find-scope="difficult" class="${state.findScope === 'difficult' ? 'active' : ''}" aria-pressed="${state.findScope === 'difficult'}">Qiyin so‘zlar · ${difficult.length}</button>` : ''}</div>${state.findScope === 'mixed' ? `<p class="find-scope-note">1–${state.lesson}-darslardan takrorlashga eng kerakli ${Math.min(20, mixedCount)} ta so‘z tanlanadi.</p>` : ''}</div><div class="quiz-meta"><span>6–8 ta belgi</span><span>Xatosiz +100 ball</span><span>Vaqt cheklanmagan</span></div><button class="primary-button" id="start-find">O‘yinni boshlash <span aria-hidden="true">→</span></button></div>`;
}

function startFind(mode = state.findMode, scope = state.findScope, practicePool = null) {
  const hasPracticePool = Array.isArray(practicePool) && practicePool.length > 0;
  let candidates = activeWords;
  let queue;
  if (scope === 'mixed') {
    candidates = mixedFindCandidates();
    queue = hasPracticePool ? weightedFindOrder(practicePool) : weightedFindOrder(candidates).slice(0, Math.min(20, candidates.length));
  } else {
    const pool = hasPracticePool ? practicePool : scope === 'difficult' ? difficultFindWords() : activeWords;
    queue = weightedFindOrder(pool);
  }
  if (!queue.length) {
    candidates = activeWords;
    scope = 'lesson';
    queue = weightedFindOrder(activeWords);
  }
  state.findMode = mode;
  state.findScope = scope;
  state.find = {
    queue, total: queue.length, candidates, scope, mode, solved: new Set(), score: 0, streak: 0, bestStreak: 0,
    attempts: 0, correctAttempts: 0, answered: false, wrongIds: [], mistakes: {}, lastCorrect: null, lastPoints: 0
  };
  renderFind();
  $('#find-area').scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

function findWordStyle(word, index) {
  const palette = ['#292b29', '#8052a0', '#c7547a', '#358c89', '#9a7526', '#3c70a5', '#66923e'];
  const baseSize = word.hanzi.length >= 4 ? 25 : word.hanzi.length === 3 ? 29 : 33;
  const sizes = [baseSize, baseSize + 1, baseSize - 1];
  const tilts = [-2, 1, -1, 2, 0, -1];
  const shifts = [-3, 2, 0, 3, -2];
  const seed = word.id + index;
  return `--word-color:${palette[seed % palette.length]};--font-size:${sizes[seed % sizes.length]}px;--tilt:${tilts[seed % tilts.length]}deg;--dx:${shifts[seed % shifts.length]}px;--dy:${shifts[(seed + 2) % shifts.length]}px`;
}

function renderFind() {
  const game = state.find;
  if (!game.queue.length) return renderFindResult();
  const word = game.queue[0];
  const accuracy = game.attempts ? Math.round(game.correctAttempts / game.attempts * 100) : 100;
  game.board = buildFindBoard(word, game.candidates);
  const board = game.board.map((item, index) => {
    const classes = ['find-word'];
    if (game.answered && item.id === word.id) classes.push(game.lastCorrect ? 'correct-target' : 'missed-target');
    if (game.answered && game.wrongIds.includes(item.id)) classes.push('wrong-choice');
    return `<button type="button" class="${classes.join(' ')}" style="${findWordStyle(item, index)}" data-find-id="${item.id}" lang="zh" aria-label="${item.hanzi}" ${game.answered ? 'disabled' : ''}>${item.hanzi}<span aria-hidden="true">✓</span></button>`;
  }).join('');
  const feedbackClass = game.answered ? (game.lastCorrect ? 'correct' : 'wrong') : 'neutral';
  const showPinyin = game.mode === 'guided' || game.answered;
  $('#find-area').innerHTML = `<div class="find-game">
    <div class="find-stats"><div><span>BALL</span><strong id="find-score">${game.score}</strong></div><div><span>SERIYA</span><strong id="find-streak">${game.streak}×</strong></div><div><span>ANIQLIK</span><strong id="find-accuracy">${accuracy}%</strong></div><div><span>TOPILDI</span><strong id="find-solved">${game.solved.size}/${game.total}</strong></div></div>
    <div class="progress-track find-progress" aria-label="Mashq jarayoni"><span id="find-progress-bar" style="width:${game.solved.size / game.total * 100}%"></span></div>
    <div class="find-prompt" id="find-prompt" tabindex="-1"><div><span>${game.mode === 'guided' ? 'PINYIN VA MA’NO BO‘YICHA TOPING' : 'MA’NOSIDAN HANZINI ESLANG'}</span><h2 id="find-pinyin">${showPinyin ? word.pinyin : 'Qaysi hanzi?'}</h2><p>${escapeHTML(word.meaning)}</p></div><button class="icon-button" id="find-speak" aria-label="${word.hanzi} talaffuzini tinglash">${speakerIcon}</button></div>
    <div class="find-board" aria-label="Hanzi doskasi">${board}</div>
    <div class="find-feedback ${feedbackClass}" id="find-feedback" role="status" aria-live="polite" aria-atomic="true">${findFeedback(word)}</div>
    <div class="find-controls"><button class="secondary-button" id="restart-find">Qayta boshlash</button><button class="dont-know-button" id="find-unknown" ${game.answered ? 'disabled' : ''}>Bilmadim</button><button class="primary-button" id="next-find" ${game.answered ? '' : 'hidden'}>${game.solved.size === game.total ? 'Natijani ko‘rish' : 'Keyingi savol'} <span aria-hidden="true">→</span></button></div>
  </div>`;
}

function updateFindAnswer(word) {
  const game = state.find;
  const accuracy = Math.round(game.correctAttempts / game.attempts * 100);
  $('#find-score').textContent = game.score;
  $('#find-streak').textContent = `${game.streak}×`;
  $('#find-accuracy').textContent = `${accuracy}%`;
  $('#find-solved').textContent = `${game.solved.size}/${game.total}`;
  $('#find-progress-bar').style.width = `${game.solved.size / game.total * 100}%`;
  $('#find-pinyin').textContent = word.pinyin;
  $$('[data-find-id]').forEach(button => {
    const id = Number(button.dataset.findId);
    button.disabled = true;
    button.classList.toggle('correct-target', game.lastCorrect && id === word.id);
    button.classList.toggle('missed-target', !game.lastCorrect && id === word.id);
    button.classList.toggle('wrong-choice', game.wrongIds.includes(id));
    button.classList.toggle('solved', game.lastCorrect && id === word.id);
  });
  const feedback = $('#find-feedback');
  feedback.className = `find-feedback ${game.lastCorrect ? 'correct' : 'wrong'}`;
  feedback.innerHTML = findFeedback(word);
  $('#find-unknown').disabled = true;
  const next = $('#next-find');
  next.hidden = false;
  next.innerHTML = `${game.solved.size === game.total ? 'Natijani ko‘rish' : 'Keyingi savol'} <span aria-hidden="true">→</span>`;
  next.focus({ preventScroll: true });
}

function answerFind(answerId) {
  const game = state.find;
  if (!game || game.answered || !game.queue.length) return;
  const word = game.queue[0];
  const correct = answerId === word.id;
  const recovered = Number(game.mistakes[word.id] || 0) > 0;
  const stats = findStat(word.id);
  stats.attempts = Number(stats.attempts || 0) + 1;
  stats.lastSeen = Date.now();
  stats.confusions = stats.confusions && typeof stats.confusions === 'object' ? stats.confusions : {};
  game.attempts++;
  game.answered = true;
  game.lastCorrect = correct;
  game.wrongIds = correct ? [] : [answerId].filter(Boolean);
  if (correct) {
    stats.correct = Number(stats.correct || 0) + 1;
    stats.streak = Number(stats.streak || 0) + 1;
    game.correctAttempts++;
    game.solved.add(word.id);
    game.lastPoints = recovered ? 40 : 100 + Math.min(game.streak, 5) * 10;
    game.score += game.lastPoints;
    game.streak = recovered ? 0 : game.streak + 1;
    game.bestStreak = Math.max(game.bestStreak, game.streak);
    if (recovered) {
      const review = state.reviews[word.id] || { reviews: 0 };
      state.learned.delete(word.id);
      state.reviews[word.id] = { step: 0, due: Date.now() + 600000, reviews: Number(review.reviews || 0) };
    } else {
      markRecognized(word);
    }
  } else {
    stats.wrong = Number(stats.wrong || 0) + 1;
    stats.streak = 0;
    game.streak = 0;
    const previousMistakes = Number(game.mistakes[word.id] || 0);
    game.mistakes[word.id] = previousMistakes + 1;
    const gap = previousMistakes ? 2 : 3 + Math.floor(Math.random() * 2);
    game.queue.splice(Math.min(gap, game.queue.length), 0, word);
    if (answerId) {
      stats.confusions[answerId] = Number(stats.confusions[answerId] || 0) + 1;
      const other = findStat(answerId);
      other.confusions = other.confusions && typeof other.confusions === 'object' ? other.confusions : {};
      other.confusions[word.id] = Number(other.confusions[word.id] || 0) + 1;
      state.findStats[answerId] = other;
    }
    flagDifficult(word);
  }
  state.findStats[word.id] = stats;
  persist();
  updateProgress();
  updateFindAnswer(word);
}

function nextFind() {
  const game = state.find;
  if (!game || !game.answered) return;
  game.queue.shift();
  game.answered = false;
  game.wrongIds = [];
  game.lastCorrect = null;
  game.lastPoints = 0;
  if (!game.queue.length) return renderFindResult();
  renderFind();
  $('#find-prompt').focus({ preventScroll: true });
}

function renderFindResult() {
  const game = state.find;
  const accuracy = game.attempts ? Math.round(game.correctAttempts / game.attempts * 100) : 0;
  const difficult = Object.entries(game.mistakes).sort((a, b) => b[1] - a[1]).map(([id, count]) => ({ word: words.find(item => item.id === Number(id)), count })).filter(entry => entry.word);
  $('#find-area').innerHTML = `<div class="find-result"><span class="section-kicker">MASHQ YAKUNLANDI</span><div class="result-score">${accuracy}%</div><h2>${difficult.length ? 'Qiyin so‘zlarni mustahkamlaymiz!' : 'Barcha so‘zlar topildi!'}</h2><p>${game.score} ball · eng uzun seriya ${game.bestStreak}× · ${game.attempts} ta urinish</p>${difficult.length ? `<div class="difficult-list"><h3>Keyingi mashq uchun qiyin so‘zlar</h3>${difficult.map(({ word, count }) => `<div><span lang="zh">${word.hanzi}</span><p><strong>${word.pinyin}</strong>${escapeHTML(word.meaning)}</p><small>${count} xato</small></div>`).join('')}</div>` : '<p class="perfect-note">Hech qanday xato yo‘q. Endi “Faqat ma’no” yoki “Yoddan yozish” bilan mustahkamlang.</p>'}<div class="result-actions">${difficult.length ? `<button class="secondary-button" id="practice-difficult-find">Faqat qiyinlar · ${difficult.length}</button>` : '<button class="secondary-button" data-go="cards">Kartochkalar</button>'}<button class="primary-button" id="restart-find">Yana o‘ynash <span aria-hidden="true">↻</span></button></div></div>`;
}

const strokeCache = new Map();
function getStrokes(char) {
  if (!strokeCache.has(char)) strokeCache.set(char, fetch(`strokes/${encodeURIComponent(char)}.json`).then(response => {
    if (!response.ok) throw new Error('Yozuv ma’lumoti yuklanmadi');
    return response.json();
  }).catch(error => {
    strokeCache.delete(char);
    throw error;
  }));
  return strokeCache.get(char);
}

function refreshCharacterPicker() {
  $('#write-character').innerHTML = activeCharacters.map(char => `<option value="${char}">${char} — ${escapeHTML(characters[char].meaning)}</option>`).join('');
  renderCharacterList();
}

function renderCharacterList() {
  $('#character-list').innerHTML = activeCharacters.map(char => `<button class="character-button${char === state.writeChar ? ' active' : ''}${state.written.has(char) ? ' written' : ''}" data-char="${char}" aria-label="${char} — ${escapeHTML(characters[char].meaning)}">${char}${state.written.has(char) ? '<i>✓</i>' : ''}</button>`).join('');
}

function updateWritingInfo() {
  const char = state.writeChar;
  const info = characters[char];
  $('#write-character').value = char;
  $('#write-hanzi').textContent = char;
  $('#write-pinyin').textContent = info.pinyin;
  $('#write-meaning').textContent = info.meaning;
  $('#write-parts').textContent = info.parts;
  $('#write-story').textContent = info.story;
  renderCharacterList();
}

async function mountWriter(mode = 'show') {
  if (typeof HanziWriter === 'undefined') {
    $('#writer-status').textContent = 'Yozuv moduli yuklanmadi.';
    return;
  }
  const char = state.writeChar;
  const version = ++state.writerVersion;
  state.writeMode = mode;
  if (state.writer) {
    try { state.writer.cancelQuiz(); } catch {}
  }
  $('#hanzi-writer').innerHTML = '';
  updateWritingInfo();
  const size = Math.min(360, Math.max(250, $('#hanzi-writer').clientWidth || 320));
  $('#writer-status').textContent = 'Yozuv tayyorlanmoqda…';
  try {
    const data = await getStrokes(char);
    if (char !== state.writeChar || version !== state.writerVersion) return;
    state.writer = HanziWriter.create('hanzi-writer', char, {
      width: size, height: size, padding: 20, renderer: 'svg', showOutline: true, showCharacter: true,
      strokeColor: '#282923', outlineColor: '#e2ddd3', drawingColor: '#c84b3c', highlightColor: '#c84b3c',
      drawingWidth: 12, strokeAnimationSpeed: 1, delayBetweenStrokes: 220,
      charDataLoader: (character, complete) => complete(data)
    });
    $('#writer-status').textContent = 'Namunani kuzating yoki mashqni boshlang.';
  } catch {
    $('#writer-status').textContent = 'Yozuv ma’lumotini ochib bo‘lmadi. Sahifani Hanzi.command orqali ishga tushiring.';
  }
}

function startWriting(mode) {
  if (!state.writer) return;
  state.writeMode = mode;
  state.writer.cancelQuiz();
  const mistakes = { count: 0 };
  $('#writer-status').textContent = mode === 'trace' ? 'Kulrang shablon ustidan chiziqlar tartibida yozing.' : 'Shablonsiz, yoddan yozing. Xato qilsangiz yordam chiqadi.';
  if (mode === 'recall') state.writer.hideOutline();
  else state.writer.showOutline();
  state.writer.hideCharacter();
  state.writer.quiz({
    showHintAfterMisses: mode === 'trace' ? 1 : 3, markStrokeCorrectAfterMisses: 5, leniency: mode === 'trace' ? 1.15 : 1,
    onMistake: () => {
      mistakes.count++;
      $('#writer-status').textContent = `Davom eting — ${mistakes.count} ta xato. Keyingi chiziqni kuzating.`;
    },
    onCorrectStroke: () => { $('#writer-status').textContent = 'To‘g‘ri! Keyingi chiziqni yozing.'; },
    onComplete: summary => {
      state.written.add(state.writeChar);
      persist();
      renderCharacterList();
      $('#writer-status').textContent = `Barakalla! ${state.writeChar} yozildi${summary.totalMistakes ? ` — ${summary.totalMistakes} xato bilan` : ' — xatosiz'}. Yana bir bor takrorlang.`;
      toast('Yozish mashqi yakunlandi. Zo‘r!');
    }
  });
}

$('#lesson-select').innerHTML = Object.entries(lessons).map(([id, lesson]) => `<option value="${id}">${id}-dars · ${lesson.title} (${words.filter(word => word.lesson === Number(id)).length})</option>`).join('');
$('#lesson-select').addEventListener('change', event => setLesson(event.target.value));
function resetProgress() {
  if (!window.confirm('Barcha darslardagi o‘rganilgan so‘zlar, test, Topish va yozish natijalari o‘chirilsinmi?')) return;
  state.learned.clear();
  state.written.clear();
  state.reviews = {};
  state.findStats = {};
  state.findMode = 'guided';
  state.findScope = 'lesson';
  state.bests = {};
  state.quiz = null;
  state.find = null;
  setLesson(1);
  switchView('words');
  toast('Barcha natijalar tozalandi. Yangidan boshlashingiz mumkin.');
}
$('#reset-progress').addEventListener('click', resetProgress);
$('#word-grid').addEventListener('click', event => {
  const speakButton = event.target.closest('[data-speak]');
  const learnedButton = event.target.closest('[data-learned]');
  const noteButton = event.target.closest('[data-note]');
  if (speakButton) speak(activeWords.find(word => word.id === Number(speakButton.dataset.speak)), speakButton);
  if (noteButton) {
    const note = $(`#note-${noteButton.dataset.note}`);
    note.hidden = !note.hidden;
    noteButton.textContent = note.hidden ? 'Yodlash usuli' : 'Hikoyani yashirish';
  }
  if (learnedButton) {
    const id = Number(learnedButton.dataset.learned);
    if (state.learned.has(id)) {
      state.learned.delete(id);
      delete state.reviews[id];
    } else {
      state.learned.add(id);
      state.reviews[id] = { step: 0, due: Date.now() + DAY, reviews: 0 };
    }
    persist();
    renderWords();
  }
});
$('#search').addEventListener('input', event => {
  state.search = event.target.value;
  renderWords();
});
$$('.filter').forEach(button => button.addEventListener('click', () => {
  state.filter = button.dataset.filter;
  $$('.filter').forEach(el => el.classList.toggle('active', el === button));
  renderWords();
}));
$$('[data-view]').forEach(button => button.addEventListener('click', () => switchView(button.dataset.view)));
document.addEventListener('click', event => {
  const go = event.target.closest('[data-go]');
  if (go) switchView(go.dataset.go);
});
$('.brand').addEventListener('click', event => {
  event.preventDefault();
  switchView('words');
});
$$('[data-direction]').forEach(button => button.addEventListener('click', () => {
  state.direction = button.dataset.direction;
  state.revealed = false;
  renderCard();
}));
$('#card-speak').addEventListener('click', () => {
  if (state.direction === 'meaning' && !state.revealed) return toast('Avval o‘zingiz eslang, keyin talaffuzni tinglang.');
  speak(activeWords[state.cardIndex], $('#card-speak'));
});
$('#reveal-card').addEventListener('click', () => {
  state.revealed = !state.revealed;
  renderCard();
});
$('#prev-card').addEventListener('click', () => moveCard(-1));
$('#next-card').addEventListener('click', () => moveCard(1));
$('#shuffle-card').addEventListener('click', () => {
  let next = state.cardIndex;
  while (next === state.cardIndex) next = Math.floor(Math.random() * activeWords.length);
  state.cardIndex = next;
  state.revealed = false;
  renderCard();
});
$('#review-hard').addEventListener('click', () => reviewWord('hard'));
$('#review-good').addEventListener('click', () => reviewWord('good'));
$('#review-easy').addEventListener('click', () => reviewWord('easy'));
$('#write-character').addEventListener('change', event => {
  state.writeChar = event.target.value;
  mountWriter();
});
$('#character-list').addEventListener('click', event => {
  const button = event.target.closest('[data-char]');
  if (button) {
    state.writeChar = button.dataset.char;
    mountWriter();
  }
});
$('#animate-writer').addEventListener('click', () => {
  if (state.writer) {
    state.writer.cancelQuiz();
    state.writer.showOutline();
    state.writer.hideCharacter();
    state.writer.animateCharacter();
    $('#writer-status').textContent = 'Chiziqlarning ketma-ketligini diqqat bilan kuzating.';
  }
});
$('#trace-writer').addEventListener('click', () => startWriting('trace'));
$('#recall-writer').addEventListener('click', () => startWriting('recall'));
$('#quiz-area').addEventListener('click', event => {
  if (event.target.closest('#start-quiz') || event.target.closest('#restart-quiz')) startQuiz();
  const answer = event.target.closest('[data-answer]');
  if (answer) answerQuiz(Number(answer.dataset.answer));
  if (event.target.closest('#next-question')) {
    state.quiz.index++;
    state.quiz.answered = false;
    renderQuiz();
  }
});
$('#find-area').addEventListener('click', event => {
  const mode = event.target.closest('[data-find-mode]');
  if (mode) {
    state.findMode = mode.dataset.findMode;
    renderFindStart();
    return;
  }
  const scope = event.target.closest('[data-find-scope]');
  if (scope) {
    state.findScope = scope.dataset.findScope;
    renderFindStart();
    return;
  }
  if (event.target.closest('#start-find')) return startFind();
  if (event.target.closest('#restart-find')) return startFind(state.find?.mode, state.find?.scope);
  if (event.target.closest('#practice-difficult-find')) {
    const retry = Object.keys(state.find?.mistakes || {}).map(Number).map(id => words.find(word => word.id === id)).filter(Boolean);
    return startFind(state.find?.mode, state.find?.scope, retry);
  }
  const answer = event.target.closest('[data-find-id]');
  if (answer) answerFind(Number(answer.dataset.findId));
  if (event.target.closest('#find-unknown')) answerFind(null);
  if (event.target.closest('#next-find')) nextFind();
  if (event.target.closest('#find-speak') && state.find) speak(state.find.queue[0], $('#find-speak'));
});
document.addEventListener('keydown', event => {
  if (['INPUT', 'TEXTAREA', 'BUTTON', 'SELECT'].includes(document.activeElement.tagName)) return;
  if (state.view === 'cards') {
    if (event.code === 'Space') {
      event.preventDefault();
      state.revealed = !state.revealed;
      renderCard();
    }
    if (event.key === 'ArrowRight') moveCard(1);
    if (event.key === 'ArrowLeft') moveCard(-1);
  }
  if (state.view === 'find' && event.key === 'Enter' && state.find?.answered) nextFind();
});

let deferredInstallPrompt = null;
let offlineReady = false;
const appDialog = $('#app-dialog');
const standaloneMedia = window.matchMedia('(display-mode: standalone)');

function isStandalone() {
  return standaloneMedia.matches || window.navigator.standalone === true;
}

function isIOS() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function updateConnection() {
  const online = navigator.onLine;
  $('#connection-label').textContent = online ? (offlineReady ? 'Offline tayyor' : 'Onlayn') : 'Offline rejim';
  $('#connection-badge').classList.toggle('is-offline', !online);
}

function updateInstallUI() {
  const standalone = isStandalone();
  document.documentElement.classList.toggle('is-standalone', standalone);
  $('#install-app').hidden = standalone;
  $('#dialog-install').hidden = standalone || !deferredInstallPrompt;
  $('#app-mode-label').textContent = standalone ? 'Ilova o‘rnatilgan' : 'O‘rnatiladigan ilova';
  if (standalone) $('#install-help').textContent = 'Hanzi alohida ilova oynasida ishlamoqda. Darslaringiz va natijalaringiz shu qurilmada saqlanadi.';
  else if (deferredInstallPrompt) $('#install-help').textContent = '“O‘rnatish” tugmasini bosing. Hanzi alohida ilova oynasida ochiladi va offline ishlaydi.';
  else if (isIOS()) $('#install-help').textContent = 'Safari’da Ulashish tugmasini bosing, so‘ng “Bosh ekranga qo‘shish”ni tanlang.';
  else $('#install-help').textContent = 'Brauzer menyusidan “Ilovani o‘rnatish” yoki “Bosh ekranga qo‘shish”ni tanlang. Chrome va Edge’da manzil satridagi o‘rnatish belgisidan ham foydalanishingiz mumkin.';
  $('#dialog-install').textContent = deferredInstallPrompt ? 'Ilovani o‘rnatish' : 'O‘rnatish yo‘riqnomasi';
}

function openAppDialog() {
  updateInstallUI();
  if (appDialog.open) return;
  if (typeof appDialog.showModal === 'function') appDialog.showModal();
  else appDialog.setAttribute('open', '');
}

function closeAppDialog() {
  if (typeof appDialog.close === 'function' && appDialog.open) appDialog.close();
  else appDialog.removeAttribute('open');
}

async function requestInstall() {
  if (isStandalone()) {
    toast('Hanzi allaqachon ilova sifatida o‘rnatilgan.');
    return;
  }
  if (!deferredInstallPrompt) {
    openAppDialog();
    return;
  }
  const promptEvent = deferredInstallPrompt;
  deferredInstallPrompt = null;
  try {
    await promptEvent.prompt();
    const { outcome } = await promptEvent.userChoice;
    toast(outcome === 'accepted' ? 'Hanzi bosh ekranga qo‘shilmoqda.' : 'O‘rnatish keyinroq ham amalga oshiriladi.');
  } catch {
    openAppDialog();
  }
  updateInstallUI();
}

$('#install-app').addEventListener('click', requestInstall);
$('#dialog-install').addEventListener('click', requestInstall);
$('#app-info').addEventListener('click', openAppDialog);
$('#close-app-dialog').addEventListener('click', closeAppDialog);
$('#app-reset').addEventListener('click', () => {
  closeAppDialog();
  resetProgress();
});
appDialog.addEventListener('click', event => {
  if (event.target === appDialog) closeAppDialog();
});
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  deferredInstallPrompt = event;
  updateInstallUI();
});
window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  updateInstallUI();
  toast('Hanzi ilovasi muvaffaqiyatli o‘rnatildi.');
});
window.addEventListener('online', updateConnection);
window.addEventListener('offline', updateConnection);
if (standaloneMedia.addEventListener) standaloneMedia.addEventListener('change', updateInstallUI);
else standaloneMedia.addListener(updateInstallUI);

if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  window.addEventListener('load', async () => {
    try {
      await navigator.serviceWorker.register('./sw.js');
      await navigator.serviceWorker.ready;
      offlineReady = true;
      updateConnection();
    } catch {
      offlineReady = false;
      updateConnection();
    }
  });
}

updateConnection();
updateInstallUI();

const now = new Date();
const weekdays = ['yakshanba', 'dushanba', 'seshanba', 'chorshanba', 'payshanba', 'juma', 'shanba'];
const months = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
$('#today').textContent = `${now.getDate()}-${months[now.getMonth()]}, ${weekdays[now.getDay()]}`;
setLesson(state.lesson, true);
const initialView = new URLSearchParams(location.search).get('view');
if (['words', 'cards', 'find', 'write', 'quiz'].includes(initialView)) switchView(initialView);

function setupLiquidNavigation() {
  const nav = $('.main-nav');
  const mobileMedia = window.matchMedia('(max-width: 700px)');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const buttons = [...nav.children].filter(child => child.classList?.contains('nav-item'));
  const lens = document.createElement('div');
  lens.className = 'liquid-lens';
  lens.setAttribute('aria-hidden', 'true');

  function makeClone(channel) {
    const clone = document.createElement('div');
    clone.className = `liquid-lens-clone ${channel}`;
    buttons.forEach(button => {
      const copy = button.cloneNode(true);
      copy.tabIndex = -1;
      copy.removeAttribute('data-view');
      copy.removeAttribute('aria-current');
      copy.setAttribute('aria-hidden', 'true');
      clone.append(copy);
    });
    return clone;
  }

  const glass = document.createElement('div');
  glass.className = 'liquid-lens-glass';
  const mainClone = makeClone('is-main');
  const cyanClone = makeClone('is-cyan');
  const magentaClone = makeClone('is-magenta');
  const rim = document.createElement('div');
  rim.className = 'liquid-lens-rim';
  const shine = document.createElement('div');
  shine.className = 'liquid-lens-shine';
  const clones = [mainClone, cyanClone, magentaClone];
  lens.append(glass, mainClone, cyanClone, magentaClone, rim, shine);
  nav.append(lens);
  nav.classList.add('liquid-ready');

  let currentX = 0;
  let targetX = 0;
  let velocity = 0;
  let frame = 0;
  let lastTime = 0;
  let dragging = false;
  let dragMoved = false;
  let dragStartX = 0;
  let activePointer = null;
  let suppressClick = false;

  function activeButton() {
    return buttons.find(button => button.classList.contains('active')) || buttons[0];
  }

  function syncActive() {
    clones.forEach(clone => {
      [...clone.children].forEach((button, index) => button.classList.toggle('active', buttons[index].classList.contains('active')));
    });
  }

  function lensBounds() {
    const half = (lens.offsetWidth || 138) / 2;
    const min = Math.max(28, half - 8);
    return { min, max: Math.max(min, nav.clientWidth - half + 8) };
  }

  function clampX(value) {
    const { min, max } = lensBounds();
    return Math.min(max, Math.max(min, value));
  }

  function buttonCenter(button) {
    const navRect = nav.getBoundingClientRect();
    const rect = button.getBoundingClientRect();
    return rect.left - navRect.left + rect.width / 2;
  }

  function renderLens() {
    if (!mobileMedia.matches) return;
    const navWidth = nav.clientWidth;
    const navHeight = nav.clientHeight;
    const lensWidth = lens.offsetWidth || 138;
    const lensHeight = lens.offsetHeight || 82;
    const lensLeft = currentX - lensWidth / 2;
    const stretch = Math.min(Math.abs(velocity) * .009, .13);
    lens.style.transform = `translate3d(${lensLeft}px,-50%,0) scaleX(${1 + stretch}) scaleY(${1 - stretch * .45})`;
    clones.forEach(clone => {
      clone.style.width = `${navWidth}px`;
      clone.style.height = `${navHeight}px`;
      clone.style.left = `${-lensLeft}px`;
      clone.style.top = `${(lensHeight - navHeight) / 2}px`;
      clone.style.transformOrigin = `${currentX}px ${navHeight / 2}px`;
    });
  }

  function animate(time) {
    const deltaTime = Math.min(2, (time - lastTime) / 16.667 || 1);
    lastTime = time;
    const distance = targetX - currentX;
    velocity += distance * .14 * deltaTime;
    velocity *= Math.pow(.66, deltaTime);
    currentX += velocity * deltaTime;
    if (Math.abs(distance) < .08 && Math.abs(velocity) < .08) {
      currentX = targetX;
      velocity = 0;
      frame = 0;
      renderLens();
      return;
    }
    renderLens();
    frame = requestAnimationFrame(animate);
  }

  function startAnimation() {
    if (reduceMotion.matches) {
      currentX = targetX;
      velocity = 0;
      renderLens();
      return;
    }
    if (!frame) {
      lastTime = performance.now();
      frame = requestAnimationFrame(animate);
    }
  }

  function moveToButton(button, immediate = false) {
    if (!button) return;
    targetX = clampX(buttonCenter(button));
    if (immediate || reduceMotion.matches) {
      currentX = targetX;
      velocity = 0;
      renderLens();
    } else startAnimation();
  }

  function pointerPosition(event) {
    const rect = nav.getBoundingClientRect();
    return clampX(event.clientX - rect.left);
  }

  nav.addEventListener('click', event => {
    if (suppressClick) {
      event.preventDefault();
      event.stopImmediatePropagation();
      suppressClick = false;
      return;
    }
    const button = event.target.closest('.nav-item');
    if (buttons.includes(button)) moveToButton(button);
  }, true);

  nav.addEventListener('focusin', event => {
    if (mobileMedia.matches && buttons.includes(event.target)) moveToButton(event.target);
  });

  nav.addEventListener('pointerdown', event => {
    if (!mobileMedia.matches || event.button !== 0) return;
    dragging = true;
    dragMoved = false;
    dragStartX = event.clientX;
    activePointer = event.pointerId;
    try { nav.setPointerCapture(event.pointerId); } catch {}
    targetX = pointerPosition(event);
    startAnimation();
  });

  nav.addEventListener('pointermove', event => {
    if (!dragging || event.pointerId !== activePointer) return;
    if (Math.abs(event.clientX - dragStartX) > 5) dragMoved = true;
    targetX = pointerPosition(event);
    startAnimation();
  });

  function finishDrag(event, cancelled = false) {
    if (!dragging || event.pointerId !== activePointer) return;
    const position = pointerPosition(event);
    dragging = false;
    activePointer = null;
    try { nav.releasePointerCapture(event.pointerId); } catch {}
    if (cancelled) {
      moveToButton(activeButton());
      return;
    }
    const nearest = buttons.reduce((best, button) => Math.abs(buttonCenter(button) - position) < Math.abs(buttonCenter(best) - position) ? button : best, buttons[0]);
    moveToButton(nearest);
    if (dragMoved) {
      suppressClick = true;
      switchView(nearest.dataset.view);
      if (navigator.vibrate) navigator.vibrate(8);
      setTimeout(() => { suppressClick = false; }, 300);
    }
  }

  nav.addEventListener('pointerup', event => finishDrag(event));
  nav.addEventListener('pointercancel', event => finishDrag(event, true));
  document.addEventListener('hanzi:viewchange', () => {
    syncActive();
    moveToButton(activeButton());
  });

  function resetPosition() {
    if (!mobileMedia.matches || dragging) return;
    syncActive();
    moveToButton(activeButton(), true);
  }

  if ('ResizeObserver' in window) new ResizeObserver(resetPosition).observe(nav);
  else window.addEventListener('resize', resetPosition);
  if (mobileMedia.addEventListener) mobileMedia.addEventListener('change', resetPosition);
  else mobileMedia.addListener(resetPosition);
  syncActive();
  moveToButton(activeButton(), true);
}

setupLiquidNavigation();
