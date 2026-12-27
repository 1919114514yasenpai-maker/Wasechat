import type {
  AssignTarget,
  BotScriptDiagnostic,
  ExprNode,
  FnParam,
  ProgramNode,
  SourcePos,
  StmtNode,
  TriggerSpec,
} from './ast.js';
import { compileSafeRegex, FORBIDDEN_PROPERTIES } from './builtins.js';
import { tokenizeBotScript, type LexFailure, type LexResult, type Token } from './lexer.js';

export type ParseResult =
  | { ok: true; program: ProgramNode }
  | { ok: false; diagnostics: BotScriptDiagnostic[] };

class ParseError extends Error {
  readonly line: number;
  readonly column: number;
  constructor(line: number, column: number, message: string) {
    super(message);
    this.line = line;
    this.column = column;
  }
}

class Parser {
  private readonly tokens: Token[];
  private pos = 0;

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  private peek(offset = 0): Token {
    return this.tokens[this.pos + offset] ?? this.tokens[this.tokens.length - 1]!;
  }

  private advance(): Token {
    const tok = this.peek();
    if (tok.type !== 'EOF') this.pos++;
    return tok;
  }

  private skipSeparators(): void {
    while (this.peek().type === 'NEWLINE' || this.peek().type === 'SEMI') {
      this.advance();
    }
  }

  private skipNewlines(): void {
    while (this.peek().type === 'NEWLINE') {
      this.advance();
    }
  }

  private expect(type: Token['type'], value?: string, errMsg?: string): Token {
    const tok = this.peek();
    if (tok.type !== type || (value !== undefined && tok.value !== value)) {
      throw new ParseError(
        tok.pos.line,
        tok.pos.column,
        errMsg ?? `予期しないトークン '${tok.value || tok.type}' です`
      );
    }
    return this.advance();
  }

  private expectStatementEnd(): void {
    const tok = this.peek();
    if (tok.type === 'NEWLINE' || tok.type === 'SEMI') {
      this.skipSeparators();
      return;
    }
    if (tok.type === 'EOF' || tok.type === 'RBRACE') {
      return;
    }
    throw new ParseError(
      tok.pos.line,
      tok.pos.column,
      `文の区切り（改行または ';'）が必要ですが '${tok.value}' があります`
    );
  }

  parseProgram(): ProgramNode {
    const statements: StmtNode[] = [];
    this.skipSeparators();
    while (this.peek().type !== 'EOF') {
      statements.push(this.parseStatement());
      this.skipSeparators();
    }
    return { kind: 'Program', statements };
  }

  parseSingleExpr(): ExprNode {
    this.skipNewlines();
    const expr = this.parseExpression();
    this.skipNewlines();
    if (this.peek().type !== 'EOF') {
      const t = this.peek();
      throw new ParseError(t.pos.line, t.pos.column, `式の中に余分な '${t.value}' があります`);
    }
    return expr;
  }

  private parseBlock(): StmtNode[] {
    this.expect('LBRACE', '{', "'{' が必要です");
    const body: StmtNode[] = [];
    this.skipSeparators();
    while (this.peek().type !== 'RBRACE' && this.peek().type !== 'EOF') {
      body.push(this.parseStatement());
      this.skipSeparators();
    }
    this.expect('RBRACE', '}', "ブロックを閉じる '}' が必要です");
    return body;
  }

