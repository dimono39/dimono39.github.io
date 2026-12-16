const assert = require('assert');
const parser = require('./projects/function-graph/formula.js');

const cases = [
  ['2+3*4', 0, 14],
  ['(2+3)*4', 0, 20],
  ['-x^2', 2, -4],
  ['(-x)^2', 2, 4],
  ['2^3^2', 0, 512],
  ['2^-1', 0, 0.5],
  ['-2x', 3, -6],
  ['2x + 3', 4, 11],
  ['sin(pi/2)', 0, 1],
  ['2(3+4)', 0, 14],
  ['(x+1)(x-1)', 3, 8],
  ['sqrt(x)', 9, 3],
  ['log(100)', 0, 2],
  ['log10(1000)', 0, 3],
  ['lg(1000)', 0, 3],
  ['ln(e)', 0, 1],
  ['exp(1)', 0, Math.E],
  ['tg(0)', 0, 0],
  ['ctg(pi/4)', 0, 1],
  ['2^-x', 3, 0.125],
  ['x^2', -3, 9],
  ['2x^2', 3, 18],
  ['sin(x)cos(x)', Math.PI / 4, 0.5],
  ['3sin(x)', Math.PI / 2, 3],
  ['2pi', 0, 2 * Math.PI],
  ['2e', 0, 2 * Math.E],
  ['e^x', 1, Math.E],
  ['2×x', 3, 6],
  ['−x', 3, -3],
  ['x²', 4, 16],
  ['π', 0, Math.PI],
  ['1,5x', 2, 3],
  ['x**2', 3, 9],
  ['x/2', 5, 2.5],
  ['1/2x', 4, 2],
  ['abs(-5)', 0, 5],
  ['round(2.6)', 0, 3],
  ['floor(2.9)', 0, 2],
  ['ceil(2.1)', 0, 3],
  ['sign(-4)', 0, -1],
  ['max(1,2)', 0, null, true],
  ['sinx', 0, null, true],
  ['sin x', 0, null, true],
  ['sin()', 0, null, true],
  ['2+', 0, null, true],
  ['x^', 0, null, true],
  ['(x+1', 0, null, true],
  ['x+1)', 0, null, true],
  ['foo(x)', 0, null, true],
  ['x@2', 0, null, true],
  ['', 0, null, true],
  ['x', 0, 0, false],
  ['2e', 0, 2 * Math.E],
  ['2e-3', 0, 0.002],
  ['sin(pi)', 0, Math.sin(Math.PI)],
  ['sqrt(-1)', 0, NaN],
  ['1/x', 0, Infinity]
];

let passed = 0;
const failures = [];

for (const [expr, at, expected, shouldThrow] of cases) {
  try {
    const fn = parser.compile(expr);
    if (shouldThrow) {
      failures.push(`${JSON.stringify(expr)}: expected an error, got ${fn(at)}`);
      continue;
    }
    const actual = fn(at);
    const ok = Number.isNaN(expected) ? Number.isNaN(actual) :
      expected === null ? false :
      (actual === expected || Math.abs(actual - expected) < 1e-9);
    if (!ok) {
      failures.push(`${JSON.stringify(expr)} at x=${at}: expected ${expected}, got ${actual}`);
    } else {
      passed += 1;
    }
  } catch (error) {
    if (shouldThrow) {
      passed += 1;
    } else {
      failures.push(`${JSON.stringify(expr)} at x=${at}: unexpected error: ${error.message}`);
    }
  }
}

for (const expr of ['x^2', 'sin(x)', 'x', 'sqrt(x)', '2+3*4']) {
  try {
    const fn = parser.compile(expr);
    assert.strictEqual(typeof fn, 'function');
  } catch (error) {
    failures.push(`compile(${expr}) failed: ${error.message}`);
  }
}

const lines = ['passed: ' + passed + ' / ' + cases.length];
if (failures.length) {
  lines.push('FAILURES:');
  for (const failure of failures) lines.push(' - ' + failure);
  process.exitCode = 1;
} else {
  lines.push('ALL OK');
}
require('fs').writeFileSync(__dirname + '/.tmp-test-result.txt', lines.join('\n'));
