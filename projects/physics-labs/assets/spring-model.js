(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SpringLabModel = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var G = 9.8;
  var LOAD_MASS_G = 102;
  var INITIAL_LENGTH_MM = 100;
  var MAX_LOADS = 4;

  var SPRINGS = Object.freeze({
    A: Object.freeze({ id: 'A', stiffness: 40 }),
    B: Object.freeze({ id: 'B', stiffness: 60 }),
    C: Object.freeze({ id: 'C', stiffness: 25 })
  });

  function round(value, digits) {
    var factor = Math.pow(10, digits);
    return Math.round((value + Number.EPSILON) * factor) / factor;
  }

  function assertCount(count) {
    if (!Number.isInteger(count) || count < 0 || count > MAX_LOADS) {
      throw new RangeError('Количество грузов должно быть целым числом от 0 до ' + MAX_LOADS);
    }
  }

  function getSpring(id) {
    var spring = SPRINGS[id];
    if (!spring) {
      throw new RangeError('Неизвестный образец пружины: ' + id);
    }
    return spring;
  }

  function massForCount(count) {
    assertCount(count);
    return count * LOAD_MASS_G;
  }

  function forceForCount(count) {
    assertCount(count);
    return round(count * (LOAD_MASS_G / 1000) * G, 2);
  }

  /**
   * Снимает показания для выбранного числа грузов.
   * Длину линейка показывает с точностью до 1 мм, поэтому l округляется,
   * а удлинение считается как l - l0.
   */
  function measure(springId, count) {
    var spring = getSpring(springId);
    assertCount(count);

    var forceN = forceForCount(count);
    var trueLengthMm = INITIAL_LENGTH_MM + (forceN / spring.stiffness) * 1000;
    var lengthMm = Math.round(trueLengthMm);

    return Object.freeze({
      springId: springId,
      count: count,
      massG: massForCount(count),
      forceN: forceN,
      initialLengthMm: INITIAL_LENGTH_MM,
      lengthMm: lengthMm,
      elongationMm: lengthMm - INITIAL_LENGTH_MM
    });
  }

  /**
   * Жёсткость по наклону прямой F(Δl), проходящей через начало координат:
   * k = Σ(F·Δl) / Σ(Δl²). Длины переводятся из миллиметров в метры.
   */
  function calculateStiffness(rows) {
    if (!Array.isArray(rows)) {
      throw new TypeError('Ожидается массив измерений');
    }

    var points = rows
      .map(function (row) {
        return {
          forceN: Number(row.forceN),
          elongationM: Number(row.elongationMm) / 1000
        };
      })
      .filter(function (point) {
        return Number.isFinite(point.forceN) &&
          Number.isFinite(point.elongationM) &&
          point.forceN > 0 &&
          point.elongationM > 0;
      });

    if (points.length < 2) {
      return null;
    }

    var numerator = 0;
    var denominator = 0;
    for (var i = 0; i < points.length; i += 1) {
      numerator += points[i].forceN * points[i].elongationM;
      denominator += points[i].elongationM * points[i].elongationM;
    }

    if (denominator === 0) {
      return null;
    }

    return numerator / denominator;
  }

  return Object.freeze({
    G: G,
    LOAD_MASS_G: LOAD_MASS_G,
    INITIAL_LENGTH_MM: INITIAL_LENGTH_MM,
    MAX_LOADS: MAX_LOADS,
    SPRINGS: SPRINGS,
    massForCount: massForCount,
    forceForCount: forceForCount,
    measure: measure,
    calculateStiffness: calculateStiffness
  });
});