  private parseStatement(): StmtNode {
    const tok = this.peek();

    if (tok.type === 'LBRACE') {
      const pos = tok.pos;
      const body = this.parseBlock();
      return { kind: 'BlockStmt', body, pos };
    }

    if (tok.type === 'KEYWORD') {
      switch (tok.value) {
        case 'on':
          return this.parseOnStmt();
        case 'let':
        case 'const':
          return this.parseVarDecl(tok.value === 'const');
        case 'fn':
          return this.parseFnDecl();
        case 'if':
          return this.parseIfStmt();
        case 'while':
          return this.parseWhileStmt();
        case 'for':
          return this.parseForStmt();
        case 'return': {
          const pos = this.advance().pos;
          const next = this.peek();
          let value: ExprNode | undefined;
          if (next.type !== 'NEWLINE' && next.type !== 'SEMI' && next.type !== 'RBRACE' && next.type !== 'EOF') {
            value = this.parseExpression();
          }
          this.expectStatementEnd();
          return { kind: 'ReturnStmt', ...(value ? { value } : {}), pos };
        }
        case 'break': {
          const pos = this.advance().pos;
          this.expectStatementEnd();
          return { kind: 'BreakStmt', pos };
        }
        case 'continue': {
          const pos = this.advance().pos;
          this.expectStatementEnd();
          return { kind: 'ContinueStmt', pos };
        }
        case 'stop': {
          const pos = this.advance().pos;
          this.expectStatementEnd();
          return { kind: 'StopStmt', pos };
        }
        case 'reply': {
          const pos = this.advance().pos;
          const value = this.parseExpression();
          this.expectStatementEnd();
          return { kind: 'ReplyStmt', ephemeral: false, value, pos };
        }
        case 'whisper': {
          const pos = this.advance().pos;
          const value = this.parseExpression();
          this.expectStatementEnd();
          return { kind: 'ReplyStmt', ephemeral: true, value, pos };
        }
        case 'send': {
          const pos = this.advance().pos;
          const first = this.parseExpression();
          if (this.peek().type === 'COMMA') {
            this.advance();
            const value = this.parseExpression();
            this.expectStatementEnd();
            return { kind: 'SendStmt', channel: first, value, pos };
          }
          this.expectStatementEnd();
          return { kind: 'SendStmt', value: first, pos };
        }
        case 'react': {
          const pos = this.advance().pos;
          const emoji = this.parseExpression();
          this.expectStatementEnd();
          return { kind: 'ReactStmt', emoji, pos };
        }
        case 'card': {
          const pos = this.advance().pos;
          const value = this.parseExpression();
          this.expectStatementEnd();
          return { kind: 'CardStmt', value, pos };
        }
        case 'log': {
          const pos = this.advance().pos;
          const value = this.parseExpression();
          this.expectStatementEnd();
          return { kind: 'LogStmt', value, pos };
        }
      }
    }

    // Expression or Assignment
    const pos = tok.pos;
    const expr = this.parseExpression();
    const next = this.peek();
    if (
      next.type === 'OP' &&
      (next.value === '=' || next.value === '+=' || next.value === '-=' || next.value === '*=' || next.value === '/=')
    ) {
      const op = this.advance().value as '=' | '+=' | '-=' | '*=' | '/=';
      const target = this.exprToAssignTarget(expr);
      const value = this.parseExpression();
      this.expectStatementEnd();
      return { kind: 'AssignStmt', target, op, value, pos };
    }

    this.expectStatementEnd();
    return { kind: 'ExprStmt', expr, pos };
  }

  private exprToAssignTarget(expr: ExprNode): AssignTarget {
    if (expr.kind === 'Identifier') {
      if (FORBIDDEN_PROPERTIES.has(expr.name)) {
        throw new ParseError(expr.pos.line, expr.pos.column, `予約された名前 '${expr.name}' には代入できません`);
      }
      return { kind: 'Identifier', name: expr.name, pos: expr.pos };
    }
    if (expr.kind === 'IndexExpr') {
      return { kind: 'IndexTarget', target: expr.target, index: expr.index, pos: expr.pos };
    }
    if (expr.kind === 'MemberExpr') {
      if (FORBIDDEN_PROPERTIES.has(expr.property)) {
        throw new ParseError(expr.pos.line, expr.pos.column, `禁止されたプロパティ '${expr.property}' には代入できません`);
      }
      return { kind: 'MemberTarget', target: expr.target, property: expr.property, pos: expr.pos };
    }
    throw new ParseError(expr.pos.line, expr.pos.column, 'この式の左辺には代入できません');
  }

