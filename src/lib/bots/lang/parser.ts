import { tokenize, type Token } from './lexer';
import { CompileError } from './types';
import type { Expr, Program, Stmt } from './ast';

export class Parser {
  tokens: Token[];
  pos: number;
  constructor(tokens: Token[]) {
    this.tokens = tokens;
    this.pos = 0;
  }

  peek(): Token {
    return this.tokens[this.pos];
  }
  next(): Token {
    return this.tokens[this.pos++];
  }
  atPunct(v: string): boolean {
    const t = this.peek();
    return t.type === 'punct' && t.value === v;
  }
  atIdent(v: string): boolean {
    const t = this.peek();
    return t.type === 'ident' && t.value === v;
  }
  eatPunct(v: string): boolean {
    if (this.atPunct(v)) {
      this.pos++;
      return true;
    }
    return false;
  }
  eatIdent(v: string): boolean {
    if (this.atIdent(v)) {
      this.pos++;
      return true;
    }
    return false;
  }
  describe(t: Token): string {
    if (t.type === 'eof') return 'ファイルの終わり';
    if (t.type === 'str') return '文字列';
    return `「${t.value}」`;
  }
  error(msg: string, t: Token = this.peek()): never {
    throw new CompileError(msg, t.line, t.column);
  }
  expectPunct(v: string): Token {
    if (!this.atPunct(v)) this.error(`「${v}」が必要です（${this.describe(this.peek())} が見つかりました）`);
    return this.next();
  }
  expectIdent(what = '名前'): Token {
    const t = this.peek();
    if (t.type !== 'ident') this.error(`${what}が必要です（${this.describe(t)} が見つかりました）`);
    return this.next();
  }

  parseProgram(): Program {
    const body = this.parseStatements(false);
    if (this.peek().type !== 'eof') this.error(`予期しない ${this.describe(this.peek())} です`);
    return { body };
  }

  parseStatements(inBlock: boolean): Stmt[] {
    const out: Stmt[] = [];
    for (;;) {
      while (this.eatPunct(';')) { /* optional separators */ }
      const t = this.peek();
      if (t.type === 'eof') {
        if (inBlock) this.error('「}」が必要です（ブロックが閉じていません）');
        break;
      }
      if (this.atPunct('}')) {
        if (!inBlock) this.error('対応する「{」のない「}」です');
        break;
      }
      out.push(this.parseStatement());
    }
    return out;
  }

  parseBlock(): Stmt[] {
    this.expectPunct('{');
    const body = this.parseStatements(true);
    this.expectPunct('}');
    return body;
  }

  parseParams(): string[] {
    this.expectPunct('(');
    const params: string[] = [];
    if (!this.atPunct(')')) {
      for (;;) {
        params.push(this.expectIdent('引数名').value);
        if (!this.eatPunct(',')) break;
      }
    }
    this.expectPunct(')');
    return params;
  }

