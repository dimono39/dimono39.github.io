/*
 * Эврика — движок игры.
 *
 * Здесь нет DOM: только генерация узоров, каталог законов, детерминированные
 * ежедневные задачи и подсчёт очков. Файл работает и в браузере (window.Eureka),
 * и в Node.js (require) — это позволяет прогонять движок тестами.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  root.Eureka = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var VERSION = "eureka-v1";
  var MS_DAY = 86400000;
  var SIZE = 3;
  var CELL_COUNT = 9;
  var EPOCH_KEY = "2026-12-23";
  var ROUNDS_PER_GAME = 8;
  var FACTS_PER_GAME = 2;

  var SHAPES = ["circle", "square", "triangle"];
  var COLORS = ["red", "blue", "yellow"];

  var SHAPE_RU = {
    circle: "круг",
    square: "квадрат",
    triangle: "треугольник"
  };
  var SHAPE_RU_PL = {
    circle: "круги",
    square: "квадраты",
    triangle: "треугольники"
  };
  var SHAPE_RU_GEN_SG = {
    circle: "круга",
    square: "квадрата",
    triangle: "треугольника"
  };
  var SHAPE_RU_GEN_PL = {
    circle: "кругов",
    square: "квадратов",
    triangle: "треугольников"
  };
  var SHAPE_RU_INSTR = {
    circle: "кругом",
    square: "квадратом",
    triangle: "треугольником"
  };

  var COLOR_RU = {
    red: "красный",
    blue: "синий",
    yellow: "жёлтый"
  };
  var COLOR_RU_F = {
    red: "красная",
    blue: "синяя",
    yellow: "жёлтая"
  };
  var COLOR_RU_PL = {
    red: "красные",
    blue: "синие",
    yellow: "жёлтые"
  };
  var COLOR_RU_GEN_PL = {
    red: "красных",
    blue: "синих",
    yellow: "жёлтых"
  };
  var COLOR_RU_GEN_F = {
    red: "красной",
    blue: "синей",
    yellow: "жёлтой"
  };
  var COLOR_RU_INSTR_F = {
    red: "красной",
    blue: "синей",
    yellow: "жёлтой"
  };

  var PALETTE = {
    ink: "#17140f",
    paper: "#f3eee3",
    card: "#fffdf7",
    red: "#df4a32",
    blue: "#2e58d7",
    yellow: "#efb52f",
    green: "#237a5d",
    muted: "#6b6254"
  };

  var CARD_M = ["ноль", "один", "два", "три", "четыре", "пять", "шесть"];
  var CARD_F = ["ноль", "одна", "две", "три", "четыре", "пять", "шесть"];
  var GEN_NUM = ["ноля", "одного", "двух", "трёх", "четырёх", "пяти", "шести"];

  /* ------------------------------------------------------------------ */
  /* Даты и детерминированный случайный поток                            */
  /* ------------------------------------------------------------------ */

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function dateKeyFromDayNumber(dayNumber) {
    var d = new Date(dayNumber * MS_DAY);
    return (
      d.getUTCFullYear() +
      "-" +
      pad2(d.getUTCMonth() + 1) +
      "-" +
      pad2(d.getUTCDate())
    );
  }

  function dayNumberFromKey(key) {
    var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ""));
    if (!match) return null;
    var year = Number(match[1]);
    var month = Number(match[2]);
    var day = Number(match[3]);
    var time = Date.UTC(year, month - 1, day);
    var check = new Date(time);
    if (
      check.getUTCFullYear() !== year ||
      check.getUTCMonth() !== month - 1 ||
      check.getUTCDate() !== day
    ) {
      return null;
    }
    return Math.floor(time / MS_DAY);
  }

  function localDayNumber(date) {
    var d = date || new Date();
    return Math.floor(
      Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / MS_DAY
    );
  }

  function localDateKey(date) {
    return dateKeyFromDayNumber(localDayNumber(date));
  }

  var EPOCH_DAY = dayNumberFromKey(EPOCH_KEY);

  function issueForDayNumber(dayNumber) {
    return dayNumber - EPOCH_DAY + 1;
  }

  function hashString(text) {
    var h = 2166136261;
    var str = String(text);
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function rngFor(seed) {
    return mulberry32(hashString(seed));
  }

  function randInt(rng, n) {
    return Math.floor(rng() * n);
  }

  function shuffle(items, rng) {
    for (var i = items.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var tmp = items[i];
      items[i] = items[j];
      items[j] = tmp;
    }
    return items;
  }

  function weightedChoice(rng, options) {
    var total = 0;
    for (var i = 0; i < options.length; i++) total += options[i][1];
    var ticket = rng() * total;
    for (var j = 0; j < options.length; j++) {
      ticket -= options[j][1];
      if (ticket <= 0) return options[j][0];
    }
    return options[options.length - 1][0];
  }

  /* ------------------------------------------------------------------ */
  /* Узоры                                                               */
  /* ------------------------------------------------------------------ */

  function idx(row, col) {
    return row * SIZE + col;
  }

  var NEIGHBORS = [];
  var NEIGHBOR_PAIRS = [];
  (function buildTopology() {
    for (var i = 0; i < CELL_COUNT; i++) NEIGHBORS.push([]);
    for (var r = 0; r < SIZE; r++) {
      for (var c = 0; c < SIZE; c++) {
        var a = idx(r, c);
        if (c < SIZE - 1) {
          var right = idx(r, c + 1);
          NEIGHBORS[a].push(right);
          NEIGHBORS[right].push(a);
          NEIGHBOR_PAIRS.push([a, right]);
        }
        if (r < SIZE - 1) {
          var down = idx(r + 1, c);
          NEIGHBORS[a].push(down);
          NEIGHBORS[down].push(a);
          NEIGHBOR_PAIRS.push([a, down]);
        }
      }
    }
  })();

  function emptyPattern() {
    return new Array(CELL_COUNT).fill(null);
  }

  function makeCell(shape, color) {
    return { shape: shape, color: color };
  }

  function randomPattern(rng) {
    var amount = weightedChoice(rng, [
      [2, 1],
      [3, 2],
      [4, 2],
      [5, 2],
      [6, 2]
    ]);
    var positions = shuffle(
      [0, 1, 2, 3, 4, 5, 6, 7, 8],
      rng
    ).slice(0, amount);
    var pattern = emptyPattern();
    for (var i = 0; i < positions.length; i++) {
      pattern[positions[i]] = makeCell(
        SHAPES[randInt(rng, SHAPES.length)],
        COLORS[randInt(rng, COLORS.length)]
      );
    }
    return pattern;
  }

  function patternKey(pattern) {
    var result = "";
    for (var i = 0; i < CELL_COUNT; i++) {
      var cell = pattern[i];
      result += cell ? cell.shape.charAt(0) + cell.color.charAt(0) : ".";
    }
    return result;
  }

  function describePattern(pattern) {
    var rowNames = ["Верхний ряд", "Средний ряд", "Нижний ряд"];
    var parts = [];
    for (var r = 0; r < SIZE; r++) {
      var cells = [];
      for (var c = 0; c < SIZE; c++) {
        var cell = pattern[idx(r, c)];
        cells.push(
          cell
            ? COLOR_RU[cell.color] + " " + SHAPE_RU[cell.shape]
            : "пусто"
        );
      }
      parts.push(rowNames[r] + ": " + cells.join(", "));
    }
    return "Узор. " + parts.join(". ") + ".";
  }

  function pairKey(a, b) {
    return a < b ? a + "|" + b : b + "|" + a;
  }

  /*
   * Анализ узора один раз: законы дальше работают с готовыми признаками.
   * Это заметно ускоряет перебор каталога при генерации задачи.
   */
  function analyzePattern(pattern) {
    var occupied = [];
    var rows = [0, 0, 0];
    var cols = [0, 0, 0];
    var shapeCount = { circle: 0, square: 0, triangle: 0 };
    var colorCount = { red: 0, blue: 0, yellow: 0 };
    var shapeColorCount = {
      circle: { red: 0, blue: 0, yellow: 0 },
      square: { red: 0, blue: 0, yellow: 0 },
      triangle: { red: 0, blue: 0, yellow: 0 }
    };
    var distinctColors = new Set();
    var distinctShapes = new Set();
    var cornersOccupied = 0;
    var cornerHasShape = { circle: false, square: false, triangle: false };
    var cornerHasColor = { red: false, blue: false, yellow: false };

    for (var i = 0; i < CELL_COUNT; i++) {
      var cell = pattern[i];
      if (!cell) continue;
      var r = Math.floor(i / SIZE);
      var c = i % SIZE;
      occupied.push(i);
      rows[r]++;
      cols[c]++;
      shapeCount[cell.shape]++;
      colorCount[cell.color]++;
      shapeColorCount[cell.shape][cell.color]++;
      distinctColors.add(cell.color);
      distinctShapes.add(cell.shape);
    }

    var cornerIndices = [0, 2, 6, 8];
    for (var ci = 0; ci < cornerIndices.length; ci++) {
      var cornerCell = pattern[cornerIndices[ci]];
      if (cornerCell) {
        cornersOccupied++;
        cornerHasShape[cornerCell.shape] = true;
        cornerHasColor[cornerCell.color] = true;
      }
    }

    var adjacentSameColor = 0;
    var adjacentSameShape = 0;
    var adjacentDifferentColor = 0;
    var adjacentDifferentShape = 0;
    var adjacentAny = 0;
    var adjacentColorPairs = new Set();
    var adjacentShapePairs = new Set();
    for (var pi = 0; pi < NEIGHBOR_PAIRS.length; pi++) {
      var a = pattern[NEIGHBOR_PAIRS[pi][0]];
      var b = pattern[NEIGHBOR_PAIRS[pi][1]];
      if (!a || !b) continue;
      adjacentAny++;
      if (a.color === b.color) adjacentSameColor++;
      else adjacentDifferentColor++;
      if (a.shape === b.shape) adjacentSameShape++;
      else adjacentDifferentShape++;
      adjacentColorPairs.add(pairKey(a.color, b.color));
      adjacentShapePairs.add(pairKey(a.shape, b.shape));
    }

    var isolated = 0;
    for (var oi = 0; oi < occupied.length; oi++) {
      var cellIndex = occupied[oi];
      var hasNeighbour = false;
      for (var ni = 0; ni < NEIGHBORS[cellIndex].length; ni++) {
        if (pattern[NEIGHBORS[cellIndex][ni]]) {
          hasNeighbour = true;
          break;
        }
      }
      if (!hasNeighbour) isolated++;
    }

    var connected = false;
    if (occupied.length > 0) {
      var seen = new Set([occupied[0]]);
      var queue = [occupied[0]];
      while (queue.length) {
        var current = queue.shift();
        for (var q = 0; q < NEIGHBORS[current].length; q++) {
          var next = NEIGHBORS[current][q];
          if (pattern[next] && !seen.has(next)) {
            seen.add(next);
            queue.push(next);
          }
        }
      }
      connected = seen.size === occupied.length;
    }

    function occupiedAt(r, c) {
      return !!pattern[idx(r, c)];
    }

    var symmetricVertical = true;
    var symmetricHorizontal = true;
    var symmetricMainDiagonal = true;
    var symmetricAntiDiagonal = true;
    for (var sr = 0; sr < SIZE; sr++) {
      for (var sc = 0; sc < SIZE; sc++) {
        if (occupiedAt(sr, sc) !== occupiedAt(sr, SIZE - 1 - sc)) {
          symmetricVertical = false;
        }
        if (occupiedAt(sr, sc) !== occupiedAt(SIZE - 1 - sr, sc)) {
          symmetricHorizontal = false;
        }
        if (occupiedAt(sr, sc) !== occupiedAt(sc, sr)) {
          symmetricMainDiagonal = false;
        }
        if (
          occupiedAt(sr, sc) !==
          occupiedAt(SIZE - 1 - sc, SIZE - 1 - sr)
        ) {
          symmetricAntiDiagonal = false;
        }
      }
    }

    var mainDiagonalEmpty =
      !pattern[0] && !pattern[4] && !pattern[8];
    var antiDiagonalEmpty =
      !pattern[2] && !pattern[4] && !pattern[6];
    var center = pattern[4] || null;

    return {
      pattern: pattern,
      occupied: occupied,
      total: occupied.length,
      rows: rows,
      cols: cols,
      shapeCount: shapeCount,
      colorCount: colorCount,
      shapeColorCount: shapeColorCount,
      distinctColors: distinctColors,
      distinctShapes: distinctShapes,
      distinctColorCount: distinctColors.size,
      distinctShapeCount: distinctShapes.size,
      cornersOccupied: cornersOccupied,
      cornerHasShape: cornerHasShape,
      cornerHasColor: cornerHasColor,
      center: center,
      centerOccupied: !!center,
      mainDiagonalEmpty: mainDiagonalEmpty,
      antiDiagonalEmpty: antiDiagonalEmpty,
      adjacentSameColor: adjacentSameColor,
      adjacentSameShape: adjacentSameShape,
      adjacentDifferentColor: adjacentDifferentColor,
      adjacentDifferentShape: adjacentDifferentShape,
      adjacentAny: adjacentAny,
      adjacentColorPairs: adjacentColorPairs,
      adjacentShapePairs: adjacentShapePairs,
      isolated: isolated,
      connected: connected,
      allSameColor: occupied.length > 0 && distinctColors.size === 1,
      allSameShape: occupied.length > 0 && distinctShapes.size === 1,
      allDifferentColors:
        occupied.length > 0 && distinctColors.size === occupied.length,
      allDifferentShapes:
        occupied.length > 0 && distinctShapes.size === occupied.length,
      symmetricVertical: symmetricVertical,
      symmetricHorizontal: symmetricHorizontal,
      symmetricMainDiagonal: symmetricMainDiagonal,
      symmetricAntiDiagonal: symmetricAntiDiagonal
    };
  }

  function shapeIsMonochromatic(features, shape) {
    var counts = features.shapeColorCount[shape];
    var present = 0;
    for (var i = 0; i < COLORS.length; i++) {
      if (counts[COLORS[i]] > 0) present++;
    }
    return present === 1;
  }

  function allShapeAreColor(features, shape, color) {
    return (
      features.shapeCount[shape] > 0 &&
      features.shapeColorCount[shape][color] === features.shapeCount[shape]
    );
  }

  function hasShapeColor(features, shape, color) {
    return features.shapeColorCount[shape][color] > 0;
  }

  /* ------------------------------------------------------------------ */
  /* Каталог законов                                                     */
  /* ------------------------------------------------------------------ */

  var RULES = [];

  function addRule(id, text, difficulty, family, test) {
    RULES.push({
      id: id,
      text: text,
      difficulty: difficulty,
      family: family,
      test: test
    });
  }

  /* --- Количество фигур и цветов ------------------------------------ */

  SHAPES.forEach(function (shape) {
    [1, 2, 3].forEach(function (n) {
      var noun = n === 1 ? SHAPE_RU[shape] : SHAPE_RU_GEN_SG[shape];
      var word = n === 1 ? "один" : CARD_M[n];
      addRule(
        "shape-count:" + shape + ":eq:" + n,
        "В узоре ровно " + word + " " + noun + ".",
        1,
        "count",
        function (f) {
          return f.shapeCount[shape] === n;
        }
      );
    });
    addRule(
      "shape-count:" + shape + ":max:2",
      "В узоре не больше двух " + SHAPE_RU_GEN_PL[shape] + ".",
      1,
      "count",
      function (f) {
        return f.shapeCount[shape] <= 2;
      }
    );
    addRule(
      "shape-count:" + shape + ":min:2",
      "В узоре не меньше двух " + SHAPE_RU_GEN_PL[shape] + ".",
      1,
      "count",
      function (f) {
        return f.shapeCount[shape] >= 2;
      }
    );
    addRule(
      "shape-count:" + shape + ":none",
      "В узоре нет " + SHAPE_RU_GEN_PL[shape] + ".",
      1,
      "count",
      function (f) {
        return f.shapeCount[shape] === 0;
      }
    );
  });

  COLORS.forEach(function (color) {
    [1, 2, 3].forEach(function (n) {
      var text;
      if (n === 1) {
        text =
          "В узоре ровно одна " + COLOR_RU_F[color] + " фигура.";
      } else {
        text =
          "В узоре ровно " +
          CARD_F[n] +
          " " +
          COLOR_RU_PL[color] +
          " фигуры.";
      }
      addRule(
        "color-count:" + color + ":eq:" + n,
        text,
        1,
        "count",
        function (f) {
          return f.colorCount[color] === n;
        }
      );
    });
    addRule(
      "color-count:" + color + ":max:1",
      "В узоре не больше одной " + COLOR_RU_GEN_F[color] + " фигуры.",
      1,
      "count",
      function (f) {
        return f.colorCount[color] <= 1;
      }
    );
    addRule(
      "color-count:" + color + ":min:2",
      "В узоре не меньше двух " + COLOR_RU_GEN_PL[color] + " фигур.",
      1,
      "count",
      function (f) {
        return f.colorCount[color] >= 2;
      }
    );
    addRule(
      "color-count:" + color + ":none",
      "В узоре нет " + COLOR_RU_GEN_PL[color] + " фигур.",
      1,
      "count",
      function (f) {
        return f.colorCount[color] === 0;
      }
    );
  });

  /* --- Конкретные сочетания формы и цвета ---------------------------- */

  SHAPES.forEach(function (shape) {
    COLORS.forEach(function (color) {
      addRule(
        "combo:" + shape + ":" + color + ":exists",
        "Есть хотя бы один " + COLOR_RU[color] + " " + SHAPE_RU[shape] + ".",
        1,
        "combo",
        function (f) {
          return hasShapeColor(f, shape, color);
        }
      );
      addRule(
        "combo:" + shape + ":" + color + ":absent",
        "В узоре нет " + COLOR_RU_GEN_PL[color] + " " + SHAPE_RU_GEN_PL[shape] + ".",
        2,
        "combo",
        function (f) {
          return !hasShapeColor(f, shape, color);
        }
      );
      addRule(
        "combo:" + shape + ":" + color + ":all",
        "Есть хотя бы один " +
          SHAPE_RU[shape] +
          ", и все " +
          SHAPE_RU_PL[shape] +
          " " +
          COLOR_RU_PL[color] +
          ".",
        3,
        "combo",
        function (f) {
          return allShapeAreColor(f, shape, color);
        }
      );
    });
  });

  /* --- Позиция ------------------------------------------------------- */

  addRule(
    "position:center:empty",
    "Центр пуст.",
    1,
    "position",
    function (f) {
      return !f.centerOccupied;
    }
  );
  addRule(
    "position:center:occupied",
    "Центр занят.",
    1,
    "position",
    function (f) {
      return f.centerOccupied;
    }
  );
  SHAPES.forEach(function (shape) {
    addRule(
      "position:center:shape:" + shape,
      "В центре " + SHAPE_RU[shape] + ".",
      1,
      "position",
      function (f) {
        return !!f.center && f.center.shape === shape;
      }
    );
  });
  COLORS.forEach(function (color) {
    addRule(
      "position:center:color:" + color,
      "В центре " + COLOR_RU_F[color] + " фигура.",
      1,
      "position",
      function (f) {
        return !!f.center && f.center.color === color;
      }
    );
  });

  addRule(
    "position:corners:empty",
    "Все углы пусты.",
    2,
    "position",
    function (f) {
      return f.cornersOccupied === 0;
    }
  );
  addRule(
    "position:corners:occupied",
    "Все углы заняты.",
    2,
    "position",
    function (f) {
      return f.cornersOccupied === 4;
    }
  );
  addRule(
    "position:corners:two",
    "В углах ровно две фигуры.",
    2,
    "position",
    function (f) {
      return f.cornersOccupied === 2;
    }
  );
  SHAPES.forEach(function (shape) {
    addRule(
      "position:corners:shape:" + shape,
      "В углах есть " + SHAPE_RU[shape] + ".",
      2,
      "position",
      function (f) {
        return f.cornerHasShape[shape];
      }
    );
  });
  COLORS.forEach(function (color) {
    addRule(
      "position:corners:color:" + color,
      "В углах есть " + COLOR_RU_F[color] + " фигура.",
      2,
      "position",
      function (f) {
        return f.cornerHasColor[color];
      }
    );
  });

  addRule(
    "position:top-row:empty",
    "Верхний ряд пуст.",
    1,
    "position",
    function (f) {
      return f.rows[0] === 0;
    }
  );
  addRule(
    "position:bottom-row:empty",
    "Нижний ряд пуст.",
    1,
    "position",
    function (f) {
      return f.rows[2] === 0;
    }
  );
  addRule(
    "position:left-col:empty",
    "Левый столбец пуст.",
    1,
    "position",
    function (f) {
      return f.cols[0] === 0;
    }
  );
  addRule(
    "position:right-col:empty",
    "Правый столбец пуст.",
    1,
    "position",
    function (f) {
      return f.cols[2] === 0;
    }
  );
  addRule(
    "position:top-row:full",
    "Верхний ряд заполнен полностью.",
    2,
    "position",
    function (f) {
      return f.rows[0] === 3;
    }
  );
  addRule(
    "position:bottom-row:full",
    "Нижний ряд заполнен полностью.",
    2,
    "position",
    function (f) {
      return f.rows[2] === 3;
    }
  );
  addRule(
    "position:left-col:full",
    "Левый столбец заполнен полностью.",
    2,
    "position",
    function (f) {
      return f.cols[0] === 3;
    }
  );
  addRule(
    "position:right-col:full",
    "Правый столбец заполнен полностью.",
    2,
    "position",
    function (f) {
      return f.cols[2] === 3;
    }
  );
  addRule(
    "position:every-row",
    "В каждом ряду есть хотя бы одна фигура.",
    2,
    "position",
    function (f) {
      return f.rows[0] > 0 && f.rows[1] > 0 && f.rows[2] > 0;
    }
  );
  addRule(
    "position:every-col",
    "В каждом столбце есть хотя бы одна фигура.",
    2,
    "position",
    function (f) {
      return f.cols[0] > 0 && f.cols[1] > 0 && f.cols[2] > 0;
    }
  );
  addRule(
    "position:some-empty-row",
    "Есть пустой ряд.",
    2,
    "position",
    function (f) {
      return f.rows[0] === 0 || f.rows[1] === 0 || f.rows[2] === 0;
    }
  );
  addRule(
    "position:some-empty-col",
    "Есть пустой столбец.",
    2,
    "position",
    function (f) {
      return f.cols[0] === 0 || f.cols[1] === 0 || f.cols[2] === 0;
    }
  );
  addRule(
    "position:main-diagonal:empty",
    "На главной диагонали нет фигур.",
    2,
    "position",
    function (f) {
      return f.mainDiagonalEmpty;
    }
  );
  addRule(
    "position:anti-diagonal:empty",
    "На побочной диагонали нет фигур.",
    2,
    "position",
    function (f) {
      return f.antiDiagonalEmpty;
    }
  );

  /* --- Сравнения ----------------------------------------------------- */

  [
    [SHAPES[0], SHAPES[1]],
    [SHAPES[0], SHAPES[2]],
    [SHAPES[1], SHAPES[2]]
  ].forEach(function (pair) {
    var a = pair[0];
    var b = pair[1];
    var genA = SHAPE_RU_GEN_PL[a];
    var genB = SHAPE_RU_GEN_PL[b];
    addRule(
      "compare:" + a + ":" + b + ":gt",
      genA.charAt(0).toUpperCase() +
        genA.slice(1) +
        " больше, чем " +
        genB +
        ".",
      2,
      "compare",
      function (f) {
        return f.shapeCount[a] > f.shapeCount[b];
      }
    );
    addRule(
      "compare:" + a + ":" + b + ":lt",
      genA.charAt(0).toUpperCase() +
        genA.slice(1) +
        " меньше, чем " +
        genB +
        ".",
      2,
      "compare",
      function (f) {
        return f.shapeCount[a] < f.shapeCount[b];
      }
    );
    addRule(
      "compare:" + a + ":" + b + ":eq",
      genA.charAt(0).toUpperCase() +
        genA.slice(1) +
        " столько же, сколько " +
        genB +
        ".",
      2,
      "compare",
      function (f) {
        return f.shapeCount[a] === f.shapeCount[b];
      }
    );
  });

  [
    [COLORS[0], COLORS[1]],
    [COLORS[0], COLORS[2]],
    [COLORS[1], COLORS[2]]
  ].forEach(function (pair) {
    var a = pair[0];
    var b = pair[1];
    var genA = COLOR_RU_GEN_PL[a];
    var genB = COLOR_RU_GEN_PL[b];
    addRule(
      "compare-color:" + a + ":" + b + ":gt",
      genA.charAt(0).toUpperCase() +
        genA.slice(1) +
        " фигур больше, чем " +
        genB +
        ".",
      2,
      "compare",
      function (f) {
        return f.colorCount[a] > f.colorCount[b];
      }
    );
    addRule(
      "compare-color:" + a + ":" + b + ":lt",
      genA.charAt(0).toUpperCase() +
        genA.slice(1) +
        " фигур меньше, чем " +
        genB +
        ".",
      2,
      "compare",
      function (f) {
        return f.colorCount[a] < f.colorCount[b];
      }
    );
    addRule(
      "compare-color:" + a + ":" + b + ":eq",
      genA.charAt(0).toUpperCase() +
        genA.slice(1) +
        " фигур столько же, сколько " +
        genB +
        ".",
      2,
      "compare",
      function (f) {
        return f.colorCount[a] === f.colorCount[b];
      }
    );
  });

  addRule(
    "compare-position:rows:gt",
    "В верхнем ряду больше фигур, чем в нижнем.",
    2,
    "compare",
    function (f) {
      return f.rows[0] > f.rows[2];
    }
  );
  addRule(
    "compare-position:rows:eq",
    "В верхнем ряду столько же фигур, сколько в нижнем.",
    2,
    "compare",
    function (f) {
      return f.rows[0] === f.rows[2];
    }
  );
  addRule(
    "compare-position:cols:gt",
    "В левом столбце больше фигур, чем в правом.",
    2,
    "compare",
    function (f) {
      return f.cols[0] > f.cols[2];
    }
  );
  addRule(
    "compare-position:cols:eq",
    "В левом столбце столько же фигур, сколько в правом.",
    2,
    "compare",
    function (f) {
      return f.cols[0] === f.cols[2];
    }
  );

  /* --- Соседство ----------------------------------------------------- */

  addRule(
    "adjacency:same-color:yes",
    "Есть соседние фигуры одного цвета.",
    2,
    "adjacency",
    function (f) {
      return f.adjacentSameColor > 0;
    }
  );
  addRule(
    "adjacency:same-color:no",
    "Нет соседних фигур одного цвета.",
    2,
    "adjacency",
    function (f) {
      return f.adjacentSameColor === 0;
    }
  );
  addRule(
    "adjacency:same-shape:yes",
    "Есть соседние фигуры одной формы.",
    2,
    "adjacency",
    function (f) {
      return f.adjacentSameShape > 0;
    }
  );
  addRule(
    "adjacency:same-shape:no",
    "Нет соседних фигур одной формы.",
    2,
    "adjacency",
    function (f) {
      return f.adjacentSameShape === 0;
    }
  );

  [
    [COLORS[0], COLORS[1]],
    [COLORS[0], COLORS[2]],
    [COLORS[1], COLORS[2]]
  ].forEach(function (pair) {
    var a = pair[0];
    var b = pair[1];
    var key = pairKey(a, b);
    var name =
      COLOR_RU_F[a] + " фигура рядом с " + COLOR_RU_INSTR_F[b] + ".";
    addRule(
      "adjacency:colors:" + a + ":" + b + ":yes",
      "Есть " + name,
      2,
      "adjacency",
      function (f) {
        return f.adjacentColorPairs.has(key);
      }
    );
    addRule(
      "adjacency:colors:" + a + ":" + b + ":no",
      "Нет " +
        COLOR_RU_GEN_F[a] +
        " фигуры рядом с " +
        COLOR_RU_INSTR_F[b] +
        ".",
      2,
      "adjacency",
      function (f) {
        return !f.adjacentColorPairs.has(key);
      }
    );
  });

  [
    [SHAPES[0], SHAPES[1]],
    [SHAPES[0], SHAPES[2]],
    [SHAPES[1], SHAPES[2]]
  ].forEach(function (pair) {
    var a = pair[0];
    var b = pair[1];
    var key = pairKey(a, b);
    addRule(
      "adjacency:shapes:" + a + ":" + b + ":yes",
      "Есть " + SHAPE_RU[a] + " рядом с " + SHAPE_RU_INSTR[b] + ".",
      2,
      "adjacency",
      function (f) {
        return f.adjacentShapePairs.has(key);
      }
    );
    addRule(
      "adjacency:shapes:" + a + ":" + b + ":no",
      "Нет " + SHAPE_RU_GEN_SG[a] + " рядом с " + SHAPE_RU_INSTR[b] + ".",
      2,
      "adjacency",
      function (f) {
        return !f.adjacentShapePairs.has(key);
      }
    );
  });

  addRule(
    "adjacency:isolated:yes",
    "Есть одинокая фигура.",
    2,
    "adjacency",
    function (f) {
      return f.isolated > 0;
    }
  );
  addRule(
    "adjacency:none",
    "Нет соседних фигур.",
    2,
    "adjacency",
    function (f) {
      return f.adjacentAny === 0;
    }
  );
  addRule(
    "adjacency:connected",
    "Все фигуры образуют одну связную группу.",
    3,
    "adjacency",
    function (f) {
      return f.connected;
    }
  );

  /* --- Строение узора ------------------------------------------------ */

  addRule(
    "structure:symmetry:vertical",
    "Расположение фигур симметрично относительно вертикальной оси.",
    2,
    "structure",
    function (f) {
      return f.symmetricVertical;
    }
  );
  addRule(
    "structure:symmetry:horizontal",
    "Расположение фигур симметрично относительно горизонтальной оси.",
    2,
    "structure",
    function (f) {
      return f.symmetricHorizontal;
    }
  );
  addRule(
    "structure:symmetry:main-diagonal",
    "Расположение фигур симметрично относительно главной диагонали.",
    3,
    "structure",
    function (f) {
      return f.symmetricMainDiagonal;
    }
  );
  addRule(
    "structure:symmetry:anti-diagonal",
    "Расположение фигур симметрично относительно побочной диагонали.",
    3,
    "structure",
    function (f) {
      return f.symmetricAntiDiagonal;
    }
  );
  addRule(
    "structure:all-same-color",
    "Все фигуры одного цвета.",
    2,
    "structure",
    function (f) {
      return f.allSameColor;
    }
  );
  addRule(
    "structure:all-same-shape",
    "Все фигуры одной формы.",
    2,
    "structure",
    function (f) {
      return f.allSameShape;
    }
  );
  addRule(
    "structure:all-different-colors",
    "Все фигуры разного цвета.",
    3,
    "structure",
    function (f) {
      return f.allDifferentColors;
    }
  );
  addRule(
    "structure:all-different-shapes",
    "Все фигуры разной формы.",
    3,
    "structure",
    function (f) {
      return f.allDifferentShapes;
    }
  );
  addRule(
    "structure:two-colors",
    "В узоре ровно два цвета.",
    2,
    "structure",
    function (f) {
      return f.distinctColorCount === 2;
    }
  );
  addRule(
    "structure:all-three-colors",
    "В узоре есть все три цвета.",
    2,
    "structure",
    function (f) {
      return f.distinctColorCount === 3;
    }
  );
  addRule(
    "structure:all-three-shapes",
    "В узоре есть все три формы.",
    2,
    "structure",
    function (f) {
      return f.distinctShapeCount === 3;
    }
  );
  addRule(
    "structure:total:eq:3",
    "В узоре ровно три фигуры.",
    1,
    "structure",
    function (f) {
      return f.total === 3;
    }
  );
  addRule(
    "structure:total:eq:4",
    "В узоре ровно четыре фигуры.",
    1,
    "structure",
    function (f) {
      return f.total === 4;
    }
  );
  addRule(
    "structure:total:max:4",
    "В узоре не больше четырёх фигур.",
    1,
    "structure",
    function (f) {
      return f.total <= 4;
    }
  );
  addRule(
    "structure:total:min:5",
    "В узоре не меньше пяти фигур.",
    2,
    "structure",
    function (f) {
      return f.total >= 5;
    }
  );
  addRule(
    "structure:total:eq:5",
    "В узоре ровно пять фигур.",
    2,
    "structure",
    function (f) {
      return f.total === 5;
    }
  );

  /* --- Составные законы ---------------------------------------------- */

  addRule(
    "compound:center-corners",
    "Центр занят, и все углы пусты.",
    3,
    "compound",
    function (f) {
      return f.centerOccupied && f.cornersOccupied === 0;
    }
  );
  [
    ["circle", "square", "Есть и круг, и квадрат."],
    ["circle", "triangle", "Есть и круг, и треугольник."],
    ["square", "triangle", "Есть и квадрат, и треугольник."]
  ].forEach(function (item) {
    addRule(
      "compound:have:" + item[0] + ":" + item[1],
      item[2],
      3,
      "compound",
      function (f) {
        return (
          f.shapeCount[item[0]] > 0 && f.shapeCount[item[1]] > 0
        );
      }
    );
  });
  [
    ["circle", "square", "Нет ни кругов, ни квадратов."],
    ["circle", "triangle", "Нет ни кругов, ни треугольников."],
    ["square", "triangle", "Нет ни квадратов, ни треугольников."]
  ].forEach(function (item) {
    addRule(
      "compound:neither:" + item[0] + ":" + item[1],
      item[2],
      3,
      "compound",
      function (f) {
        return (
          f.shapeCount[item[0]] === 0 && f.shapeCount[item[1]] === 0
        );
      }
    );
  });
  addRule(
    "compound:red-circle-no-blue-square",
    "Есть красный круг, и нет синих квадратов.",
    3,
    "compound",
    function (f) {
      return (
        hasShapeColor(f, "circle", "red") &&
        !hasShapeColor(f, "square", "blue")
      );
    }
  );
  addRule(
    "compound:two-colors-yellow",
    "В узоре ровно два цвета, и один из них — жёлтый.",
    3,
    "compound",
    function (f) {
      return f.distinctColorCount === 2 && f.colorCount.yellow > 0;
    }
  );
  addRule(
    "compound:red-more-blue-and-yellow",
    "Красных фигур больше, чем синих, и есть жёлтая фигура.",
    3,
    "compound",
    function (f) {
      return (
        f.colorCount.red > f.colorCount.blue && f.colorCount.yellow > 0
      );
    }
  );
  addRule(
    "compound:adjacent-color-and-shape",
    "Есть соседние фигуры одного цвета, и есть соседние фигуры одной формы.",
    3,
    "compound",
    function (f) {
      return f.adjacentSameColor > 0 && f.adjacentSameShape > 0;
    }
  );
  addRule(
    "compound:adjacent-diff-color-no-same-shape",
    "Есть соседние фигуры разных цветов, и нет соседних фигур одной формы.",
    3,
    "compound",
    function (f) {
      return f.adjacentDifferentColor > 0 && f.adjacentSameShape === 0;
    }
  );
  addRule(
    "compound:all-same-color-no-yellow",
    "Все фигуры одного цвета, и жёлтых среди них нет.",
    3,
    "compound",
    function (f) {
      return f.allSameColor && f.colorCount.yellow === 0;
    }
  );
  addRule(
    "compound:all-same-shape-has-red",
    "Все фигуры одной формы, и среди них есть красная.",
    3,
    "compound",
    function (f) {
      return f.allSameShape && f.colorCount.red > 0;
    }
  );
  addRule(
    "compound:all-different-colors-three",
    "Все фигуры разного цвета, и их ровно три.",
    3,
    "compound",
    function (f) {
      return f.allDifferentColors && f.total === 3;
    }
  );
  addRule(
    "compound:all-different-shapes-three",
    "Все фигуры разной формы, и их ровно три.",
    3,
    "compound",
    function (f) {
      return f.allDifferentShapes && f.total === 3;
    }
  );
  addRule(
    "compound:every-row-four",
    "В каждом ряду есть фигура, и всего фигур ровно четыре.",
    3,
    "compound",
    function (f) {
      return (
        f.rows[0] > 0 &&
        f.rows[1] > 0 &&
        f.rows[2] > 0 &&
        f.total === 4
      );
    }
  );
  addRule(
    "compound:every-col-max-three",
    "В каждом столбце есть фигура, и всего фигур не больше трёх.",
    3,
    "compound",
    function (f) {
      return (
        f.cols[0] > 0 &&
        f.cols[1] > 0 &&
        f.cols[2] > 0 &&
        f.total <= 3
      );
    }
  );
  addRule(
    "compound:no-circle-square-triangle",
    "Нет кругов, но есть и квадрат, и треугольник.",
    3,
    "compound",
    function (f) {
      return (
        f.shapeCount.circle === 0 &&
        f.shapeCount.square > 0 &&
        f.shapeCount.triangle > 0
      );
    }
  );
  addRule(
    "compound:circle-triangle-no-square",
    "Есть круг и треугольник, но нет квадратов.",
    3,
    "compound",
    function (f) {
      return (
        f.shapeCount.circle > 0 &&
        f.shapeCount.triangle > 0 &&
        f.shapeCount.square === 0
      );
    }
  );
  SHAPES.forEach(function (shape) {
    addRule(
      "compound:two-same-color:" + shape,
      "Есть хотя бы два " +
        SHAPE_RU_GEN_SG[shape] +
        ", и все они одного цвета.",
      3,
      "compound",
      function (f) {
        return f.shapeCount[shape] >= 2 && shapeIsMonochromatic(f, shape);
      }
    );
  });
  addRule(
    "compound:same-color-at-least-three",
    "Все фигуры одного цвета, и есть хотя бы три фигуры.",
    3,
    "compound",
    function (f) {
      return f.allSameColor && f.total >= 3;
    }
  );
  addRule(
    "compound:same-color-four",
    "Все фигуры одного цвета, и их ровно четыре.",
    3,
    "compound",
    function (f) {
      return f.allSameColor && f.total === 4;
    }
  );
  addRule(
    "compound:empty-row-and-col",
    "Есть пустой ряд, и есть пустой столбец.",
    3,
    "compound",
    function (f) {
      return (
        (f.rows[0] === 0 || f.rows[1] === 0 || f.rows[2] === 0) &&
        (f.cols[0] === 0 || f.cols[1] === 0 || f.cols[2] === 0)
      );
    }
  );
  addRule(
    "compound:center-empty-every-row",
    "Центр пуст, и в каждом ряду есть фигура.",
    3,
    "compound",
    function (f) {
      return (
        !f.centerOccupied &&
        f.rows[0] > 0 &&
        f.rows[1] > 0 &&
        f.rows[2] > 0
      );
    }
  );
  addRule(
    "compound:adjacent-same-and-different-colors",
    "Есть соседние фигуры одного цвета, и есть соседние фигуры разных цветов.",
    3,
    "compound",
    function (f) {
      return f.adjacentSameColor > 0 && f.adjacentDifferentColor > 0;
    }
  );
  addRule(
    "compound:no-neighbours-at-least-four",
    "Нет соседних фигур, и всего фигур не меньше четырёх.",
    3,
    "compound",
    function (f) {
      return f.adjacentAny === 0 && f.total >= 4;
    }
  );

  var RULES_BY_ID = {};
  RULES.forEach(function (rule) {
    RULES_BY_ID[rule.id] = rule;
  });

  /* ------------------------------------------------------------------ */
  /* Генерация задачи                                                    */
  /* ------------------------------------------------------------------ */

  var FAMILY_WEIGHTS = {
    count: 0.2,
    combo: 0.14,
    position: 0.16,
    compare: 0.12,
    adjacency: 0.12,
    structure: 0.14,
    compound: 0.12
  };

  var DAILY_LEVEL_PATTERN = [1, 2, 1, 2, 3, 2, 1, 2, 3, 2];

  function dailyDifficulty(issue) {
    var normalized = ((Math.max(issue, 1) - 1) % DAILY_LEVEL_PATTERN.length);
    return DAILY_LEVEL_PATTERN[normalized];
  }

  function buildPool(seed, count) {
    var rng = rngFor(seed + ":pool");
    var seen = new Set();
    var pool = [];
    var attempts = 0;
    while (pool.length < count && attempts < count * 20) {
      attempts++;
      var pattern = randomPattern(rng);
      var key = patternKey(pattern);
      if (seen.has(key)) continue;
      seen.add(key);
      pool.push({ pattern: pattern, key: key, features: analyzePattern(pattern) });
    }
    return pool;
  }

  function eligibleRulesForDifficulty(difficulty, pool) {
    var matching = RULES.filter(function (rule) {
      return rule.difficulty === difficulty;
    });
    var eligible = [];
    for (var i = 0; i < matching.length; i++) {
      var rule = matching[i];
      var positives = 0;
      for (var j = 0; j < pool.length; j++) {
        if (rule.test(pool[j].features)) positives++;
      }
      var share = positives / pool.length;
      if (share >= 0.2 && share <= 0.8) {
        eligible.push(rule);
      }
    }
    return eligible;
  }

  function pickRule(seed, difficulty, pool) {
    var eligible = eligibleRulesForDifficulty(difficulty, pool);
    var usedDifficulty = difficulty;

    if (!eligible.length) {
      var levels = [1, 2, 3].filter(function (level) {
        return level !== difficulty;
      });
      for (var li = 0; li < levels.length && !eligible.length; li++) {
        usedDifficulty = levels[li];
        eligible = eligibleRulesForDifficulty(usedDifficulty, pool);
      }
    }
    if (!eligible.length) {
      throw new Error("Не удалось подобрать закон для задачи.");
    }

    var rng = rngFor(seed + ":rule");
    var byFamily = {};
    eligible.forEach(function (rule) {
      if (!byFamily[rule.family]) byFamily[rule.family] = [];
      byFamily[rule.family].push(rule);
    });
    var familyNames = Object.keys(byFamily);
    var familyOptions = familyNames.map(function (family) {
      return [family, FAMILY_WEIGHTS[family] || 1];
    });
    var family = weightedChoice(rng, familyOptions);
    var candidates = byFamily[family];
    var rule = candidates[Math.floor(rng() * candidates.length)];
    return { rule: rule, difficulty: usedDifficulty };
  }

  function publicItem(item, label) {
    return { pattern: item.pattern, key: item.key, label: label };
  }

  function generatePuzzle(options) {
    options = options || {};
    var seed = String(options.seed || ("auto:" + Date.now() + ":" + Math.random()));
    var mode = options.mode || "daily";
    var rounds = options.rounds || ROUNDS_PER_GAME;
    var factsCount = options.facts || FACTS_PER_GAME;
    var issue = options.issue == null ? null : options.issue;
    var pool = buildPool(seed, 900);
    var selectionRng = rngFor(seed + ":difficulty");

    var targetDifficulty = options.difficulty;
    if (!targetDifficulty) {
      targetDifficulty =
        mode === "daily" && issue != null
          ? dailyDifficulty(issue)
          : weightedChoice(selectionRng, [
              [1, 0.35],
              [2, 0.45],
              [3, 0.2]
            ]);
    }

    var picked = pickRule(seed, targetDifficulty, pool);
    var rule = picked.rule;

    var positives = [];
    var negatives = [];
    for (var i = 0; i < pool.length; i++) {
      var item = pool[i];
      if (rule.test(item.features)) positives.push(item);
      else negatives.push(item);
    }

    var gameRng = rngFor(seed + ":game");
    shuffle(positives, gameRng);
    shuffle(negatives, gameRng);

    var facts = [];
    var posFactCount = Math.ceil(factsCount / 2);
    var negFactCount = Math.floor(factsCount / 2);
    for (var pf = 0; pf < posFactCount; pf++) {
      facts.push(publicItem(positives.shift(), true));
    }
    for (var nf = 0; nf < negFactCount; nf++) {
      facts.push(publicItem(negatives.shift(), false));
    }
    shuffle(facts, gameRng);

    var roundPosCount = Math.ceil(rounds / 2);
    var roundNegCount = Math.floor(rounds / 2);
    var roundItems = [];
    for (var rp = 0; rp < roundPosCount; rp++) {
      roundItems.push(publicItem(positives.shift(), true));
    }
    for (var rn = 0; rn < roundNegCount; rn++) {
      roundItems.push(publicItem(negatives.shift(), false));
    }
    shuffle(roundItems, gameRng);

    return {
      version: VERSION,
      seed: seed,
      mode: mode,
      issue: issue,
      difficulty: picked.difficulty,
      family: rule.family,
      rule: {
        id: rule.id,
        text: rule.text,
        difficulty: rule.difficulty,
        family: rule.family
      },
      facts: facts,
      rounds: roundItems,
      totalRounds: rounds
    };
  }

  function generateDailyPuzzle(dateKey) {
    var dayNumber = dayNumberFromKey(dateKey);
    if (dayNumber == null) {
      throw new Error("Некорректная дата: " + dateKey);
    }
    var issue = issueForDayNumber(dayNumber);
    if (issue < 1) {
      throw new Error("Для этой даты выпуск ещё не вышел.");
    }
    return Object.assign(
      generatePuzzle({
        seed: VERSION + ":daily:" + dateKey,
        mode: "daily",
        issue: issue
      }),
      { dateKey: dateKey }
    );
  }

  function generateTrainingPuzzle(seed) {
    var trainingSeed =
      seed || VERSION + ":training:" + Date.now() + ":" + Math.random();
    return generatePuzzle({
      seed: trainingSeed,
      mode: "training",
      issue: null
    });
  }

  /* ------------------------------------------------------------------ */
  /* Очки                                                                */
  /* ------------------------------------------------------------------ */

  function scoreAnswers(answers) {
    var score = 0;
    var combo = 0;
    var maxCombo = 0;
    var correct = 0;
    for (var i = 0; i < answers.length; i++) {
      if (answers[i]) {
        correct++;
        combo++;
        if (combo > maxCombo) maxCombo = combo;
        score += 100 + 25 * (combo - 1);
      } else {
        combo = 0;
      }
    }
    return {
      score: score,
      correct: correct,
      total: answers.length,
      maxCombo: maxCombo
    };
  }

  function issueForDateKey(dateKey) {
    var dayNumber = dayNumberFromKey(dateKey);
    if (dayNumber == null) return null;
    return issueForDayNumber(dayNumber);
  }

  return {
    VERSION: VERSION,
    EPOCH_KEY: EPOCH_KEY,
    EPOCH_DAY: EPOCH_DAY,
    MS_DAY: MS_DAY,
    SIZE: SIZE,
    CELL_COUNT: CELL_COUNT,
    ROUNDS_PER_GAME: ROUNDS_PER_GAME,
    SHAPES: SHAPES,
    COLORS: COLORS,
    SHAPE_RU: SHAPE_RU,
    COLOR_RU: COLOR_RU,
    PALETTE: PALETTE,
    RULES: RULES,
    RULES_BY_ID: RULES_BY_ID,
    FAMILY_WEIGHTS: FAMILY_WEIGHTS,
    dateKeyFromDayNumber: dateKeyFromDayNumber,
    dayNumberFromKey: dayNumberFromKey,
    localDayNumber: localDayNumber,
    localDateKey: localDateKey,
    issueForDayNumber: issueForDayNumber,
    issueForDateKey: issueForDateKey,
    dailyDifficulty: dailyDifficulty,
    generatePuzzle: generatePuzzle,
    generateDailyPuzzle: generateDailyPuzzle,
    generateTrainingPuzzle: generateTrainingPuzzle,
    analyzePattern: analyzePattern,
    patternKey: patternKey,
    describePattern: describePattern,
    randomPattern: randomPattern,
    rngFor: rngFor,
    shuffle: shuffle,
    scoreAnswers: scoreAnswers
  };
});