  private parseStringListOrSingle(contextLabel: string): string[] {
    const tok = this.peek();
    if (tok.type === 'STRING') {
      this.advance();
      return [tok.value];
    }
    if (tok.type === 'LBRACKET') {
      this.advance();
      this.skipNewlines();
      const list: string[] = [];
      while (this.peek().type !== 'RBRACKET' && this.peek().type !== 'EOF') {
        const item = this.expect('STRING', undefined, `${contextLabel} の配列内には文字列リテラルを指定してください`);
        list.push(item.value);
        this.skipNewlines();
        if (this.peek().type === 'COMMA') {
          this.advance();
          this.skipNewlines();
        } else {
          break;
        }
      }
      this.expect('RBRACKET', ']', "配列を閉じる ']' が必要です");
      if (list.length === 0) {
        throw new ParseError(tok.pos.line, tok.pos.column, `${contextLabel} に少なくとも1つの文字列を指定してください`);
      }
      return list;
    }
    throw new ParseError(
      tok.pos.line,
      tok.pos.column,
      `${contextLabel} には文字列または文字列配列（例: "ping" や ["ping", "p"]）を指定してください`
    );
  }

  private parseOnStmt(): StmtNode {
    const pos = this.expect('KEYWORD', 'on').pos;
    const kindTok = this.peek();
    if (kindTok.type !== 'IDENT' && kindTok.type !== 'KEYWORD') {
      throw new ParseError(
        kindTok.pos.line,
        kindTok.pos.column,
        "`on` の後ろには command / match / exact / regex / event / any を指定してください"
      );
    }

    const triggerKind = this.advance().value;
    let trigger: TriggerSpec;

    if (triggerKind === 'command') {
      const names = this.parseStringListOrSingle('command')
        .map((n) => n.trim().replace(/^[!/]/, '').toLowerCase())
        .filter(Boolean);
      if (names.length === 0) {
        throw new ParseError(kindTok.pos.line, kindTok.pos.column, '有効なコマンド名を指定してください');
      }
      let argVar: string | undefined;
      if (this.peek().type === 'LPAREN') {
        this.advance();
        argVar = this.expect('IDENT', undefined, '引数変数名を指定してください').value;
        this.expect('RPAREN', ')', "')' が必要です");
      }
      trigger = { kind: 'command', names, ...(argVar ? { argVar } : {}) };
    } else if (triggerKind === 'match' || triggerKind === 'exact') {
      const patterns = this.parseStringListOrSingle(triggerKind).filter((p) => p.length > 0);
      if (patterns.length === 0) {
        throw new ParseError(kindTok.pos.line, kindTok.pos.column, '空でない一致文字列を指定してください');
      }
      trigger = { kind: 'match', patterns, exact: triggerKind === 'exact' };
    } else if (triggerKind === 'regex') {
      const patternTok = this.expect('STRING', undefined, 'regex のパターン文字列を指定してください');
      if (!compileSafeRegex(patternTok.value)) {
        throw new ParseError(
          patternTok.pos.line,
          patternTok.pos.column,
          '正規表現が不正、長すぎる、または ReDoS の危険があるネスト量指定子を含んでいます'
        );
      }
      let captureVar: string | undefined;
      if (this.peek().type === 'LPAREN') {
        this.advance();
        captureVar = this.expect('IDENT', undefined, 'キャプチャ結果を受ける変数名を指定してください').value;
        this.expect('RPAREN', ')', "')' が必要です");
      } else if (this.peek().type === 'IDENT' && this.peek().value === 'as') {
        this.advance();
        captureVar = this.expect('IDENT', undefined, 'キャプチャ結果を受ける変数名を指定してください').value;
      }
      trigger = { kind: 'regex', pattern: patternTok.value, ...(captureVar ? { captureVar } : {}) };
    } else if (triggerKind === 'event') {
      const names = this.parseStringListOrSingle('event').map((s) => s.trim().toLowerCase()).filter(Boolean);
      if (names.length === 0) {
        throw new ParseError(kindTok.pos.line, kindTok.pos.column, 'イベント名を指定してください');
      }
      trigger = { kind: 'event', names };
    } else if (triggerKind === 'any') {
      trigger = { kind: 'any' };
    } else {
      throw new ParseError(
        kindTok.pos.line,
        kindTok.pos.column,
        `未知のトリガー '${triggerKind}' です（command / match / exact / regex / event / any のいずれか）`
      );
    }

    this.skipNewlines();
    const body = this.parseBlock();
    return { kind: 'OnStmt', trigger, body, pos };
  }