  parseStatement(): Stmt {
    const t = this.peek();

    if (this.atPunct('{')) {
      const body = this.parseBlock();
      return { kind: 'block', body, line: t.line, column: t.column };
    }
    if (t.type === 'ident') {
      switch (t.value) {
        case 'let':
        case 'const': {
          this.next();
          const nameTok = this.expectIdent('変数名');
          let value: Expr | null = null;
          if (this.eatPunct('=')) value = this.parseExpr();
          else if (t.value === 'const') this.error('const には初期値が必要です', nameTok);
          return {
            kind: 'let', name: nameTok.value, mutable: t.value === 'let', value,
            line: t.line, column: t.column,
          };
        }
        case 'fn': {
          // fn declaration only when followed by a name; otherwise lambda expr statement
          const after = this.tokens[this.pos + 1];
          if (after && after.type === 'ident') {
            this.next();
            const nameTok = this.next();
            const params = this.parseParams();
            const body = this.parseBlock();
            return { kind: 'fn', name: nameTok.value, params, body, line: t.line, column: t.column };
          }
          break;
        }
        case 'if': {
          this.next();
          const cond = this.parseExpr();
          const then = this.parseBlock();
          let otherwise: Stmt[] | null = null;
          if (this.eatIdent('else')) {
            if (this.atIdent('if')) otherwise = [this.parseStatement()];
            else otherwise = this.parseBlock();
          }
          return { kind: 'if', cond, then, otherwise, line: t.line, column: t.column };
        }
        case 'while': {
          this.next();
          const cond = this.parseExpr();
          const body = this.parseBlock();
          return { kind: 'while', cond, body, line: t.line, column: t.column };
        }
        case 'for': {
          this.next();
          const nameTok = this.expectIdent('ループ変数名');
          if (!this.eatIdent('in')) this.error('for の後には「in」が必要です');
          const iterable = this.parseExpr();
          const body = this.parseBlock();
          return { kind: 'for', name: nameTok.value, iterable, body, line: t.line, column: t.column };
        }
        case 'return': {
          this.next();
          const n = this.peek();
          let value: Expr | null = null;
          if (n.line === t.line && n.type !== 'eof' && !this.atPunct('}') && !this.atPunct(';')) {
            value = this.parseExpr();
          }
          return { kind: 'return', value, line: t.line, column: t.column };
        }
        case 'break':
          this.next();
          return { kind: 'break', line: t.line, column: t.column };
        case 'continue':
          this.next();
          return { kind: 'continue', line: t.line, column: t.column };
        case 'try': {
          this.next();
          const body = this.parseBlock();
          if (!this.eatIdent('catch')) this.error('try の後には catch が必要です');
          let catchName = '_err';
          if (this.peek().type === 'ident') catchName = this.next().value;
          const catchBody = this.parseBlock();
          return { kind: 'try', body, catchName, catchBody, line: t.line, column: t.column };
        }
        case 'throw': {
          this.next();
          const value = this.parseExpr();
          return { kind: 'throw', value, line: t.line, column: t.column };
        }
        case 'on': {
          this.next();
          if (this.eatIdent('message')) {
            const body = this.parseBlock();
            return { kind: 'onMessage', body, line: t.line, column: t.column };
          }
          if (this.eatIdent('command')) {
            const s = this.peek();
            if (s.type !== 'str') this.error('on command の後にはコマンド文字列が必要です（例: on command "!hello" { ... }）');
            this.next();
            const command = this.plainString(s, 'コマンド名に { } は使えません');
            if (!command.trim()) this.error('コマンド名が空です', s);
            const body = this.parseBlock();
            return { kind: 'onCommand', command: command.trim(), body, line: t.line, column: t.column };
          }
          this.error('on の後には command か message が必要です');
          break;
        }
        case 'match': {
          this.next();
          const subject = this.parseExpr();
          this.expectPunct('{');
          const arms: { pattern: Expr | null; body: Stmt[] }[] = [];
          while (!this.atPunct('}')) {
            while (this.eatPunct(';')) { /* skip */ }
            if (this.atPunct('}')) break;
            let pattern: Expr | null;
            if (this.atIdent('_')) {
              this.next();
              pattern = null;
            } else {
              pattern = this.parsePattern();
            }
            this.expectPunct('=>');
            const body = this.atPunct('{') ? this.parseBlock() : [this.parseStatement()];
            arms.push({ pattern, body });
          }
          this.expectPunct('}');
          if (arms.length === 0) this.error('match には少なくとも1つの腕が必要です', t);
          return { kind: 'match', subject, arms, line: t.line, column: t.column };
        }
      }
    }

    // expression or assignment statement
    const expr = this.parseExpr();
    const op = this.peek();
    if (op.type === 'punct' && ['=', '+=', '-=', '*=', '/=', '%='].includes(op.value)) {
      if (expr.kind !== 'ident' && expr.kind !== 'index' && expr.kind !== 'member') {
        this.error('代入先が不正です', op);
      }
      this.next();
      const value = this.parseExpr();
      return { kind: 'assign', target: expr, op: op.value, value, line: expr.line, column: expr.column };
    }
    return { kind: 'expr', expr, line: expr.line, column: expr.column };
  }

  parsePattern(): Expr {
    const t = this.peek();
    if (this.atPunct('-')) {
      this.next();
      const n = this.peek();
      if (n.type !== 'num') this.error('match のパターンはリテラルか _ だけです');
      this.next();
      return { kind: 'number', value: -Number(n.value), line: t.line, column: t.column };
    }
    if (t.type === 'num' || t.type === 'str') return this.parsePrimary();
    if (t.type === 'ident' && ['true', 'false', 'null'].includes(t.value)) return this.parsePrimary();
    this.error('match のパターンはリテラルか _ だけです');
  }

  plainString(t: Token, msg: string): string {
    let out = '';
    for (const p of t.parts ?? []) {
      if ('text' in p) out += p.text;
      else this.error(msg, t);
    }
    return out;
  }

  // ---- expressions ----
  parseExpr(): Expr {
    const left = this.parseOr();
    if (this.atPunct('..')) {
      const t = this.next();
      const right = this.parseOr();
      return { kind: 'range', from: left, to: right, line: t.line, column: t.column };
    }
    return left;
  }

  parseOr(): Expr {
    let left = this.parseAnd();
    while (this.atPunct('||') || this.atIdent('or')) {
      const t = this.next();
      const right = this.parseAnd();
      left = { kind: 'binary', op: '||', left, right, line: t.line, column: t.column };
    }
    return left;
  }

  parseAnd(): Expr {
    let left = this.parseCompare();
    while (this.atPunct('&&') || this.atIdent('and')) {
      const t = this.next();
      const right = this.parseCompare();
      left = { kind: 'binary', op: '&&', left, right, line: t.line, column: t.column };
    }
    return left;
  }

  parseCompare(): Expr {
    let left = this.parseAdd();
    for (;;) {
      const t = this.peek();
      const ops = ['==', '!=', '<', '<=', '>', '>='];
      if (t.type === 'punct' && ops.includes(t.value)) {
        this.next();
        const right = this.parseAdd();
        left = { kind: 'binary', op: t.value, left, right, line: t.line, column: t.column };
      } else if (this.atIdent('in')) {
        this.next();
        const right = this.parseAdd();
        left = { kind: 'binary', op: 'in', left, right, line: t.line, column: t.column };
      } else break;
    }
    return left;
  }

