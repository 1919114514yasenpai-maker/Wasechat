import type { BotScriptDiagnostic, SourcePos } from './ast.js';

export type TokenType =
  | 'NUMBER'
  | 'STRING'
  | 'TEMPLATE_STRING'
  | 'IDENT'
  | 'KEYWORD'
  | 'OP'
  | 'LPAREN'
  | 'RPAREN'
  | 'LBRACE'
  | 'RBRACE'
  | 'LBRACKET'
  | 'RBRACKET'
  | 'COMMA'
  | 'COLON'
  | 'DOT'
  | 'DOTDOT'
  | 'SEMI'
  | 'NEWLINE'
  | 'EOF';

export interface Token {
  type: TokenType;
  value: string;
  pos: SourcePos;
  /** Offset of the first character inside quotes for template strings. */
  innerPos?: SourcePos;
}

export const KEYWORDS = new Set<string>([
  'on',
  'let',
  'const',
  'fn',
  'if',
  'else',
  'for',
  'in',
  'while',
  'break',
  'continue',
  'return',
  'stop',
  'reply',
  'whisper',
  'send',
  'react',
  'card',
  'log',
  'true',
  'false',
  'null',
  'and',
  'or',
  'not',
]);

export interface LexResult {
  ok: true;
  tokens: Token[];
}

export interface LexFailure {
  ok: false;
  diagnostics: BotScriptDiagnostic[];
}