  private parseVarDecl(isConst: boolean): StmtNode {
    const pos = this.advance().pos;
    const nameTok = this.expect('IDENT', undefined, '変数名を指定してください');
    if (FORBIDDEN_PROPERTIES.has(nameTok.value)) {
      throw new ParseError(nameTok.pos.line, nameTok.pos.column, `予約された名前 '${nameTok.value}' は使えません`);
    }
    this.expect('OP', '=', "'=' で初期値を指定してください");
    const value = this.parseExpression();
    this.expectStatementEnd();
    return { kind: 'VarDecl', isConst, name: nameTok.value, value, pos };
  }

  private parseFnDecl(): StmtNode {
    const pos = this.expect('KEYWORD', 'fn').pos;
    const nameTok = this.expect('IDENT', undefined, '関数名を指定してください');
    if (FORBIDDEN_PROPERTIES.has(nameTok.value)) {
      throw new ParseError(nameTok.pos.line, nameTok.pos.column, `予約された関数名 '${nameTok.value}' は使えません`);
    }
    this.expect('LPAREN', '(', "'(' が必要です");
    const params: FnParam[] = [];
    this.skipNewlines();
    while (this.peek().type !== 'RPAREN' && this.peek().type !== 'EOF') {
      const paramName = this.expect('IDENT', undefined, '仮引数名が必要です').value;
      let defaultValue: ExprNode | undefined;
      if (this.peek().type === 'OP' && this.peek().value === '=') {
        this.advance();
        defaultValue = this.parseExpression();
      }
      params.push({ name: paramName, ...(defaultValue ? { defaultValue } : {}) });
      this.skipNewlines();
      if (this.peek().type === 'COMMA') {
        this.advance();
        this.skipNewlines();
      } else {
        break;
      }
    }
    this.expect('RPAREN', ')', "')' が必要です");
    this.skipNewlines();
    const body = this.parseBlock();
    return { kind: 'FnDecl', name: nameTok.value, params, body, pos };
  }

  private parseIfStmt(): StmtNode {
    const pos = this.expect('KEYWORD', 'if').pos;
    const condition = this.parseExpression();
    this.skipNewlines();
    const consequent = this.parseBlock();
    let alternate: StmtNode[] | undefined;

    // Look ahead across optional single newline for `else`
    const savedPos = this.pos;
    this.skipNewlines();
    if (this.peek().type === 'KEYWORD' && this.peek().value === 'else') {
      this.advance();
      this.skipNewlines();
      if (this.peek().type === 'KEYWORD' && this.peek().value === 'if') {
        alternate = [this.parseIfStmt()];
      } else {
        alternate = this.parseBlock();
      }
    } else {
      this.pos = savedPos;
    }
    return { kind: 'IfStmt', condition, consequent, ...(alternate ? { alternate } : {}), pos };
  }

  private parseWhileStmt(): StmtNode {
    const pos = this.expect('KEYWORD', 'while').pos;
    const condition = this.parseExpression();
    this.skipNewlines();
    const body = this.parseBlock();
    return { kind: 'WhileStmt', condition, body, pos };
  }

  private parseForStmt(): StmtNode {
    const pos = this.expect('KEYWORD', 'for').pos;
    const varName = this.expect('IDENT', undefined, 'ループ変数名が必要です').value;
    this.expect('KEYWORD', 'in', "`for 変数 in 配列` の形式で `in` が必要です");
    const iterable = this.parseExpression();
    this.skipNewlines();
    const body = this.parseBlock();
    return { kind: 'ForInStmt', varName, iterable, body, pos };
  }

  // --- Expressions (precedence climbing) ---

  private parseExpression(): ExprNode {
    return this.parseOr();
  }

