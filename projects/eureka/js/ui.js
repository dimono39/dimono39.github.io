/* Эврика — интерфейс. Движок лежит в engine.js и не зависит от DOM. */
(function () {
  "use strict";

  var E = window.Eureka;
  if (!E) {
    console.error("Эврика: движок не загружен.");
    return;
  }

  var PUBLIC_BASE = "https://dimono39.github.io/projects/eureka/";
  var STORAGE_KEY = "eureka.profile.v1";
  var params = new URLSearchParams(window.location.search);

  var gameRoot = document.querySelector("#game-root");
  var modalRoot = document.querySelector("#modal-root");
  var toastEl = document.querySelector("#toast");
  var srLive = document.querySelector("#sr-live");

  var state = {
    mode: "daily",
    dateKey: null,
    issue: null,
    puzzle: null,
    answers: [],
    phase: "input",
    lastFeedback: null,
    finished: false,
    todayKey: null,
    todayDay: 0,
    todayIssue: 0,
    initialized: false
  };

  var profile = loadProfile();
  var modal = null;
  var toastTimer = null;
  var audioCtx = null;

  /* ---------------------------------------------------------------------- */
  /* Профиль и localStorage                                                  */
  /* ---------------------------------------------------------------------- */

  function defaultProfile() {
    return {
      tutorialSeen: false,
      sound: true,
      textures: false,
      stats: {
        dailyPlayed: 0,
        dailyCorrect: 0,
        dailyAnswered: 0,
        trainingPlayed: 0,
        trainingCorrect: 0,
        trainingAnswered: 0,
        streak: 0,
        maxStreak: 0,
        lastDailyDay: 0,
        perfectDays: 0
      },
      days: {}
    };
  }

  function normalizeProfile(raw) {
    var base = defaultProfile();
    if (!raw || typeof raw !== "object") return base;
    if (typeof raw.tutorialSeen === "boolean") base.tutorialSeen = raw.tutorialSeen;
    if (typeof raw.sound === "boolean") base.sound = raw.sound;
    if (typeof raw.textures === "boolean") base.textures = raw.textures;
    if (raw.stats && typeof raw.stats === "object") {
      Object.keys(base.stats).forEach(function (key) {
        var value = Number(raw.stats[key]);
        if (Number.isFinite(value)) base.stats[key] = value;
      });
    }
    if (raw.days && typeof raw.days === "object") base.days = raw.days;
    return base;
  }

  function loadProfile() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      return normalizeProfile(raw ? JSON.parse(raw) : null);
    } catch (error) {
      return defaultProfile();
    }
  }

  function saveProfile() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
    } catch (error) {
      /* Приватный режим или переполненное хранилище — играем без сохранения. */
    }
  }

  /* ---------------------------------------------------------------------- */
  /* Утилиты                                                                 */
  /* ---------------------------------------------------------------------- */

  function pad2(value) {
    return String(value).padStart(2, "0");
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, function (char) {
      return {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
      }[char];
    });
  }

  function pluralRu(number, forms) {
    var n10 = Math.abs(number) % 10;
    var n100 = Math.abs(number) % 100;
    if (n10 === 1 && n100 !== 11) return forms[0];
    if (n10 >= 2 && n10 <= 4 && (n100 < 10 || n100 >= 20)) return forms[1];
    return forms[2];
  }

  function formatScore(value) {
    return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  }

  function percent(part, total) {
    if (!total) return 0;
    return Math.round((part / total) * 100);
  }

  function dateFromKey(key) {
    var parts = String(key).split("-").map(Number);
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }

  function formatDateLong(key) {
    return new Intl.DateTimeFormat("ru-RU", {
      day: "numeric",
      month: "long",
      year: "numeric"
    }).format(dateFromKey(key));
  }

  function formatDateMonthDay(key) {
    return new Intl.DateTimeFormat("ru-RU", {
      day: "numeric",
      month: "long"
    }).format(dateFromKey(key));
  }

  function formatDateCompact(key) {
    return new Intl.DateTimeFormat("ru-RU", {
      day: "numeric",
      month: "short"
    }).format(dateFromKey(key));
  }

  function toast(text) {
    window.clearTimeout(toastTimer);
    toastEl.textContent = text;
    toastEl.classList.add("is-visible");
    toastTimer = window.setTimeout(function () {
      toastEl.classList.remove("is-visible");
    }, 2800);
  }

  function announce(text) {
    srLive.textContent = "";
    window.setTimeout(function () {
      srLive.textContent = text;
    }, 25);
  }

  function activeStreak() {
    var stats = profile.stats;
    if (!stats.lastDailyDay) return 0;
    if (
      stats.lastDailyDay === state.todayDay ||
      stats.lastDailyDay === state.todayDay - 1
    ) {
      return stats.streak;
    }
    return 0;
  }

  function currentCombo(answers) {
    var combo = 0;
    for (var i = answers.length - 1; i >= 0; i--) {
      if (answers[i]) combo++;
      else break;
    }
    return combo;
  }

  /* ---------------------------------------------------------------------- */
  /* Звук                                                                    */
  /* ---------------------------------------------------------------------- */

  function getAudioContext() {
    if (!profile.sound) return null;
    var Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === "suspended") {
      audioCtx.resume().catch(function () {});
    }
    return audioCtx;
  }

  function beep(frequency, offset, duration, type, volume) {
    var ctx = getAudioContext();
    if (!ctx) return;
    try {
      var oscillator = ctx.createOscillator();
      var gain = ctx.createGain();
      var start = ctx.currentTime + offset;
      oscillator.type = type || "sine";
      oscillator.frequency.setValueAtTime(frequency, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(volume || 0.045, start + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      oscillator.connect(gain);
      gain.connect(ctx.destination);
      oscillator.start(start);
      oscillator.stop(start + duration + 0.03);
    } catch (error) {
      /* Звук не должен ломать игру. */
    }
  }

  function playSound(kind) {
    if (!profile.sound) return;
    if (kind === "correct") {
      beep(523.25, 0, 0.095, "sine", 0.045);
      beep(659.25, 0.075, 0.14, "sine", 0.045);
    } else if (kind === "wrong") {
      beep(196, 0, 0.13, "triangle", 0.038);
      beep(146.83, 0.1, 0.19, "triangle", 0.032);
    } else if (kind === "finish") {
      beep(392, 0, 0.15, "sine", 0.045);
      beep(523.25, 0.11, 0.17, "sine", 0.045);
      beep(659.25, 0.22, 0.2, "sine", 0.045);
      beep(783.99, 0.34, 0.28, "sine", 0.05);
    } else {
      beep(180, 0, 0.045, "sine", 0.022);
    }
  }

  function updateSoundUI() {
    var button = document.querySelector('[data-action="toggle-sound"]');
    if (!button) return;
    button.dataset.sound = profile.sound ? "on" : "off";
    button.setAttribute("aria-pressed", String(profile.sound));
    button.setAttribute(
      "aria-label",
      profile.sound ? "Выключить звук" : "Включить звук"
    );
    button.title = profile.sound ? "Выключить звук" : "Включить звук";
  }

  function toggleSound() {
    profile.sound = !profile.sound;
    saveProfile();
    updateSoundUI();
    syncSettingsUI();
    if (profile.sound) playSound("tap");
    toast(profile.sound ? "Звук включён" : "Звук выключен");
  }

  function syncSettingsUI() {
    modalRoot.querySelectorAll("[data-setting]").forEach(function (input) {
      if (input.dataset.setting === "sound") input.checked = profile.sound;
      if (input.dataset.setting === "textures") input.checked = profile.textures;
    });
  }

  /* ---------------------------------------------------------------------- */
  /* Узоры                                                                   */
  /* ---------------------------------------------------------------------- */

  function shapeMarkup(cell, centerX, centerY) {
    var fill = profile.textures
      ? "url(#tex-" + cell.color + ")"
      : E.PALETTE[cell.color];
    if (cell.shape === "circle") {
      return (
        '<circle cx="' + centerX + '" cy="' + centerY + '" r="28" fill="' + fill + '"></circle>'
      );
    }
    if (cell.shape === "square") {
      return (
        '<rect x="' +
        (centerX - 26) +
        '" y="' +
        (centerY - 26) +
        '" width="52" height="52" rx="1.5" fill="' +
        fill +
        '"></rect>'
      );
    }
    return (
      '<polygon points="' +
      centerX +
      "," +
      (centerY - 30) +
      " " +
      (centerX + 29) +
      "," +
      (centerY + 25) +
      " " +
      (centerX - 29) +
      "," +
      (centerY + 25) +
      '" fill="' +
      fill +
      '"></polygon>'
    );
  }

  function patternSVG(pattern, options) {
    options = options || {};
    var thumbnail = !!options.thumbnail;
    var label = options.ariaLabel || E.describePattern(pattern);
    var background = thumbnail
      ? '<rect width="300" height="300" fill="#f8f2e6"></rect>'
      : '<rect x="1.5" y="1.5" width="297" height="297" rx="28" fill="#f8f2e6" stroke="#17140f" stroke-width="3"></rect>';
    var grid =
      '<path d="M100 0V300M200 0V300M0 100H300M0 200H300" stroke="#17140f" stroke-opacity=".15" stroke-width="' +
      (thumbnail ? "2" : "1.7") +
      '"></path>';
    var shapes = "";
    for (var row = 0; row < 3; row++) {
      for (var col = 0; col < 3; col++) {
        var cell = pattern[row * 3 + col];
        var centerX = 50 + col * 100;
        var centerY = 50 + row * 100;
        if (cell) {
          shapes += shapeMarkup(cell, centerX, centerY);
        } else if (!thumbnail) {
          shapes +=
            '<circle cx="' +
            centerX +
            '" cy="' +
            centerY +
            '" r="2" fill="#17140f" opacity=".14"></circle>';
        }
      }
    }
    return (
      '<svg class="pattern-svg' +
      (thumbnail ? " pattern-svg--thumb" : "") +
      '" viewBox="0 0 300 300" role="img" aria-label="' +
      escapeHtml(label) +
      '" xmlns="http://www.w3.org/2000/svg">' +
      background +
      grid +
      shapes +
      "</svg>"
    );
  }

  function revealedItems() {
    if (!state.puzzle) return [];
    return state.puzzle.facts.concat(
      state.puzzle.rounds.slice(0, state.answers.length)
    );
  }

  function evidenceCardHTML(item) {
    var yes = !!item.label;
    return (
      '<div class="evidence-card ' +
      (yes ? "is-yes" : "is-no") +
      '" role="listitem">' +
      patternSVG(item.pattern, { thumbnail: true }) +
      '<div class="evidence-tag"><span aria-hidden="true">' +
      (yes ? "✓" : "✕") +
      "</span>" +
      '<span class="tag-full">' +
      (yes ? "подходит" : "не подходит") +
      '</span><span class="tag-short">' +
      (yes ? "да" : "нет") +
      "</span>" +
      "</div>" +
      "</div>"
    );
  }

  function sidePanelHTML() {
    var info = E.scoreAnswers(state.answers);
    var combo = currentCombo(state.answers);
    var items = revealedItems();
    var factLabel =
      items.length +
      " " +
      pluralRu(items.length, ["факт", "факта", "фактов"]);
    return (
      '<aside class="side-panel" aria-label="Счёт и наблюдения">' +
      '<div class="score-strip">' +
      '<div class="score-box"><span>Очки</span><strong>' +
      formatScore(info.score) +
      "</strong></div>" +
      '<div class="score-box score-box--light"><span>Верных подряд</span><strong>' +
      combo +
      "</strong></div>" +
      "</div>" +
      '<section class="evidence-panel" aria-labelledby="evidence-title">' +
      '<div class="section-head"><h2 id="evidence-title">Наблюдения</h2><span>' +
      factLabel +
      "</span></div>" +
      '<div class="evidence-grid" role="list">' +
      items.map(evidenceCardHTML).join("") +
      "</div>" +
      '<p class="evidence-note">Закон действует на все узоры без исключения. Каждый ответ открывает ещё один факт.</p>' +
      "</section>" +
      "</aside>"
    );
  }

  /* ---------------------------------------------------------------------- */
  /* Шапка выпуска и таймер                                                  */
  /* ---------------------------------------------------------------------- */

  function updateCountdown() {
    var now = new Date();
    var next = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + 1,
      0,
      0,
      0,
      0
    );
    var seconds = Math.max(0, Math.floor((next.getTime() - now.getTime()) / 1000));
    var hours = Math.floor(seconds / 3600);
    var minutes = Math.floor((seconds % 3600) / 60);
    var rest = seconds % 60;
    var element = document.querySelector("#metric-countdown");
    if (element) {
      element.textContent = pad2(hours) + ":" + pad2(minutes) + ":" + pad2(rest);
    }
  }

  function renderIssueBar() {
    var modeLabel = "";
    var title = "";
    var dateLabel = "";
    if (state.mode === "training") {
      modeLabel = "Свободная игра";
      title = "Тренировка";
      dateLabel = "Случайный закон · 8 узоров";
    } else {
      modeLabel =
        state.mode === "archive"
          ? "Архив выпусков"
          : "Ежедневная логическая игра";
      title = "Выпуск №" + state.issue;
      dateLabel = formatDateLong(state.dateKey);
    }
    document.querySelector("#mode-label").textContent = modeLabel;
    document.querySelector("#issue-title").textContent = title;
    document.querySelector("#issue-date").textContent = dateLabel;
    document.querySelector("#metric-streak").textContent = activeStreak();
    var links = document.querySelector("#issue-links");
    links.innerHTML =
      state.mode === "daily"
        ? ""
        : '<button type="button" class="text-link" data-action="go-today">← К сегодняшнему выпуску</button>';

    if (state.mode === "training") {
      document.title = "Тренировка — Эврика";
    } else if (state.mode === "archive") {
      document.title = "Выпуск №" + state.issue + " (архив) — Эврика";
    } else {
      document.title = "Выпуск №" + state.issue + " — Эврика";
    }
  }

  /* ---------------------------------------------------------------------- */
  /* Игровой экран                                                           */
  /* ---------------------------------------------------------------------- */

  function progressSegments(total) {
    var html = "";
    for (var i = 0; i < total; i++) {
      var className = "seg";
      if (i < state.answers.length) {
        className += state.answers[i] ? " is-ok" : " is-bad";
      } else if (i === state.answers.length) {
        className += " is-current";
      }
      html += '<span class="' + className + '"></span>';
    }
    return html;
  }

  function feedbackCopy(feedback) {
    if (feedback.correct) {
      return feedback.actual
        ? "Узор действительно подходит. Закон становится чуть понятнее."
        : "Узор действительно не подходит. Закон становится чуть понятнее.";
    }
    return feedback.actual
      ? "На самом деле этот узор подходит. Запомните его — это ключ к закону."
      : "На самом деле этот узор не подходит. Запомните его — это ключ к закону.";
  }

  function renderPlayView() {
    var total = state.puzzle.totalRounds;
    var answered = state.answers.length;
    var feedbackMode = state.phase === "feedback";
    var currentRound = state.puzzle.rounds[
      feedbackMode ? answered - 1 : answered
    ];
    if (!currentRound) return;
    var shownNumber = feedbackMode ? answered : answered + 1;
    var stageClass = "pattern-stage";
    var overlay = "";
    var answerArea = "";

    if (feedbackMode && state.lastFeedback) {
      var feedback = state.lastFeedback;
      stageClass += feedback.actual ? " is-good" : " is-bad";
      overlay =
        '<div class="verdict-badge ' +
        (feedback.actual ? "is-good" : "is-bad") +
        '"><span aria-hidden="true">' +
        (feedback.actual ? "✓" : "✕") +
        "</span>" +
        (feedback.actual ? "Подходит" : "Не подходит") +
        "</div>";
      answerArea =
        '<div class="feedback-block">' +
        '<p class="feedback-title">' +
        (feedback.correct ? "Верно!" : "Мимо.") +
        "</p>" +
        '<p class="feedback-copy">' +
        feedbackCopy(feedback) +
        "</p>" +
        '<button type="button" class="btn-next" id="next-btn">' +
        (answered >= total ? "Узнать закон" : "Следующий узор") +
        '<span aria-hidden="true">→</span></button>' +
        "</div>";
    } else {
      answerArea =
        '<div class="answer-block">' +
        '<p class="prompt" id="prompt">Подходит ли этот узор под скрытый закон?</p>' +
        '<div class="answer-buttons">' +
        '<button type="button" class="answer-btn answer-yes" data-choice="yes"><span class="key-chip" aria-hidden="true">1</span><span>Подходит</span></button>' +
        '<button type="button" class="answer-btn answer-no" data-choice="no"><span class="key-chip" aria-hidden="true">2</span><span>Не подходит</span></button>' +
        "</div>" +
        "</div>";
    }

    gameRoot.innerHTML =
      '<div class="game-layout">' +
      '<section class="board-panel" aria-label="Текущий узор">' +
      '<div class="board-top">' +
      '<span class="step-label">Узор <b>' +
      shownNumber +
      "</b> из " +
      total +
      "</span>" +
      '<div class="progress-track" aria-hidden="true">' +
      progressSegments(total) +
      "</div>" +
      "</div>" +
      '<div class="' +
      stageClass +
      '">' +
      patternSVG(currentRound.pattern) +
      overlay +
      "</div>" +
      answerArea +
      '<p class="keyboard-hint">Клавиши <kbd>1</kbd> / <kbd>2</kbd> или <kbd>Y</kbd> / <kbd>N</kbd>. <kbd>Enter</kbd> — дальше.</p>' +
      "</section>" +
      sidePanelHTML() +
      "</div>";
  }

  function resultEyebrow() {
    if (state.mode === "training") return "Тренировка";
    if (state.mode === "archive") {
      return "Архив · выпуск №" + state.issue;
    }
    return "Ежедневный выпуск №" + state.issue;
  }

  function resultTitle(info) {
    var perfect = info.correct === info.total;
    if (perfect) return "Идеально! Закон повержен.";
    if (info.correct >= info.total - 2) return "Почти идеально.";
    if (info.correct * 2 >= info.total) return "Закон раскрыт.";
    return "Закон раскрыт — и это главное.";
  }

  function resultNote() {
    if (state.mode === "training") {
      return "Тренировка не влияет на серию дней. Новый случайный закон — по кнопке «Ещё тренировка».";
    }
    if (state.mode === "archive") {
      return "Это архивный выпуск. Он не меняет серию дней — она растёт только за сегодняшний выпуск.";
    }
    return "Серия дней растёт за ежедневные выпуски. Новый закон появится в полночь.";
  }

  function resultStatsHTML(info) {
    var fourthLabel =
      state.mode === "training" ? "Тренировок" : "Серия дней";
    var fourthValue =
      state.mode === "training"
        ? profile.stats.trainingPlayed
        : activeStreak();
    return (
      '<div class="result-stats">' +
      '<div class="result-stat"><span>Очки</span><strong>' +
      formatScore(info.score) +
      "</strong></div>" +
      '<div class="result-stat"><span>Верных ответов</span><strong>' +
      info.correct +
      " / " +
      info.total +
      "</strong></div>" +
      '<div class="result-stat"><span>Лучшая серия</span><strong>' +
      info.maxCombo +
      "</strong></div>" +
      '<div class="result-stat"><span>' +
      fourthLabel +
      "</span><strong>" +
      fourthValue +
      "</strong></div>" +
      "</div>"
    );
  }

  function traceHTML(answers, modalVersion) {
    var chips = answers
      .map(function (ok) {
        return (
          '<span class="trace-chip ' +
          (ok ? "is-ok" : "is-bad") +
          '" title="' +
          (ok ? "Верно" : "Ошибка") +
          '">' +
          (ok ? "✓" : "✕") +
          "</span>"
        );
      })
      .join("");
    return '<div class="result-trace' + (modalVersion ? " result-trace--modal" : "") + '">' + chips + "</div>";
  }

  function renderResultView() {
    var info = E.scoreAnswers(state.answers);
    var perfect = info.correct === info.total;
    gameRoot.innerHTML =
      '<div class="game-layout">' +
      '<section class="result-panel" aria-labelledby="result-title">' +
      '<div class="result-head">' +
      "<div>" +
      '<p class="eyebrow">' +
      resultEyebrow() +
      "</p>" +
      '<h2 class="result-title" id="result-title">' +
      resultTitle(info) +
      "</h2>" +
      "</div>" +
      '<div class="result-seal' +
      (perfect ? " is-perfect" : "") +
      '" aria-label="Верных ответов: ' +
      info.correct +
      " из " +
      info.total +
      '"><span>' +
      info.correct +
      " / " +
      info.total +
      "</span><small>верно</small></div>" +
      "</div>" +
      '<div class="rule-reveal"><span class="rule-label">Скрытый закон</span><p class="rule-text">' +
      escapeHtml(state.puzzle.rule.text) +
      "</p></div>" +
      resultStatsHTML(info) +
      '<div class="trace-row"><span class="trace-label">Ваши ответы</span>' +
      traceHTML(state.answers, false) +
      "</div>" +
      '<div class="result-actions">' +
      '<button type="button" class="btn btn-primary" data-action="share">Поделиться результатом</button>' +
      '<button type="button" class="btn" data-action="download">Скачать открытку</button>' +
      (state.mode === "training"
        ? '<button type="button" class="btn" data-action="start-training">Ещё тренировка</button>'
        : '<button type="button" class="btn" data-action="start-training">Тренировка</button>') +
      (state.mode === "training" || state.mode === "archive"
        ? '<button type="button" class="btn" data-action="go-today">К сегодняшнему выпуску</button>'
        : "") +
      "</div>" +
      '<p class="result-note">' +
      resultNote() +
      "</p>" +
      "</section>" +
      sidePanelHTML() +
      "</div>";
  }

  function renderGame() {
    renderIssueBar();
    if (state.finished) renderResultView();
    else renderPlayView();
  }

  function revealLatestObservation() {
    if (!window.matchMedia || !window.matchMedia("(max-width: 960px)").matches) {
      return;
    }
    var grid = document.querySelector(".evidence-grid");
    if (!grid || grid.scrollWidth <= grid.clientWidth) return;
    window.requestAnimationFrame(function () {
      var reduce =
        window.matchMedia &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      grid.scrollTo({
        left: grid.scrollWidth,
        behavior: reduce ? "auto" : "smooth"
      });
    });
  }

  /* ---------------------------------------------------------------------- */
  /* Ход, прогресс и финал                                                   */
  /* ---------------------------------------------------------------------- */

  function saveProgress() {
    if (state.mode === "training" || !state.dateKey) return;
    var existing = profile.days[state.dateKey];
    if (existing && existing.finished) return;
    profile.days[state.dateKey] = {
      issue: state.issue,
      answers: state.answers.slice(),
      finished: false,
      updatedAt: Date.now()
    };
    saveProfile();
  }

  function handleChoice(guess) {
    if (
      !state.initialized ||
      modal ||
      state.finished ||
      state.phase !== "input"
    ) {
      return;
    }
    var index = state.answers.length;
    var round = state.puzzle.rounds[index];
    if (!round) return;
    var actual = !!round.label;
    var correct = guess === actual;
    state.answers.push(correct);
    state.lastFeedback = { guess: guess, actual: actual, correct: correct };
    state.phase = "feedback";
    saveProgress();
    playSound(correct ? "correct" : "wrong");
    renderGame();
    revealLatestObservation();
    announce(
      (correct ? "Верно. " : "Мимо. ") +
        "Узор " +
        (actual ? "подходит" : "не подходит") +
        " под скрытый закон."
    );
    window.setTimeout(function () {
      var next = document.querySelector("#next-btn");
      if (next) next.focus({ preventScroll: true });
    }, 35);
  }

  function handleNext() {
    if (!state.initialized || modal || state.phase !== "feedback") return;
    if (state.answers.length >= state.puzzle.totalRounds) {
      finalizeGame(true);
      return;
    }
    state.phase = "input";
    state.lastFeedback = null;
    renderGame();
    window.setTimeout(function () {
      var button = gameRoot.querySelector(".answer-btn");
      if (button) button.focus({ preventScroll: true });
    }, 35);
  }

  function finalizeGame(openResult) {
    if (state.finished) {
      if (openResult) openResultModal();
      return;
    }
    var info = E.scoreAnswers(state.answers);
    var perfect = info.correct === info.total;
    var alreadyFinished =
      state.mode !== "training" &&
      profile.days[state.dateKey] &&
      profile.days[state.dateKey].finished;

    if (!alreadyFinished) {
      if (state.mode === "training") {
        profile.stats.trainingPlayed += 1;
        profile.stats.trainingCorrect += info.correct;
        profile.stats.trainingAnswered += info.total;
        saveProfile();
      } else {
        profile.days[state.dateKey] = {
          issue: state.issue,
          answers: state.answers.slice(),
          finished: true,
          ruleText: state.puzzle.rule.text,
          score: info.score,
          correct: info.correct,
          total: info.total,
          maxCombo: info.maxCombo,
          finishedAt: Date.now()
        };
        var stats = profile.stats;
        stats.dailyPlayed += 1;
        stats.dailyCorrect += info.correct;
        stats.dailyAnswered += info.total;
        if (perfect) stats.perfectDays += 1;
        if (
          state.dateKey === state.todayKey &&
          stats.lastDailyDay !== state.todayDay
        ) {
          stats.streak =
            stats.lastDailyDay === state.todayDay - 1 ? stats.streak + 1 : 1;
          stats.lastDailyDay = state.todayDay;
          if (stats.streak > stats.maxStreak) stats.maxStreak = stats.streak;
        }
        saveProfile();
      }
    }

    state.finished = true;
    state.phase = "done";
    state.lastFeedback = null;
    playSound("finish");
    renderGame();
    if (openResult) openResultModal();
    if (perfect) launchConfetti();
  }

  /* ---------------------------------------------------------------------- */
  /* Шаринг                                                                  */
  /* ---------------------------------------------------------------------- */

  function shareUrl() {
    if (state.mode === "training") return PUBLIC_BASE;
    return PUBLIC_BASE + "?day=" + encodeURIComponent(state.dateKey);
  }

  function buildShareText() {
    var info = E.scoreAnswers(state.answers);
    var title =
      state.mode === "training"
        ? "Эврика · тренировка"
        : state.mode === "archive"
          ? "Эврика #" + state.issue + " (архив)"
          : "Эврика #" + state.issue;
    var lines = [
      title +
        " · " +
        info.correct +
        "/" +
        info.total +
        " · " +
        info.score +
        " очков"
    ];
    lines.push(
      state.answers
        .map(function (ok) {
          return ok ? "✅" : "❌";
        })
        .join("")
    );
    lines.push(
      state.mode === "training"
        ? "Потренируйтесь: " + PUBLIC_BASE
        : "Найдите скрытый закон: " + shareUrl()
    );
    return lines.join("\n");
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (error) {
      /* Попробуем запасной способ ниже. */
    }
    try {
      var area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.top = "-1000px";
      area.style.left = "-1000px";
      document.body.appendChild(area);
      area.select();
      var copied = document.execCommand("copy");
      area.remove();
      return copied;
    } catch (error) {
      return false;
    }
  }

  async function shareResult() {
    if (!state.finished) return;
    var text = buildShareText();
    if (navigator.share) {
      try {
        await navigator.share({ title: "Эврика", text: text });
        return;
      } catch (error) {
        if (error && error.name === "AbortError") return;
      }
    }
    var copied = await copyText(text);
    toast(
      copied
        ? "Результат скопирован — вставьте его в чат"
        : "Не удалось скопировать результат"
    );
  }

  /* ---------------------------------------------------------------------- */
  /* Открытка для соцсетей                                                   */
  /* ---------------------------------------------------------------------- */

  function roundRectPath(ctx, x, y, width, height, radius) {
    var r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + width, y, x + width, y + height, r);
    ctx.arcTo(x + width, y + height, x, y + height, r);
    ctx.arcTo(x, y + height, x, y, r);
    ctx.arcTo(x, y, x + width, y, r);
    ctx.closePath();
  }

  function wrapCanvasText(ctx, text, maxWidth) {
    var words = String(text).split(/\s+/);
    var lines = [];
    var line = "";
    for (var i = 0; i < words.length; i++) {
      var candidate = line ? line + " " + words[i] : words[i];
      if (!line || ctx.measureText(candidate).width <= maxWidth) {
        line = candidate;
      } else {
        lines.push(line);
        line = words[i];
      }
    }
    if (line) lines.push(line);
    return lines;
  }

  function drawSpacedText(ctx, text, x, y, spacing) {
    var cursor = x;
    for (var i = 0; i < text.length; i++) {
      var char = text.charAt(i);
      ctx.fillText(char, cursor, y);
      cursor += ctx.measureText(char).width + spacing;
    }
    return cursor;
  }

  function drawShape(ctx, shape, color, centerX, centerY, radius) {
    ctx.fillStyle = color;
    if (shape === "circle") {
      ctx.beginPath();
      ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
      ctx.fill();
    } else if (shape === "square") {
      var side = radius * 1.86;
      roundRectPath(
        ctx,
        centerX - side / 2,
        centerY - side / 2,
        side,
        side,
        radius * 0.08
      );
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(centerX, centerY - radius * 1.08);
      ctx.lineTo(centerX + radius * 1.04, centerY + radius * 0.9);
      ctx.lineTo(centerX - radius * 1.04, centerY + radius * 0.9);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawLogoOnCanvas(ctx, x, y, size) {
    var radius = size * 0.28;
    roundRectPath(ctx, x, y, size, size, radius);
    ctx.fillStyle = E.PALETTE.ink;
    ctx.fill();
    ctx.save();
    roundRectPath(ctx, x, y, size, size, radius);
    ctx.clip();
    ctx.strokeStyle = "rgba(255,253,247,.13)";
    ctx.lineWidth = 1.5;
    for (var i = 1; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(x + (size / 3) * i, y);
      ctx.lineTo(x + (size / 3) * i, y + size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x, y + (size / 3) * i);
      ctx.lineTo(x + size, y + (size / 3) * i);
      ctx.stroke();
    }
    drawShape(
      ctx,
      "circle",
      E.PALETTE.red,
      x + size * 0.29,
      y + size * 0.29,
      size * 0.125
    );
    drawShape(
      ctx,
      "square",
      E.PALETTE.blue,
      x + size * 0.5,
      y + size * 0.5,
      size * 0.12
    );
    drawShape(
      ctx,
      "triangle",
      E.PALETTE.yellow,
      x + size * 0.73,
      y + size * 0.73,
      size * 0.13
    );
    ctx.restore();
  }

  function drawPatternOnCanvas(ctx, pattern, x, y, size) {
    var scale = size / 300;
    ctx.save();
    roundRectPath(ctx, x, y, size, size, size * 0.09);
    ctx.fillStyle = "#f8f2e6";
    ctx.fill();
    ctx.strokeStyle = E.PALETTE.ink;
    ctx.lineWidth = Math.max(2, 3 * scale);
    ctx.stroke();
    roundRectPath(ctx, x, y, size, size, size * 0.09);
    ctx.clip();
    ctx.strokeStyle = "rgba(23,20,15,.14)";
    ctx.lineWidth = Math.max(1, 2 * scale);
    for (var i = 1; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(x + (size / 3) * i, y);
      ctx.lineTo(x + (size / 3) * i, y + size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x, y + (size / 3) * i);
      ctx.lineTo(x + size, y + (size / 3) * i);
      ctx.stroke();
    }
    for (var row = 0; row < 3; row++) {
      for (var col = 0; col < 3; col++) {
        var cell = pattern[row * 3 + col];
        var centerX = x + (50 + col * 100) * scale;
        var centerY = y + (50 + row * 100) * scale;
        if (cell) {
          drawShape(
            ctx,
            cell.shape,
            E.PALETTE[cell.color],
            centerX,
            centerY,
            cell.shape === "circle" ? 28 * scale : 27 * scale
          );
        } else {
          ctx.fillStyle = "rgba(23,20,15,.13)";
          ctx.beginPath();
          ctx.arc(centerX, centerY, 2.2 * scale, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  function drawCheckMark(ctx, x, y, color) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 10, y + 10);
    ctx.lineTo(x + 28, y - 12);
    ctx.stroke();
  }

  function drawCrossMark(ctx, x, y, color) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 18, y + 18);
    ctx.moveTo(x + 18, y);
    ctx.lineTo(x, y + 18);
    ctx.stroke();
  }

  function buildShareCanvas() {
    var width = 1080;
    var height = 1350;
    var canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    var ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D недоступен");

    var info = E.scoreAnswers(state.answers);
    var perfect = info.correct === info.total;
    var ink = E.PALETTE.ink;
    var paper = E.PALETTE.paper;
    var muted = E.PALETTE.muted;
    var greensoft = "#dff3e8";
    var redsoft = "#fbe1da";

    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = "rgba(23,20,15,.10)";
    for (var dotY = 62; dotY < height; dotY += 30) {
      for (var dotX = 62; dotX < width; dotX += 30) {
        ctx.beginPath();
        ctx.arc(dotX, dotY, 1.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    roundRectPath(ctx, 30, 30, width - 60, height - 60, 44);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 6;
    ctx.stroke();

    drawLogoOnCanvas(ctx, 80, 78, 72);
    ctx.fillStyle = ink;
    ctx.font = '700 46px Georgia, "Times New Roman", serif';
    ctx.fillText("ЭВРИКА", 176, 128);
    ctx.font = '700 17px "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = muted;
    drawSpacedText(ctx, "СКРЫТЫЙ ЗАКОН", 178, 158, 2.2);

    ctx.textAlign = "right";
    ctx.fillStyle = ink;
    ctx.font = '800 23px "Segoe UI", Arial, sans-serif';
    var topBadge =
      state.mode === "training"
        ? "ТРЕНИРОВКА"
        : state.mode === "archive"
          ? "АРХИВ · №" + state.issue
          : "ВЫПУСК №" + state.issue;
    ctx.fillText(topBadge, width - 80, 120);
    ctx.fillStyle = muted;
    ctx.font = '600 20px "Segoe UI", Arial, sans-serif';
    ctx.fillText(
      state.mode === "training"
        ? "случайный закон"
        : formatDateLong(state.dateKey),
      width - 80,
      152
    );
    ctx.textAlign = "left";

    ctx.fillStyle = muted;
    ctx.font = '800 21px "Segoe UI", Arial, sans-serif';
    drawSpacedText(ctx, "РЕЗУЛЬТАТ", 82, 238, 4);

    ctx.fillStyle = ink;
    ctx.font = '700 92px Georgia, "Times New Roman", serif';
    var title = perfect ? "Эврика!" : "Закон раскрыт";
    if (ctx.measureText(title).width > 920) {
      ctx.font = '700 80px Georgia, "Times New Roman", serif';
    }
    ctx.fillText(title, 80, 338);

    ctx.font = '700 150px Georgia, "Times New Roman", serif';
    var scoreText = formatScore(info.score);
    ctx.fillStyle = ink;
    ctx.fillText(scoreText, 80, 510);
    var scoreWidth = ctx.measureText(scoreText).width;
    ctx.font = '600 28px "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = muted;
    ctx.fillText("очков", 80 + scoreWidth + 20, 508);

    ctx.textAlign = "right";
    ctx.fillStyle = muted;
    ctx.font = '800 19px "Segoe UI", Arial, sans-serif';
    drawSpacedTextAtRight(ctx, "ВЕРНЫХ ОТВЕТОВ", width - 80, 450, 2);
    ctx.fillStyle = ink;
    ctx.font = '700 62px Georgia, "Times New Roman", serif';
    ctx.fillText(info.correct + " из " + info.total, width - 80, 520);
    ctx.textAlign = "left";

    var panelX = 80;
    var panelY = 566;
    var panelW = 920;
    var panelH = 224;
    roundRectPath(ctx, panelX + 9, panelY + 9, panelW, panelH, 32);
    ctx.fillStyle = ink;
    ctx.fill();
    roundRectPath(ctx, panelX, panelY, panelW, panelH, 32);
    ctx.fillStyle = "#f5dda0";
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = "#5f4b19";
    ctx.font = '800 20px "Segoe UI", Arial, sans-serif';
    drawSpacedText(ctx, "СКРЫТЫЙ ЗАКОН", panelX + 34, panelY + 45, 2.6);

    var ruleFont = 38;
    var ruleLines;
    do {
      ctx.font = '700 ' + ruleFont + 'px Georgia, "Times New Roman", serif';
      ruleLines = wrapCanvasText(ctx, state.puzzle.rule.text, panelW - 68);
      if (ruleLines.length > 3) ruleFont -= 2;
    } while (ruleLines.length > 3 && ruleFont > 24);
    ctx.fillStyle = ink;
    ruleLines.forEach(function (line, index) {
      ctx.fillText(line, panelX + 34, panelY + 98 + index * (ruleFont + 9));
    });

    ctx.fillStyle = muted;
    ctx.font = '800 18px "Segoe UI", Arial, sans-serif';
    drawSpacedText(ctx, "ВАШИ ОТВЕТЫ", 82, 842, 2.8);
    var blockSize = 62;
    var blockGap = 12;
    var blockTop = 863;
    state.answers.forEach(function (ok, index) {
      var blockX = 80 + index * (blockSize + blockGap);
      roundRectPath(ctx, blockX, blockTop, blockSize, blockSize, 14);
      ctx.fillStyle = ok ? E.PALETTE.green : "#c0392b";
      ctx.fill();
      ctx.strokeStyle = ink;
      ctx.lineWidth = 3;
      ctx.stroke();
      if (ok) {
        drawCheckMark(ctx, blockX + 18, blockTop + 33, "#fffdf7");
      } else {
        drawCrossMark(ctx, blockX + 20, blockTop + 20, "#fffdf7");
      }
    });

    var traced = state.answers.length;
    ctx.textAlign = "right";
    ctx.fillStyle = muted;
    ctx.font = '700 20px "Segoe UI", Arial, sans-serif';
    ctx.fillText("серия из " + traced + " ходов", width - 80, 902);
    ctx.textAlign = "left";

    var observations = revealedItems();
    var examples = [];
    for (var oi = 0; oi < observations.length; oi++) {
      if (observations[oi].label) {
        examples.push({ item: observations[oi], label: "ПОДХОДИТ", color: E.PALETTE.green });
        break;
      }
    }
    for (var ni = 0; ni < observations.length; ni++) {
      if (!observations[ni].label) {
        examples.push({ item: observations[ni], label: "НЕ ПОДХОДИТ", color: "#b43a25" });
        break;
      }
    }

    var exampleTop = 972;
    var exampleSize = 174;
    examples.forEach(function (example, index) {
      var exampleX = 80 + index * 228;
      drawPatternOnCanvas(
        ctx,
        example.item.pattern,
        exampleX,
        exampleTop,
        exampleSize
      );
      ctx.fillStyle = example.color;
      ctx.font = '800 17px "Segoe UI", Arial, sans-serif';
      drawSpacedText(ctx, example.label, exampleX + 2, exampleTop + 208, 1.8);
    });

    ctx.fillStyle = ink;
    ctx.font = '700 43px Georgia, "Times New Roman", serif';
    ctx.fillText("Один закон.", 566, 1035);
    ctx.fillText("Восемь узоров.", 566, 1089);
    ctx.fillStyle = muted;
    ctx.font = '600 25px "Segoe UI", Arial, sans-serif';
    ctx.fillText("Новый — каждый день.", 568, 1142);
    ctx.fillStyle = ink;
    ctx.font = '800 21px "Segoe UI", Arial, sans-serif';
    drawSpacedText(ctx, "ЛОГИКА · ИНТУИЦИЯ · ЭВРИКА", 568, 1195, 1.7);

    ctx.strokeStyle = "rgba(23,20,15,.18)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(80, 1244);
    ctx.lineTo(width - 80, 1244);
    ctx.stroke();
    ctx.fillStyle = muted;
    ctx.font = '600 19px "Segoe UI", Arial, sans-serif';
    ctx.fillText("dimono39.github.io/projects/eureka", 80, 1287);
    ctx.textAlign = "right";
    ctx.fillStyle = ink;
    ctx.font = '800 19px "Segoe UI", Arial, sans-serif';
    ctx.fillText("Играйте бесплатно", width - 80, 1287);
    ctx.textAlign = "left";

    return canvas;
  }

  function drawSpacedTextAtRight(ctx, text, rightX, y, spacing) {
    var total = 0;
    for (var i = 0; i < text.length; i++) {
      total += ctx.measureText(text.charAt(i)).width + (i < text.length - 1 ? spacing : 0);
    }
    drawSpacedText(ctx, text, rightX - total, y, spacing);
  }

  async function downloadShareImage() {
    if (!state.finished) return;
    try {
      var canvas = buildShareCanvas();
      var blob = await new Promise(function (resolve) {
        canvas.toBlob(resolve, "image/png");
      });
      if (!blob) throw new Error("Не удалось собрать PNG");
      var url = URL.createObjectURL(blob);
      var link = document.createElement("a");
      link.href = url;
      link.download =
        "eureka-" +
        (state.mode === "training" ? "training" : state.dateKey) +
        ".png";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(function () {
        URL.revokeObjectURL(url);
      }, 5000);
      toast("Открытка сохраняется в загрузки");
    } catch (error) {
      toast("Не удалось создать открытку");
    }
  }

  function launchConfetti() {
    if (
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    var layer = document.createElement("div");
    layer.className = "confetti-layer";
    layer.setAttribute("aria-hidden", "true");
    var colors = [
      E.PALETTE.red,
      E.PALETTE.blue,
      E.PALETTE.yellow,
      E.PALETTE.green,
      "#fffdf7"
    ];
    for (var i = 0; i < 30; i++) {
      var piece = document.createElement("span");
      var shapeClass = i % 7 === 0 ? " is-triangle" : i % 3 === 0 ? " is-circle" : "";
      piece.className = "confetti-piece" + shapeClass;
      piece.style.setProperty("--x", Math.random() * 100 + "%");
      piece.style.setProperty("--s", 8 + Math.random() * 9 + "px");
      piece.style.setProperty("--c", colors[i % colors.length]);
      piece.style.setProperty("--d", 1.7 + Math.random() * 0.8 + "s");
      piece.style.setProperty("--delay", Math.random() * 0.25 + "s");
      piece.style.setProperty("--dx", (Math.random() * 180 - 90).toFixed(0) + "px");
      piece.style.setProperty("--rot", Math.round(360 + Math.random() * 900) + "deg");
      layer.appendChild(piece);
    }
    document.body.appendChild(layer);
    window.setTimeout(function () {
      layer.remove();
    }, 2600);
  }

  /* ---------------------------------------------------------------------- */
  /* Модальные окна                                                          */
  /* ---------------------------------------------------------------------- */

  function closeButtonHTML() {
    return (
      '<button type="button" class="icon-btn modal-close" data-action="close-modal" aria-label="Закрыть" title="Закрыть">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true">' +
      '<path d="M6 6l12 12M18 6L6 18"></path>' +
      "</svg></button>"
    );
  }

  function openModal(kind, inner, options) {
    options = options || {};
    if (modal) {
      var previous = modal;
      modal = null;
      modalRoot.innerHTML = "";
      if (previous.onClose) previous.onClose();
    }
    var returnFocus =
      options.returnFocus !== undefined
        ? options.returnFocus
        : document.activeElement;
    modal = {
      kind: kind,
      returnFocus: returnFocus,
      onClose: options.onClose || null
    };
    modalRoot.innerHTML =
      '<div class="modal-backdrop" data-backdrop="true">' +
      '<div class="modal ' +
      (options.wide ? "modal--wide " : "") +
      "modal--" +
      kind +
      '" role="dialog" aria-modal="true" aria-labelledby="' +
      (options.labelledBy || "modal-title") +
      '" tabindex="-1">' +
      inner +
      "</div></div>";
    document.body.classList.add("modal-open");
    window.requestAnimationFrame(function () {
      if (!modal) return;
      var target =
        modalRoot.querySelector("[data-autofocus]") ||
        modalRoot.querySelector(".modal-close") ||
        modalRoot.querySelector(".btn");
      if (target) target.focus({ preventScroll: true });
    });
  }

  function closeModal(options) {
    options = options || {};
    if (!modal) return;
    var current = modal;
    modal = null;
    modalRoot.innerHTML = "";
    document.body.classList.remove("modal-open");
    if (current.onClose) current.onClose();
    if (
      options.restoreFocus !== false &&
      current.returnFocus &&
      document.contains(current.returnFocus) &&
      typeof current.returnFocus.focus === "function"
    ) {
      try {
        current.returnFocus.focus({ preventScroll: true });
      } catch (error) {
        /* Элемент могли перерисовать. */
      }
    }
  }

  function openHelp(options) {
    options = options || {};
    var firstRun = !profile.tutorialSeen;
    var html =
      closeButtonHTML() +
      '<p class="eyebrow">Правила</p>' +
      '<h2 class="modal-title" id="modal-title">Как играть</h2>' +
      '<p class="modal-lead">В каждом выпуске спрятан закон — правило, по которому одни узоры подходят, а другие нет. Ваша задача — понять его по примерам.</p>' +
      '<ol class="how-list">' +
      "<li><span class=\"how-num\">1</span><div><h3>Смотрите на наблюдения</h3><p>У каждого узора уже есть вердикт: «подходит» или «не подходит». Это ваши данные для выводов.</p></div></li>" +
      "<li><span class=\"how-num\">2</span><div><h3>Предсказывайте</h3><p>Перед вами новый узор. Решите, подчиняется он скрытому закону или нет. После ответа вы узнаете правду — и получите ещё один факт.</p></div></li>" +
      "<li><span class=\"how-num\">3</span><div><h3>Раскройте закон</h3><p>После восьмого узора закон откроется. Ошибки не отнимают попытки, но сбрасывают серию верных ответов.</p></div></li>" +
      "</ol>" +
      '<div class="help-terms">' +
      '<div class="help-term"><strong>Соседние фигуры</strong><span>те, что имеют общую сторону. Диагональ не считается.</span></div>' +
      '<div class="help-term"><strong>Симметрия расположения</strong><span>пустые клетки отражаются в пустые, занятые — в занятые. Форма и цвет не важны.</span></div>' +
      '<div class="help-term"><strong>Счёт</strong><span>100 очков за верный ответ и ещё +25 за каждый следующий шаг серии.</span></div>' +
      '<div class="help-term"><strong>Один закон на всех</strong><span>у всех игроков в один день одинаковые узоры и закон.</span></div>' +
      "</div>" +
      '<div class="settings-box">' +
      '<label class="switch-row">' +
      '<span class="switch-copy"><strong>Звук</strong><small>Короткие сигналы за ответы и финал.</small></span>' +
      '<span class="switch"><input type="checkbox" data-setting="sound" aria-label="Звук"' +
      (profile.sound ? " checked" : "") +
      '><span class="switch-track"></span></span>' +
      "</label>" +
      '<label class="switch-row">' +
      '<span class="switch-copy"><strong>Узоры на цветах</strong><small>Добавляет штриховку: цвета можно различать без опоры только на оттенок.</small></span>' +
      '<span class="switch"><input type="checkbox" data-setting="textures" aria-label="Штриховка цветов"' +
      (profile.textures ? " checked" : "") +
      '><span class="switch-track"></span></span>' +
      "</label>" +
      "</div>" +
      '<button type="button" class="btn btn-primary btn-wide" data-action="close-modal" data-autofocus>' +
      (firstRun ? "Начать" : "Понятно") +
      "</button>";
    openModal("help", html, {
      wide: true,
      labelledBy: "modal-title",
      onClose: function () {
        if (!profile.tutorialSeen) {
          profile.tutorialSeen = true;
          saveProfile();
        }
      }
    });
  }

  function openStats() {
    var stats = profile.stats;
    var accuracy = percent(stats.dailyCorrect, stats.dailyAnswered);
    var trainingAccuracy = percent(
      stats.trainingCorrect,
      stats.trainingAnswered
    );
    var distribution = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    Object.keys(profile.days).forEach(function (key) {
      var record = profile.days[key];
      if (record && record.finished && Number.isFinite(Number(record.correct))) {
        var correct = Math.max(0, Math.min(8, Math.round(Number(record.correct))));
        distribution[correct]++;
      }
    });
    var maxCount = Math.max.apply(null, distribution.concat([1]));
    var bars = distribution
      .map(function (count, index) {
        var height = count ? Math.max(8, Math.round((count / maxCount) * 100)) : 4;
        return (
          '<div class="dist-col">' +
          '<span class="dist-count">' +
          (count || "") +
          "</span>" +
          '<div class="dist-bar-wrap"><div class="dist-bar' +
          (count ? "" : " is-zero") +
          '" style="height:' +
          height +
          '%"></div></div>' +
          '<span class="dist-label">' +
          index +
          "</span>" +
          "</div>"
        );
      })
      .join("");
    var html =
      closeButtonHTML() +
      '<p class="eyebrow">Прогресс</p>' +
      '<h2 class="modal-title" id="modal-title">Статистика</h2>' +
      '<div class="stat-grid">' +
      '<div class="stat-tile is-accent"><span>Серия дней</span><strong>' +
      activeStreak() +
      "</strong></div>" +
      '<div class="stat-tile"><span>Лучшая серия</span><strong>' +
      stats.maxStreak +
      "</strong></div>" +
      '<div class="stat-tile"><span>Выпусков пройдено</span><strong>' +
      stats.dailyPlayed +
      "</strong></div>" +
      '<div class="stat-tile"><span>Точность</span><strong>' +
      accuracy +
      "%</strong></div>" +
      '<div class="stat-tile"><span>Идеальных выпусков</span><strong>' +
      stats.perfectDays +
      "</strong></div>" +
      '<div class="stat-tile"><span>Верных ответов</span><strong>' +
      stats.dailyCorrect +
      "</strong></div>" +
      "</div>" +
      '<p class="chart-heading">Сколько верных ответов было в выпусках</p>' +
      '<div class="dist-chart" role="img" aria-label="Распределение результатов по числу верных ответов">' +
      bars +
      "</div>" +
      '<p class="stats-note">' +
      (stats.dailyPlayed
        ? "Серия дней считается по ежедневным выпускам. Архив и тренировка на неё не влияют."
        : "Пока пусто. Сегодняшний выпуск уже ждёт.") +
      "<br>Тренировок: " +
      stats.trainingPlayed +
      " · точность " +
      trainingAccuracy +
      "%." +
      "</p>" +
      '<div class="modal-actions">' +
      '<button type="button" class="btn btn-wide" data-action="close-modal" data-autofocus>Закрыть</button>' +
      "</div>";
    openModal("stats", html, {
      labelledBy: "modal-title",
      returnFocus: document.activeElement
    });
  }

  function archiveStatus(key, record) {
    var status = "играть";
    var className = "";
    if (record && record.finished) {
      status = record.correct + "/" + record.total;
      className = "is-done";
    } else if (record && Array.isArray(record.answers) && record.answers.length) {
      status = "продолжить";
      className = "is-partial";
    }
    if (key === state.todayKey) {
      className += " is-current";
      if (record && record.finished) status = "сегодня · " + status;
      else if (record && record.answers && record.answers.length) {
        status = "сегодня · продолжить";
      } else {
        status = "сегодня";
      }
    }
    return { status: status, className: className };
  }

  function openArchive() {
    var rows = "";
    var daysShown = 0;
    for (var offset = 0; offset < 30; offset++) {
      var dayNumber = state.todayDay - offset;
      if (dayNumber < E.EPOCH_DAY) break;
      var key = E.dateKeyFromDayNumber(dayNumber);
      var issue = E.issueForDayNumber(dayNumber);
      var record = profile.days[key];
      var info = archiveStatus(key, record);
      rows +=
        '<button type="button" class="archive-row ' +
        info.className +
        '" data-action="open-day" data-day="' +
        key +
        '">' +
        '<span class="archive-name"><strong>' +
        formatDateCompact(key) +
        "</strong><small>№" +
        issue +
        "</small></span>" +
        '<span class="archive-status">' +
        info.status +
        "</span>" +
        "</button>";
      daysShown++;
    }
    var html =
      closeButtonHTML() +
      '<p class="eyebrow">Библиотека</p>' +
      '<h2 class="modal-title" id="modal-title">Архив выпусков</h2>' +
      '<p class="modal-lead">Пропустили день? Его можно пройти сейчас. Серия дней растёт только за сегодняшний выпуск.</p>' +
      (daysShown
        ? '<div class="archive-list">' + rows + "</div>"
        : '<p class="archive-empty">Архив пока пуст.</p>') +
      '<div class="modal-actions">' +
      '<button type="button" class="btn btn-wide" data-action="close-modal">Закрыть</button>' +
      "</div>";
    openModal("archive", html, {
      labelledBy: "modal-title",
      returnFocus: document.activeElement
    });
  }

  function openResultModal() {
    if (!state.finished) return;
    var info = E.scoreAnswers(state.answers);
    var perfect = info.correct === info.total;
    var html =
      closeButtonHTML() +
      '<p class="eyebrow">' +
      resultEyebrow() +
      "</p>" +
      '<h2 class="modal-title" id="modal-title">' +
      (perfect ? "Эврика!" : "Закон раскрыт") +
      "</h2>" +
      '<div class="modal-score-row">' +
      '<div class="modal-score">' +
      formatScore(info.score) +
      "<small>очков</small></div>" +
      '<div class="modal-score-meta"><strong>' +
      info.correct +
      " из " +
      info.total +
      "</strong>верных ответов · серия " +
      info.maxCombo +
      "</div>" +
      "</div>" +
      '<div class="rule-reveal"><span class="rule-label">Скрытый закон</span><p class="rule-text">' +
      escapeHtml(state.puzzle.rule.text) +
      "</p></div>" +
      traceHTML(state.answers, true) +
      '<div class="modal-actions">' +
      '<button type="button" class="btn btn-primary" data-action="share" data-autofocus>Поделиться</button>' +
      '<button type="button" class="btn" data-action="download">Скачать открытку</button>' +
      '<button type="button" class="btn" data-action="close-modal">Разобрать ходы</button>' +
      "</div>" +
      '<p class="modal-note">' +
      (state.mode === "training"
        ? "Тренировка не влияет на серию дней."
        : state.mode === "archive"
          ? "Архивный выпуск не влияет на серию дней."
          : "Результат сохранён в статистике.") +
      "</p>";
    openModal("result", html, {
      labelledBy: "modal-title",
      returnFocus: gameRoot.querySelector(".result-actions .btn-primary")
    });
  }

  /* ---------------------------------------------------------------------- */
  /* События                                                                 */
  /* ---------------------------------------------------------------------- */

  function goToday() {
    window.location.href = window.location.pathname;
  }

  function goDay(key) {
    window.location.href =
      window.location.pathname + "?day=" + encodeURIComponent(key);
  }

  function goTraining() {
    window.location.href = window.location.pathname + "?train=1";
  }

  function closestFromEvent(event, selector) {
    if (!event.target || !event.target.closest) return null;
    return event.target.closest(selector);
  }

  function handleAction(action, element) {
    switch (action) {
      case "open-help":
        openHelp();
        break;
      case "open-stats":
        openStats();
        break;
      case "open-archive":
        openArchive();
        break;
      case "toggle-sound":
        toggleSound();
        break;
      case "close-modal":
        closeModal();
        break;
      case "go-today":
        goToday();
        break;
      case "start-training":
        goTraining();
        break;
      case "share":
        shareResult();
        break;
      case "download":
        downloadShareImage();
        break;
      case "open-day": {
        var day = element.dataset.day;
        if (!day) break;
        if (state.mode !== "training" && day === state.dateKey) {
          closeModal();
        } else if (day === state.todayKey) {
          goToday();
        } else {
          goDay(day);
        }
        break;
      }
      default:
        break;
    }
  }

  function handleDocumentClick(event) {
    var actionElement = closestFromEvent(event, "[data-action]");
    if (actionElement) {
      handleAction(actionElement.dataset.action, actionElement);
      return;
    }
    if (event.target && event.target.matches && event.target.matches("[data-backdrop]")) {
      closeModal();
      return;
    }
    if (modal) return;
    var choiceElement = closestFromEvent(event, "[data-choice]");
    if (choiceElement) {
      handleChoice(choiceElement.dataset.choice === "yes");
      return;
    }
    if (closestFromEvent(event, "#next-btn")) {
      handleNext();
    }
  }

  function handleDocumentChange(event) {
    var input = closestFromEvent(event, "[data-setting]");
    if (!input) return;
    var setting = input.dataset.setting;
    if (setting === "sound") {
      profile.sound = !!input.checked;
      saveProfile();
      updateSoundUI();
      if (profile.sound) playSound("tap");
      toast(profile.sound ? "Звук включён" : "Звук выключен");
    } else if (setting === "textures") {
      profile.textures = !!input.checked;
      saveProfile();
      renderGame();
      toast(profile.textures ? "Штриховка включена" : "Штриховка выключена");
    }
    syncSettingsUI();
  }

  function trapModalFocus(event) {
    var focusable = Array.prototype.slice.call(
      modalRoot.querySelectorAll(
        'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    ).filter(function (element) {
      return element.getClientRects().length > 0;
    });
    if (!focusable.length) {
      event.preventDefault();
      return;
    }
    var first = focusable[0];
    var last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function handleDocumentKeyDown(event) {
    if (event.key === "Escape" && modal) {
      event.preventDefault();
      closeModal();
      return;
    }
    if (modal) {
      if (event.key === "Tab") trapModalFocus(event);
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (!state.initialized || state.finished) return;

    var interactive =
      event.target && event.target.closest
        ? event.target.closest('button, a, input, select, textarea, [contenteditable="true"]')
        : null;

    if (state.phase === "feedback") {
      if (event.key === "Enter" || event.key === " ") {
        if (!interactive) {
          event.preventDefault();
          handleNext();
        }
      }
      return;
    }

    if (state.phase === "input") {
      var yes =
        event.key === "1" || event.code === "KeyY" || event.key === "ArrowLeft";
      var no =
        event.key === "2" || event.code === "KeyN" || event.key === "ArrowRight";
      if (yes || no) {
        event.preventDefault();
        handleChoice(yes);
      }
    }
  }

  /* ---------------------------------------------------------------------- */
  /* Инициализация                                                           */
  /* ---------------------------------------------------------------------- */

  function initializeState() {
    var now = new Date();
    state.todayDay = E.localDayNumber(now);
    state.todayKey = E.dateKeyFromDayNumber(state.todayDay);
    state.todayIssue = E.issueForDayNumber(state.todayDay);
    if (state.todayIssue < 1) {
      state.todayDay = E.EPOCH_DAY;
      state.todayKey = E.EPOCH_KEY;
      state.todayIssue = 1;
    }

    var invalidDay = false;
    var dayParam = params.get("day");
    var isTraining = params.get("train") === "1" || params.get("mode") === "training";

    if (isTraining) {
      state.mode = "training";
    } else if (dayParam) {
      var dayNumber = E.dayNumberFromKey(dayParam);
      if (
        dayNumber != null &&
        dayNumber >= E.EPOCH_DAY &&
        dayNumber <= state.todayDay
      ) {
        state.dateKey = dayParam;
        state.mode = dayParam === state.todayKey ? "daily" : "archive";
      } else {
        invalidDay = true;
      }
    }

    if (state.mode !== "training") {
      if (!state.dateKey) {
        state.dateKey = state.todayKey;
        state.mode = "daily";
      }
      state.issue = E.issueForDateKey(state.dateKey);
      state.puzzle = E.generateDailyPuzzle(state.dateKey);
      var record = profile.days[state.dateKey];
      var total = state.puzzle.totalRounds;
      if (record && Array.isArray(record.answers)) {
        state.answers = record.answers
          .slice(0, total)
          .map(function (item) {
            return !!item;
          });
        if (state.answers.length >= total) {
          state.phase = "feedback";
          var lastRound = state.puzzle.rounds[total - 1];
          var lastCorrect = state.answers[total - 1];
          state.lastFeedback = {
            guess: lastCorrect ? lastRound.label : !lastRound.label,
            actual: lastRound.label,
            correct: lastCorrect
          };
        }
      }
      if (record && record.finished) {
        state.finished = true;
        state.phase = "done";
        state.lastFeedback = null;
      }
      if (invalidDay) {
        try {
          window.history.replaceState(null, "", window.location.pathname);
        } catch (error) {
          /* history может быть недоступна в file:// */
        }
      }
    } else {
      state.dateKey = null;
      state.issue = null;
      state.puzzle = E.generateTrainingPuzzle();
      state.answers = [];
      state.phase = "input";
    }
    return invalidDay;
  }

  function initialize() {
    var invalidDay = initializeState();
    state.initialized = true;
    renderIssueBar();
    renderGame();
    updateSoundUI();
    updateCountdown();
    window.setInterval(updateCountdown, 1000);

    if (invalidDay) {
      window.setTimeout(function () {
        toast("Такого выпуска нет — открываю сегодняшний.");
      }, 320);
    }

    if (!profile.tutorialSeen) {
      window.setTimeout(function () {
        if (!modal) openHelp({ firstRun: true });
      }, 260);
    }

    if (window.Eureka && params.get("debug") === "1") {
      window.__eureka = {
        state: state,
        getProfile: function () {
          return profile;
        },
        buildShareCanvas: buildShareCanvas,
        finalizeGame: finalizeGame,
        openResultModal: openResultModal
      };
    }
  }

  function registerServiceWorker() {
    if (!("serviceWorker" in navigator)) return;
    if (window.location.protocol !== "https:") return;
    navigator.serviceWorker.register("./sw.js").catch(function () {});
  }

  document.addEventListener("click", handleDocumentClick);
  document.addEventListener("change", handleDocumentChange);
  document.addEventListener("keydown", handleDocumentKeyDown);

  initialize();
  registerServiceWorker();
})();