export function tokenizeBotScript(
  source: string,
  baseLine = 1,
  baseColumn = 1
): LexResult | LexFailure {
  const tokens: Token[] = [];
  const diagnostics: BotScriptDiagnostic[] = [];
  let i = 0;
  let line = baseLine;
  let column = baseColumn;

  const advance = (count = 1) => {
    for (let k = 0; k < count && i < source.length; k++) {
      if (source[i] === '\n') {
        line++;
        column = 1;
      } else {
        column++;
      }
      i++;
    }
  };

  const isIdentStart = (ch: string): boolean => /[A-Za-z_$]/.test(ch);
  const isIdentPart = (ch: string): boolean => /[A-Za-z0-9_$]/.test(ch);
  const isDigit = (ch: string): boolean => /[0-9]/.test(ch);

  while (i < source.length) {
    const ch = source[i] ?? '';

    if (ch === ' ' || ch === '\t' || ch === '\r') {
      advance();
      continue;
    }

    if (ch === '\n') {
      const pos: SourcePos = { line, column };
      advance();
      // Collapse consecutive newlines into one statement separator.
      const prev = tokens[tokens.length - 1];
      if (prev && prev.type !== 'NEWLINE') {
        tokens.push({ type: 'NEWLINE', value: '\n', pos });
      }
      continue;
    }

    // Comments: # ... or // ...
    if (ch === '#' || (ch === '/' && source[i + 1] === '/')) {
      while (i < source.length && source[i] !== '\n') {
        advance();
      }
      continue;
    }

    // Block comment: /* ... */
    if (ch === '/' && source[i + 1] === '*') {
      const startPos = { line, column };
      advance(2);
      let closed = false;
      while (i < source.length) {
        if (source[i] === '*' && source[i + 1] === '/') {
          advance(2);
          closed = true;
          break;
        }
        advance();
      }
      if (!closed) {
        diagnostics.push({
          line: startPos.line,
          column: startPos.column,
          message: 'ブロックコメント `/* ... */` が閉じられていません',
        });
        return { ok: false, diagnostics };
      }
      continue;
    }

    const pos: SourcePos = { line, column };

    // Numbers (integer / float)
    if (isDigit(ch)) {
      let raw = '';
      while (i < source.length && isDigit(source[i] ?? '')) {
        raw += source[i];
        advance();
      }
      if (source[i] === '.' && source[i + 1] !== '.' && isDigit(source[i + 1] ?? '')) {
        raw += '.';
        advance();
        while (i < source.length && isDigit(source[i] ?? '')) {
          raw += source[i];
          advance();
        }
      }
      tokens.push({ type: 'NUMBER', value: raw, pos });
      continue;
    }

    // Strings ("..." supports ${...} interpolation, '...' is raw literal)
    if (ch === '"' || ch === "'") {
      const quote = ch;
      advance();
      const innerPos: SourcePos = { line, column };
      let buf = '';
      let hasInterpolation = false;
      let closed = false;
      let interpDepth = 0;

      while (i < source.length) {
        const cur = source[i] ?? '';
        if (cur === '\\' && i + 1 < source.length) {
          const next = source[i + 1] ?? '';
          if (quote === '"' && next === '$' && source[i + 2] === '{') {
            // Preserve escaped \${ marker for parser to emit literal ${
            buf += '\u0000ESC_INTERP';
            advance(2);
            continue;
          }
          advance();
          const esc = source[i] ?? '';
          if (esc === 'n') buf += '\n';
          else if (esc === 't') buf += '\t';
          else if (esc === 'r') buf += '\r';
          else if (esc === '\\') buf += '\\';
          else if (esc === quote) buf += quote;
          else buf += '\\' + esc;
          advance();
          continue;
        }
        if (quote === '"' && cur === '$' && source[i + 1] === '{') {
          hasInterpolation = true;
          interpDepth = 1;
          buf += '${';
          advance(2);
          while (i < source.length && interpDepth > 0) {
            const ic = source[i] ?? '';
            if (ic === '{') interpDepth++;
            else if (ic === '}') interpDepth--;
            buf += ic;
            advance();
          }
          continue;
        }
        if (cur === quote) {
          advance();
          closed = true;
          break;
        }
        buf += cur;
        advance();
      }

      if (!closed) {
        diagnostics.push({
          line: pos.line,
          column: pos.column,
          message: '文字列リテラルが閉じられていません',
        });
        return { ok: false, diagnostics };
      }

      tokens.push({
        type: hasInterpolation ? 'TEMPLATE_STRING' : 'STRING',
        value: hasInterpolation ? buf : buf.replace(/\u0000ESC_INTERP/g, '$'),
        pos,
        innerPos,
      });
      continue;
    }

    // Identifiers and keywords
    if (isIdentStart(ch)) {
      let ident = '';
      while (i < source.length && isIdentPart(source[i] ?? '')) {
        ident += source[i];
        advance();
      }
      if (KEYWORDS.has(ident)) {
        tokens.push({ type: 'KEYWORD', value: ident, pos });
      } else {
        tokens.push({ type: 'IDENT', value: ident, pos });
      }
      continue;
    }

    // Two-character operators & range
    const two = source.slice(i, i + 2);
    if (two === '..') {
      advance(2);
      tokens.push({ type: 'DOTDOT', value: '..', pos });
      continue;
    }
    if (
      two === '==' ||
      two === '!=' ||
      two === '<=' ||
      two === '>=' ||
      two === '&&' ||
      two === '||' ||
      two === '+=' ||
      two === '-=' ||
      two === '*=' ||
      two === '/='
    ) {
      advance(2);
      tokens.push({ type: 'OP', value: two, pos });
      continue;
    }

    // Single-character punctuation & operators
    if (ch === '(') { advance(); tokens.push({ type: 'LPAREN', value: '(', pos }); continue; }
    if (ch === ')') { advance(); tokens.push({ type: 'RPAREN', value: ')', pos }); continue; }
    if (ch === '{') { advance(); tokens.push({ type: 'LBRACE', value: '{', pos }); continue; }
    if (ch === '}') { advance(); tokens.push({ type: 'RBRACE', value: '}', pos }); continue; }
    if (ch === '[') { advance(); tokens.push({ type: 'LBRACKET', value: '[', pos }); continue; }
    if (ch === ']') { advance(); tokens.push({ type: 'RBRACKET', value: ']', pos }); continue; }
    if (ch === ',') { advance(); tokens.push({ type: 'COMMA', value: ',', pos }); continue; }
    if (ch === ':') { advance(); tokens.push({ type: 'COLON', value: ':', pos }); continue; }
    if (ch === '.') { advance(); tokens.push({ type: 'DOT', value: '.', pos }); continue; }
    if (ch === ';') { advance(); tokens.push({ type: 'SEMI', value: ';', pos }); continue; }
    if (
      ch === '+' ||
      ch === '-' ||
      ch === '*' ||
      ch === '/' ||
      ch === '%' ||
      ch === '^' ||
      ch === '=' ||
      ch === '<' ||
      ch === '>' ||
      ch === '!'
    ) {
      advance();
      tokens.push({ type: 'OP', value: ch, pos });
      continue;
    }

    diagnostics.push({
      line: pos.line,
      column: pos.column,
      message: `予期しない文字 '${ch}' があります`,
    });
    return { ok: false, diagnostics };
  }

  tokens.push({ type: 'EOF', value: '', pos: { line, column } });
  return { ok: true, tokens };
}