  private parseOr(): ExprNode {
    let left = this.parseAnd();
    while (
      (this.peek().type === 'OP' && this.peek().value === '||') ||
      (this.peek().type === 'KEYWORD' && this.peek().value === 'or')
    ) {
      const tok = this.advance();
      const right = this.parseAnd();
      left = { kind: 'BinaryExpr', op: '||', left, right, pos: tok.pos };
    }
    return left;
  }

  private parseAnd(): ExprNode {
    let left = this.parseEquality();
    while (
      (this.peek().type === 'OP' && this.peek().value === '&&') ||
      (this.peek().type === 'KEYWORD' && this.peek().value === 'and')
    ) {
      const tok = this.advance();
      const right = this.parseEquality();
      left = { kind: 'BinaryExpr', op: '&&', left, right, pos: tok.pos };
    }
    return left;
  }

  private parseEquality(): ExprNode {
    let left = this.parseComparison();
    while (this.peek().type === 'OP' && (this.peek().value === '==' || this.peek().value === '!=')) {
      const tok = this.advance();
      const right = this.parseComparison();
      left = { kind: 'BinaryExpr', op: tok.value as '==' | '!=', left, right, pos: tok.pos };
    }
    return left;
  }

  private parseComparison(): ExprNode {
    let left = this.parseRange();
    while (
      this.peek().type === 'OP' &&
      (this.peek().value === '<' || this.peek().value === '<=' || this.peek().value === '>' || this.peek().value === '>=')
    ) {
      const tok = this.advance();
      const right = this.parseRange();
      left = { kind: 'BinaryExpr', op: tok.value as '<' | '<=' | '>' | '>=', left, right, pos: tok.pos };
    }
    return left;
  }

  private parseRange(): ExprNode {
    const left = this.parseAdditive();
    if (this.peek().type === 'DOTDOT') {
      const tok = this.advance();
      const right = this.parseAdditive();
      return { kind: 'RangeExpr', start: left, end: right, pos: tok.pos };
    }
    return left;
  }

  private parseAdditive(): ExprNode {
    let left = this.parseMultiplicative();
    while (this.peek().type === 'OP' && (this.peek().value === '+' || this.peek().value === '-')) {
      const tok = this.advance();
      const right = this.parseMultiplicative();
      left = { kind: 'BinaryExpr', op: tok.value as '+' | '-', left, right, pos: tok.pos };
    }
    return left;
  }

  private parseMultiplicative(): ExprNode {
    let left = this.parsePower();
    while (
      this.peek().type === 'OP' &&
      (this.peek().value === '*' || this.peek().value === '/' || this.peek().value === '%')
    ) {
      const tok = this.advance();
      const right = this.parsePower();
      left = { kind: 'BinaryExpr', op: tok.value as '*' | '/' | '%', left, right, pos: tok.pos };
    }
    return left;
  }

  private parsePower(): ExprNode {
    const left = this.parseUnary();
    if (this.peek().type === 'OP' && this.peek().value === '^') {
      const tok = this.advance();
      const right = this.parsePower();
      return { kind: 'BinaryExpr', op: '^', left, right, pos: tok.pos };
    }
    return left;
  }

  private parseUnary(): ExprNode {
    const tok = this.peek();
    if (tok.type === 'OP' && (tok.value === '-' || tok.value === '!')) {
      this.advance();
      return { kind: 'UnaryExpr', op: tok.value, expr: this.parseUnary(), pos: tok.pos };
    }
    if (tok.type === 'KEYWORD' && tok.value === 'not') {
      this.advance();
      return { kind: 'UnaryExpr', op: '!', expr: this.parseUnary(), pos: tok.pos };
    }
    return this.parsePostfix();
  }