  parseAdd(): Expr {
    let left = this.parseMul();
    while (this.atPunct('+') || this.atPunct('-')) {
      const t = this.next();
      const right = this.parseMul();
      left = { kind: 'binary', op: t.value, left, right, line: t.line, column: t.column };
    }
    return left;
  }

  parseMul(): Expr {
    let left = this.parseUnary();
    while (this.atPunct('*') || this.atPunct('/') || this.atPunct('%')) {
      const t = this.next();
      const right = this.parseUnary();
      left = { kind: 'binary', op: t.value, left, right, line: t.line, column: t.column };
    }
    return left;
  }

  parseUnary(): Expr {
    const t = this.peek();
    if (this.atPunct('!') || this.atIdent('not')) {
      this.next();
      return { kind: 'unary', op: '!', expr: this.parseUnary(), line: t.line, column: t.column };
    }
    if (this.atPunct('-')) {
      this.next();
      return { kind: 'unary', op: '-', expr: this.parseUnary(), line: t.line, column: t.column };
    }
    return this.parsePostfix();
  }

  parsePostfix(): Expr {
    let expr = this.parsePrimary();
    for (;;) {
      const t = this.peek();
      if (this.atPunct('(')) {
        this.next();
        const args: Expr[] = [];
        if (!this.atPunct(')')) {
          for (;;) {
            args.push(this.parseExpr());
            if (!this.eatPunct(',')) break;
          }
        }
        this.expectPunct(')');
        expr = { kind: 'call', callee: expr, args, line: t.line, column: t.column };
      } else if (this.atPunct('.')) {
        this.next();
        const nameTok = this.expectIdent('メンバー名');
        expr = { kind: 'member', object: expr, name: nameTok.value, line: t.line, column: t.column };
      } else if (this.atPunct('[')) {
        this.next();
        const index = this.parseExpr();
        this.expectPunct(']');
        expr = { kind: 'index', object: expr, index, line: t.line, column: t.column };
      } else break;
    }
    return expr;
  }

  parsePrimary(): Expr {
    const t = this.peek();
    if (t.type === 'num') {
      this.next();
      return { kind: 'number', value: Number(t.value), line: t.line, column: t.column };
    }
    if (t.type === 'str') {
      this.next();
      const parts: (string | Expr)[] = [];
      for (const p of t.parts ?? []) {
        if ('text' in p) {
          parts.push(p.text);
        } else {
          const sub = new Parser(tokenize(p.source, p.line - 1, p.column - 1));
          const e = sub.parseExpr();
          if (sub.peek().type !== 'eof') sub.error('文字列の { } の中は式を1つだけ書いてください');
          parts.push(e);
        }
      }
      return { kind: 'string', parts, line: t.line, column: t.column };
    }
    if (this.atPunct('(')) {
      this.next();
      const e = this.parseExpr();
      this.expectPunct(')');
      return e;
    }
    if (this.atPunct('[')) {
      this.next();
      const items: Expr[] = [];
      if (!this.atPunct(']')) {
        for (;;) {
          items.push(this.parseExpr());
          if (!this.eatPunct(',')) break;
          if (this.atPunct(']')) break;
        }
      }
      this.expectPunct(']');
      return { kind: 'array', items, line: t.line, column: t.column };
    }
    if (this.atPunct('{')) {
      this.next();
      const entries: { key: string; value: Expr }[] = [];
      if (!this.atPunct('}')) {
        for (;;) {
          const k = this.peek();
          let key: string;
          if (k.type === 'ident') {
            this.next();
            key = k.value;
          } else if (k.type === 'str') {
            this.next();
            key = this.plainString(k, 'マップのキーに { } は使えません');
          } else {
            this.error('マップのキーが必要です');
          }
          this.expectPunct(':');
          const value = this.parseExpr();
          entries.push({ key, value });
          if (!this.eatPunct(',')) break;
          if (this.atPunct('}')) break;
        }
      }
      this.expectPunct('}');
      return { kind: 'map', entries, line: t.line, column: t.column };
    }
    if (t.type === 'ident') {
      if (t.value === 'true' || t.value === 'false') {
        this.next();
        return { kind: 'bool', value: t.value === 'true', line: t.line, column: t.column };
      }
      if (t.value === 'null') {
        this.next();
        return { kind: 'null', line: t.line, column: t.column };
      }
      if (t.value === 'fn') {
        this.next();
        const params = this.parseParams();
        if (this.eatPunct('=>')) {
          const exprBody = this.parseExpr();
          return { kind: 'lambda', params, body: [], exprBody, line: t.line, column: t.column };
        }
        const body = this.parseBlock();
        return { kind: 'lambda', params, body, exprBody: null, line: t.line, column: t.column };
      }
      this.next();
      return { kind: 'ident', name: t.value, line: t.line, column: t.column };
    }
    this.error(`式が必要です（${this.describe(t)} が見つかりました）`);
  }
}

export function parse(source: string): Program {
  return new Parser(tokenize(source)).parseProgram();
}
