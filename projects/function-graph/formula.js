/*
 * Небольшой парсер математических формул для построителя графиков.
 * Поддерживает переменную x, константы pi/e, арифметику, степени,
 * неявное умножение (2x, 3sin(x)) и набор стандартных функций.
 */
(function (global) {
  'use strict';

  const FUNCTIONS = {
    sin: Math.sin,
    cos: Math.cos,
    tan: Math.tan,
    cot: function (v) { return 1 / Math.tan(v); },
    sec: function (v) { return 1 / Math.cos(v); },
    csc: function (v) { return 1 / Math.sin(v); },
    asin: Math.asin,
    acos: Math.acos,
    atan: Math.atan,
    sinh: Math.sinh,
    cosh: Math.cosh,
    tanh: Math.tanh,
    sqrt: Math.sqrt,
    cbrt: Math.cbrt,
    abs: Math.abs,
    exp: Math.exp,
    ln: Math.log,
    log: function (v) { return Math.log10(v); },
    log10: Math.log10,
    log2: Math.log2,
    floor: Math.floor,
    ceil: Math.ceil,
    round: Math.round,
    sign: Math.sign
  };

  const ALIASES = {
    tg: 'tan',
    ctg: 'cot',
    arctg: 'atan',
    arcsin: 'asin',
    arccos: 'acos',
    arctan: 'atan',
    lg: 'log',
    sh: 'sinh',
    ch: 'cosh',
    th: 'tanh'
  };

  const CONSTANTS = {
    pi: Math.PI,
    e: Math.E
  };

  const NAME_ALIASES = {
    'х': 'x',
    'пи': 'pi',
    'е': 'e'
  };

  function normalize(source) {
    return String(source)
      .replace(/[−–—]/g, '-')
      .replace(/[×·⋅∗]/g, '*')
      .replace(/[÷∕]/g, '/')
      .replace(/[πΠ]/g, 'pi')
      .replace(/²/g, '^2')
      .replace(/³/g, '^3')
      .replace(/\*\*/g, '^');
  }

  function tokenize(source) {
    const src = normalize(source);
    const tokens = [];
    let i = 0;

    while (i < src.length) {
      const ch = src[i];

      if (/\s/.test(ch)) {
        i += 1;
        continue;
      }

      if (/\d/.test(ch) || ch === '.' || (ch === ',' && /\d/.test(src[i + 1] || ''))) {
        const number = /^(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:[eE][+-]?\d+)?/.exec(src.slice(i));
        if (!number) {
          throw new Error('Некорректная запись числа');
        }
        tokens.push({
          type: 'number',
          value: Number(number[0].replace(',', '.')),
          pos: i
        });
        i += number[0].length;
        continue;
      }

      if (/[A-Za-zА-Яа-яЁё_]/.test(ch)) {
        const name = /^[A-Za-zА-Яа-яЁё_][A-Za-zА-Яа-яЁё_0-9]*/.exec(src.slice(i));
        tokens.push({ type: 'name', value: name[0], pos: i });
        i += name[0].length;
        continue;
      }

      if ('+-*/^'.includes(ch)) {
        tokens.push({ type: 'op', value: ch, pos: i });
        i += 1;
        continue;
      }

      if (ch === '(') {
        tokens.push({ type: 'lparen', pos: i });
        i += 1;
        continue;
      }

      if (ch === ')') {
        tokens.push({ type: 'rparen', pos: i });
        i += 1;
        continue;
      }

      throw new Error('Неизвестный символ «' + ch + '»');
    }

    tokens.push({ type: 'eof', pos: src.length });
    return tokens;
  }

  function Parser(tokens) {
    this.tokens = tokens;
    this.index = 0;
  }

  Parser.prototype.peek = function () {
    return this.tokens[this.index];
  };

  Parser.prototype.next = function () {
    const token = this.tokens[this.index];
    this.index += 1;
    return token;
  };

  Parser.prototype.isOperator = function (value) {
    const token = this.peek();
    return token.type === 'op' && token.value === value;
  };

  Parser.prototype.parse = function () {
    const node = this.parseExpression();
    const token = this.peek();

    if (token.type === 'rparen') {
      throw new Error('Лишняя закрывающая скобка');
    }
    if (token.type !== 'eof') {
      throw new Error('Неожиданный символ «' + (token.value != null ? token.value : ')') + '»');
    }
    return node;
  };

  Parser.prototype.parseExpression = function () {
    let node = this.parseTerm();

    while (this.isOperator('+') || this.isOperator('-')) {
      const op = this.next().value;
      node = {
        type: 'binary',
        op: op,
        left: node,
        right: this.parseTerm()
      };
    }

    return node;
  };

  Parser.prototype.parseTerm = function () {
    let node = this.parseUnary();

    for (;;) {
      const token = this.peek();

      if (token.type === 'op' && (token.value === '*' || token.value === '/')) {
        this.next();
        node = {
          type: 'binary',
          op: token.value,
          left: node,
          right: this.parseUnary()
        };
        continue;
      }

      // Неявное умножение: 2x, 3sin(x), (x+1)(x-1), x pi.
      if (token.type === 'number' || token.type === 'name' || token.type === 'lparen') {
        node = {
          type: 'binary',
          op: '*',
          left: node,
          right: this.parseUnary()
        };
        continue;
      }

      break;
    }

    return node;
  };

  Parser.prototype.parseUnary = function () {
    if (this.isOperator('+') || this.isOperator('-')) {
      const op = this.next().value;
      return {
        type: 'unary',
        op: op,
        arg: this.parseUnary()
      };
    }
    return this.parsePower();
  };

  Parser.prototype.parsePower = function () {
    const base = this.parsePrimary();

    if (this.isOperator('^')) {
      this.next();
      return {
        type: 'binary',
        op: '^',
        left: base,
        right: this.parseUnary()
      };
    }

    return base;
  };

  Parser.prototype.parsePrimary = function () {
    const token = this.peek();

    if (token.type === 'number') {
      this.next();
      return { type: 'number', value: token.value };
    }

    if (token.type === 'lparen') {
      this.next();
      const node = this.parseExpression();
      this.expectClosingParen();
      return node;
    }

    if (token.type === 'name') {
      this.next();
      const sourceName = token.value;
      let name = sourceName.toLowerCase();
      name = NAME_ALIASES[name] || name;
      const fnName = ALIASES[name] || name;

      if (Object.prototype.hasOwnProperty.call(FUNCTIONS, fnName)) {
        if (this.peek().type !== 'lparen') {
          throw new Error('После функции ' + name + ' нужны скобки, например ' + name + '(x)');
        }
        this.next();

        if (this.peek().type === 'rparen') {
          throw new Error('У функции ' + name + ' нет аргумента');
        }

        const arg = this.parseExpression();
        this.expectClosingParen();
        return { type: 'call', name: fnName, arg: arg };
      }

      if (name === 'x') {
        return { type: 'variable' };
      }

      if (Object.prototype.hasOwnProperty.call(CONSTANTS, name)) {
        return { type: 'number', value: CONSTANTS[name] };
      }

      throw new Error('Неизвестная функция или переменная «' + sourceName + '»');
    }

    if (token.type === 'eof') {
      throw new Error('Формула не закончена');
    }

    if (token.type === 'rparen') {
      throw new Error('Лишняя закрывающая скобка');
    }

    if (token.type === 'op') {
      throw new Error('Ожидается выражение перед «' + token.value + '»');
    }

    throw new Error('Ожидается выражение');
  };

  Parser.prototype.expectClosingParen = function () {
    if (this.peek().type !== 'rparen') {
      throw new Error('Не хватает закрывающей скобки');
    }
    this.next();
  };

  function compileNode(node) {
    if (node.type === 'number') {
      const value = node.value;
      return function () { return value; };
    }

    if (node.type === 'variable') {
      return function (x) { return x; };
    }

    if (node.type === 'unary') {
      const arg = compileNode(node.arg);
      if (node.op === '-') {
        return function (x) { return -arg(x); };
      }
      return arg;
    }

    if (node.type === 'binary') {
      const left = compileNode(node.left);
      const right = compileNode(node.right);

      switch (node.op) {
        case '+': return function (x) { return left(x) + right(x); };
        case '-': return function (x) { return left(x) - right(x); };
        case '*': return function (x) { return left(x) * right(x); };
        case '/': return function (x) { return left(x) / right(x); };
        case '^': return function (x) { return Math.pow(left(x), right(x)); };
        default: throw new Error('Неизвестная операция «' + node.op + '»');
      }
    }

    if (node.type === 'call') {
      const fn = FUNCTIONS[node.name];
      const arg = compileNode(node.arg);
      return function (x) { return fn(arg(x)); };
    }

    throw new Error('Не удалось разобрать формулу');
  }

  function compile(source) {
    if (typeof source !== 'string') {
      throw new Error('Формула должна быть строкой');
    }
    if (!source.trim()) {
      throw new Error('Введите формулу');
    }

    const tokens = tokenize(source);
    const parser = new Parser(tokens);
    return compileNode(parser.parse());
  }

  const api = { compile: compile };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    global.FormulaParser = api;
  }
})(typeof window !== 'undefined' ? window : this);