  private parsePostfix(): ExprNode {
    let expr = this.parsePrimary();
    while (true) {
      const next = this.peek();
      if (next.type === 'LPAREN') {
        const pos = this.advance().pos;
        const args: ExprNode[] = [];
        this.skipNewlines();
        while (this.peek().type !== 'RPAREN' && this.peek().type !== 'EOF') {
          args.push(this.parseExpression());
          this.skipNewlines();
          if (this.peek().type === 'COMMA') {
            this.advance();
            this.skipNewlines();
          } else {
            break;
          }
        }
        this.expect('RPAREN', ')', "関数呼び出しの ')' が必要です");
        expr = { kind: 'CallExpr', callee: expr, args, pos };
        continue;
      }
      if (next.type === 'LBRACKET') {
        const pos = this.advance().pos;
        this.skipNewlines();
        const index = this.parseExpression();
        this.skipNewlines();
        this.expect('RBRACKET', ']', "添字の ']' が必要です");
        expr = { kind: 'IndexExpr', target: expr, index, pos };
        continue;
      }
      if (next.type === 'DOT') {
        const pos = this.advance().pos;
        const propTok = this.peek();
        if (propTok.type !== 'IDENT' && propTok.type !== 'KEYWORD') {
          throw new ParseError(propTok.pos.line, propTok.pos.column, "'.' の後にプロパティ名が必要です");
        }
        this.advance();
        expr = { kind: 'MemberExpr', target: expr, property: propTok.value, pos };
        continue;
      }
      break;
    }
    return expr;
  }

  private parsePrimary(): ExprNode {
    const tok = this.peek();

    if (tok.type === 'NUMBER') {
      this.advance();
      return { kind: 'NumberLiteral', value: Number(tok.value), pos: tok.pos };
    }
    if (tok.type === 'STRING') {
      this.advance();
      return { kind: 'StringLiteral', value: tok.value, pos: tok.pos };
    }
    if (tok.type === 'TEMPLATE_STRING') {
      this.advance();
      return this.parseTemplateString(tok);
    }
    if (tok.type === 'KEYWORD') {
      if (tok.value === 'true') {
        this.advance();
        return { kind: 'BooleanLiteral', value: true, pos: tok.pos };
      }
      if (tok.value === 'false') {
        this.advance();
        return { kind: 'BooleanLiteral', value: false, pos: tok.pos };
      }
      if (tok.value === 'null') {
        this.advance();
        return { kind: 'NullLiteral', pos: tok.pos };
      }
    }
    if (tok.type === 'IDENT') {
      this.advance();
      return { kind: 'Identifier', name: tok.value, pos: tok.pos };
    }
    if (tok.type === 'LPAREN') {
      this.advance();
      this.skipNewlines();
      const inner = this.parseExpression();
      this.skipNewlines();
      this.expect('RPAREN', ')', "')' が必要です");
      return inner;
    }
    if (tok.type === 'LBRACKET') {
      return this.parseListLiteral();
    }
    if (tok.type === 'LBRACE') {
      return this.parseMapLiteral();
    }

    throw new ParseError(
      tok.pos.line,
      tok.pos.column,
      `式の開始として予期しないトークン '${tok.value || tok.type}' があります`
    );
  }

  private parseListLiteral(): ExprNode {
    const pos = this.expect('LBRACKET', '[').pos;
    const elements: ExprNode[] = [];
    this.skipNewlines();
    while (this.peek().type !== 'RBRACKET' && this.peek().type !== 'EOF') {
      elements.push(this.parseExpression());
      this.skipNewlines();
      if (this.peek().type === 'COMMA') {
        this.advance();
        this.skipNewlines();
      } else {
        break;
      }
    }
    this.expect('RBRACKET', ']', "配列を閉じる ']' が必要です");
    return { kind: 'ListLiteral', elements, pos };
  }

  private parseMapLiteral(): ExprNode {
    const pos = this.expect('LBRACE', '{').pos;
    const entries: { key: string; value: ExprNode; pos: SourcePos }[] = [];
    this.skipNewlines();
    while (this.peek().type !== 'RBRACE' && this.peek().type !== 'EOF') {
      const keyTok = this.peek();
      let key: string;
      if (keyTok.type === 'IDENT' || keyTok.type === 'KEYWORD' || keyTok.type === 'STRING') {
        key = this.advance().value;
      } else {
        throw new ParseError(keyTok.pos.line, keyTok.pos.column, 'マップのキー名が必要です');
      }
      if (FORBIDDEN_PROPERTIES.has(key)) {
        throw new ParseError(keyTok.pos.line, keyTok.pos.column, `禁止されたキー名 '${key}' は使えません`);
      }
      this.expect('COLON', ':', "マップのキーの後に ':' が必要です");
      this.skipNewlines();
      const value = this.parseExpression();
      entries.push({ key, value, pos: keyTok.pos });
      this.skipNewlines();
      if (this.peek().type === 'COMMA') {
        this.advance();
        this.skipNewlines();
      } else {
        break;
      }
    }
    this.expect('RBRACE', '}', "マップを閉じる '}' が必要です");
    return { kind: 'MapLiteral', entries, pos };
  }

