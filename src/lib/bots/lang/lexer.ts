import { CompileError } from './types';

export type StringPart =
  | { text: string }
  | { source: string; line: number; column: number };

export interface Token {
  type: 'num' | 'str' | 'ident' | 'punct' | 'eof';
  value: string;
  parts?: StringPart[]; // for str
  line: number;
  column: number;
}

const IDENT_START = /[\p{L}_]/u;
const IDENT_PART = /[\p{L}\p{N}_]/u;
const MULTI = ['==', '!=', '<=', '>=', '&&', '||', '+=', '-=', '*=', '/=', '%=', '=>', '..'];
const SINGLE = new Set('+-*/%<>=!(){}[],:;.'.split(''));

export function tokenize(src: string, lineOffset = 0, colOffset = 0): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  let line = 1 + lineOffset;
  let col = 1 + colOffset;

  const err = (msg: string, l = line, c = col): never => {
    throw new CompileError(msg, l, c);
  };
  const advance = (n: number): void => {
    for (let k = 0; k < n; k++) {
      if (src[i] === '\n') {
        line++;
        col = 1;
      } else {
        col++;
      }
      i++;
    }
  };

  while (i < src.length) {
    const ch = src[i];
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
      advance(1);
      continue;
    }
    // comments
    if ((ch === '/' && src[i + 1] === '/') || ch === '#') {
      while (i < src.length && src[i] !== '\n') advance(1);
      continue;
    }
    if (ch === '/' && src[i + 1] === '*') {
      const sl = line;
      const sc = col;
      advance(2);
      let closed = false;
      while (i < src.length) {
        if (src[i] === '*' && src[i + 1] === '/') {
          advance(2);
          closed = true;
          break;
        }
        advance(1);
      }
      if (!closed) err('ブロックコメントが閉じていません', sl, sc);
      continue;
    }

    const startLine = line;
    const startCol = col;

    // numbers
    if (ch >= '0' && ch <= '9') {
      let text = '';
      while (i < src.length && src[i] >= '0' && src[i] <= '9') {
        text += src[i];
        advance(1);
      }
      // fraction, but not the range operator ".."
      if (src[i] === '.' && src[i + 1] !== '.' && src[i + 1] >= '0' && src[i + 1] <= '9') {
        text += '.';
        advance(1);
        while (i < src.length && src[i] >= '0' && src[i] <= '9') {
          text += src[i];
          advance(1);
        }
      }
      tokens.push({ type: 'num', value: text, line: startLine, column: startCol });
      continue;
    }

    // strings
    if (ch === '"' || ch === "'") {
      const quote = ch;
      advance(1);
      const parts: StringPart[] = [];
      let buf = '';
      let closed = false;
      while (i < src.length) {
        const c = src[i];
        if (c === quote) {
          advance(1);
          closed = true;
          break;
        }
        if (c === '\n') err('文字列の中で改行はできません（\\n を使ってください）', startLine, startCol);
        if (c === '\\') {
          const n = src[i + 1];
          const map: Record<string, string> = {
            n: '\n', t: '\t', r: '\r', '\\': '\\', '"': '"', "'": "'", '{': '{', '}': '}',
          };
          if (n === undefined || !(n in map)) err(`不明なエスケープです: \\${n ?? ''}`);
          buf += map[n];
          advance(2);
          continue;
        }
        if (quote === '"' && c === '{') {
          // interpolation {expr}
          if (buf) parts.push({ text: buf });
          buf = '';
          advance(1);
          const exprLine = line;
          const exprCol = col;
          let depth = 1;
          let inner = '';
          while (i < src.length && depth > 0) {
            const d = src[i];
            if (d === '"' || d === "'") {
              // copy nested string verbatim
              inner += d;
              advance(1);
              while (i < src.length && src[i] !== d) {
                if (src[i] === '\\') {
                  inner += src[i];
                  advance(1);
                }
                if (i < src.length) {
                  inner += src[i];
                  advance(1);
                }
              }
              if (i < src.length) {
                inner += src[i];
                advance(1);
              }
              continue;
            }
            if (d === '{') depth++;
            if (d === '}') {
              depth--;
              if (depth === 0) {
                advance(1);
                break;
              }
            }
            inner += d;
            advance(1);
          }
          if (depth !== 0) err('文字列の { } が閉じていません', startLine, startCol);
          if (!inner.trim()) err('文字列の { } の中が空です', exprLine, exprCol);
          parts.push({ source: inner, line: exprLine, column: exprCol });
          continue;
        }
        buf += c;
        advance(1);
      }
      if (!closed) err('文字列が閉じていません', startLine, startCol);
      if (buf || parts.length === 0) parts.push({ text: buf });
      tokens.push({ type: 'str', value: '', parts, line: startLine, column: startCol });
      continue;
    }

    // identifiers / keywords
    if (IDENT_START.test(ch)) {
      let text = '';
      while (i < src.length && IDENT_PART.test(src[i])) {
        text += src[i];
        advance(1);
      }
      tokens.push({ type: 'ident', value: text, line: startLine, column: startCol });
      continue;
    }

    const two = src.slice(i, i + 2);
    if (MULTI.includes(two)) {
      tokens.push({ type: 'punct', value: two, line: startLine, column: startCol });
      advance(2);
      continue;
    }
    if (SINGLE.has(ch)) {
      tokens.push({ type: 'punct', value: ch, line: startLine, column: startCol });
      advance(1);
      continue;
    }
    err(`使用できない文字です: ${ch}`);
  }

  tokens.push({ type: 'eof', value: '', line, column: col });
  return tokens;
}
