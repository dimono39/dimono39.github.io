/* Простая проверка движка без внешних зависимостей: node tests/engine.test.js */
"use strict";

const assert = require("assert");
const E = require("../js/engine.js");

function checkPuzzle(puzzle, options) {
  options = options || {};
  const label = options.label || puzzle.seed;
  assert.ok(puzzle.rule && puzzle.rule.text, label + ": нет текста закона");
  assert.strictEqual(puzzle.facts.length, 2, label + ": должно быть два исходных примера");
  assert.strictEqual(puzzle.facts.filter((item) => item.label).length, 1, label + ": один факт должен быть положительным");
  assert.strictEqual(puzzle.facts.filter((item) => !item.label).length, 1, label + ": один факт должен быть отрицательным");
  assert.strictEqual(puzzle.rounds.length, 8, label + ": должно быть восемь ходов");
  assert.strictEqual(puzzle.rounds.filter((item) => item.label).length, 4, label + ": должно быть четыре положительных хода");
  assert.strictEqual(puzzle.rounds.filter((item) => !item.label).length, 4, label + ": должно быть четыре отрицательных хода");

  const seen = new Set();
  const all = puzzle.facts.concat(puzzle.rounds);
  for (const item of all) {
    assert.strictEqual(item.pattern.length, 9, label + ": узор должен состоять из 9 клеток");
    assert.strictEqual(item.key, E.patternKey(item.pattern), label + ": ключ узора не совпадает");
    assert.ok(!seen.has(item.key), label + ": узор повторяется — " + item.key);
    seen.add(item.key);
    assert.ok(item.pattern.some(Boolean), label + ": пустой узор");
    for (const cell of item.pattern) {
      if (!cell) continue;
      assert.ok(E.SHAPES.includes(cell.shape), label + ": неизвестная форма");
      assert.ok(E.COLORS.includes(cell.color), label + ": неизвестный цвет");
    }
  }

  const rule = E.RULES_BY_ID[puzzle.rule.id];
  assert.ok(rule, label + ": закон отсутствует в каталоге");
  assert.strictEqual(rule.text, puzzle.rule.text, label + ": текст закона разошёлся с каталогом");
  for (const item of all) {
    const actual = E.analyzePattern(item.pattern);
    assert.strictEqual(rule.test(actual), item.label, label + ": метка не соответствует закону");
  }
}

function main() {
  assert.strictEqual(E.EPOCH_KEY, "2026-12-23");
  assert.strictEqual(E.issueForDateKey("2026-12-23"), 1);
  assert.strictEqual(E.issueForDateKey("2026-12-24"), 2);
  assert.strictEqual(E.dateKeyFromDayNumber(E.EPOCH_DAY + 9), "2027-01-01");

  assert.ok(E.RULES.length >= 120, "каталог законов слишком маленький");
  const ids = new Set();
  const texts = new Set();
  const byLevel = { 1: 0, 2: 0, 3: 0 };
  const byFamily = {};
  for (const rule of E.RULES) {
    assert.ok(!ids.has(rule.id), "повторяющийся id закона: " + rule.id);
    ids.add(rule.id);
    assert.ok(!texts.has(rule.text), "повторяющийся текст закона: " + rule.text);
    texts.add(rule.text);
    assert.ok([1, 2, 3].includes(rule.difficulty), "некорректная сложность: " + rule.id);
    assert.ok(typeof rule.test === "function", "нет проверки у закона: " + rule.id);
    byLevel[rule.difficulty]++;
    byFamily[rule.family] = (byFamily[rule.family] || 0) + 1;
  }
  for (const level of [1, 2, 3]) {
    assert.ok(byLevel[level] > 0, "нет законов сложности " + level);
  }
  for (const family of Object.keys(E.FAMILY_WEIGHTS)) {
    assert.ok(byFamily[family] > 0, "нет законов семейства " + family);
  }

  const first = E.generateDailyPuzzle("2026-12-23");
  checkPuzzle(first, { label: "2026-12-23" });
  const second = E.generateDailyPuzzle("2026-12-23");
  assert.deepStrictEqual(
    JSON.parse(JSON.stringify(first)),
    JSON.parse(JSON.stringify(second)),
    "ежедневная задача должна быть детерминированной"
  );

  // Целый год: проверяем, что каждый выпуск собирается и не содержит
  // повторов, а все метки согласованы с законом.
  const usedRules = new Set();
  const usedFamilies = {};
  const usedDifficulties = { 1: 0, 2: 0, 3: 0 };
  const levelFallbacks = [];
  let previousRuleId = null;
  let adjacentRepeats = 0;
  const started = Date.now();
  for (let i = 0; i < 365; i++) {
    const dateKey = E.dateKeyFromDayNumber(E.EPOCH_DAY + i);
    let puzzle;
    try {
      puzzle = E.generateDailyPuzzle(dateKey);
    } catch (error) {
      throw new Error("Не собрался выпуск " + dateKey + ": " + error.message);
    }
    checkPuzzle(puzzle, { label: dateKey });
    usedRules.add(puzzle.rule.id);
    usedFamilies[puzzle.family] = (usedFamilies[puzzle.family] || 0) + 1;
    usedDifficulties[puzzle.difficulty]++;
    if (previousRuleId === puzzle.rule.id) adjacentRepeats++;
    previousRuleId = puzzle.rule.id;
    if (puzzle.difficulty !== E.dailyDifficulty(puzzle.issue)) {
      levelFallbacks.push(dateKey);
    }
  }
  assert.ok(usedRules.size >= 80, "за год используется слишком мало разных законов: " + usedRules.size);
  assert.strictEqual(levelFallbacks.length, 0, "были откаты сложности: " + levelFallbacks.slice(0, 5).join(", "));
  assert.strictEqual(adjacentRepeats, 0, "закон повторяется в соседние дни");

  for (let i = 0; i < 40; i++) {
    const puzzle = E.generateTrainingPuzzle("test-training-" + i);
    checkPuzzle(puzzle, { label: "training-" + i });
  }

  assert.deepStrictEqual(E.scoreAnswers([true, true, true, true, true, true, true, true]), {
    score: 1500,
    correct: 8,
    total: 8,
    maxCombo: 8
  });
  assert.deepStrictEqual(E.scoreAnswers([false, false, false, false, false, false, false, false]), {
    score: 0,
    correct: 0,
    total: 8,
    maxCombo: 0
  });
  assert.deepStrictEqual(E.scoreAnswers([true, false, true, true, false, true]), {
    score: 100 + 100 + 125 + 100,
    correct: 4,
    total: 6,
    maxCombo: 2
  });

  console.log("OK");
  console.log("  законов: " + E.RULES.length);
  console.log("  по сложности: " + JSON.stringify(byLevel));
  console.log("  по семействам: " + JSON.stringify(byFamily));
  console.log("  уникальных законов за год: " + usedRules.size);
  console.log("  семейства за год: " + JSON.stringify(usedFamilies));
  console.log("  сложности за год: " + JSON.stringify(usedDifficulties));
  console.log("  выпуск №1: " + first.rule.text + " (" + first.family + ")");
  console.log("  проверка года: " + (Date.now() - started) + " мс");
}

main();