  private parseTemplateString(tok: Token): ExprNode {
    const raw = tok.value;
    const baseLine = tok.innerPos?.line ?? tok.pos.line;
    const baseCol = tok.innerPos?.column ?? tok.pos.column + 1;
    const parts: ExprNode[] = [];
    let literalBuf = '';
    let idx = 0;
    let curLine = baseLine;
    let curCol = baseCol;

    const stepPos = (ch: string) => {
      if (ch === '\n') {
        curLine++;
        curCol = 1;
      } else {
        curCol++;
      }
    };

    const flushLiteral = () => {
      if (literalBuf.length > 0) {
        parts.push({
          kind: 'StringLiteral',
          value: literalBuf.replace(/\u0000ESC_INTERP/g, '$'),
          pos: tok.pos,
        });
        literalBuf = '';
      }
    };

    while (idx < raw.length) {
      if (raw[idx] === '$' && raw[idx + 1] === '{') {
        flushLiteral();
        stepPos('$');
        stepPos('{');
        idx += 2;
        const exprStartLine = curLine;
        const exprStartCol = curCol;
        let depth = 1;
        let exprSrc = '';
        while (idx < raw.length && depth > 0) {
          const ch = raw[idx] ?? '';
          if (ch === '{') depth++;
          else if (ch === '}') {
            depth--;
            if (depth === 0) {
              stepPos('}');
              idx++;
              break;
            }
          }
          exprSrc += ch;
          stepPos(ch);
          idx++;
        }
        if (depth !== 0 || !exprSrc.trim()) {
          throw new ParseError(exprStartLine, exprStartCol, '文字列補間 `${...}` が空または閉じられていません');
        }
        const lexSub = tokenizeBotScript(exprSrc, exprStartLine, exprStartCol);
        if (!lexSub.ok) {
          const diags = (lexSub as LexFailure).diagnostics;
          const first = diags[0]!;
          throw new ParseError(first.line, first.column, first.message);
        }
        const subParser = new Parser((lexSub as LexResult).tokens);
        parts.push(subParser.parseSingleExpr());
      } else {
        const ch = raw[idx] ?? '';
        literalBuf += ch;
        stepPos(ch);
        idx++;
      }
    }
    flushLiteral();
    if (parts.length === 0) {
      return { kind: 'StringLiteral', value: '', pos: tok.pos };
    }
    if (parts.length === 1 && parts[0]?.kind === 'StringLiteral') {
      return parts[0];
    }
    return { kind: 'TemplateLiteral', parts, pos: tok.pos };
  }
}

export function parseBotScript(source: string): ParseResult {
  if (typeof source !== 'string') {
    return {
      ok: false,
      diagnostics: [{ line: 1, column: 1, message: 'ソースコードは文字列である必要があります' }],
    };
  }
  const lex = tokenizeBotScript(source);
  if (!lex.ok) {
    return { ok: false, diagnostics: (lex as LexFailure).diagnostics };
  }
  try {
    const parser = new Parser((lex as LexResult).tokens);
    const program = parser.parseProgram();
    return { ok: true, program };
  } catch (err) {
    if (err instanceof ParseError) {
      return {
        ok: false,
        diagnostics: [{ line: err.line, column: err.column, message: err.message }],
      };
    }
    return {
      ok: false,
      diagnostics: [
        {
          line: 1,
          column: 1,
          message: err instanceof Error ? err.message : '構文解析エラー',
        },
      ],
    };
  }
}
