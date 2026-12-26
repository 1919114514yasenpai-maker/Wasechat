import { BUILTIN_NAMES, HOST_NAMES, KEYWORDS } from './builtins';
import { CompileError } from './types';
import type { Expr, Program, Stmt } from './ast';

interface Binding {
  mutable: boolean;
  kind: 'host' | 'builtin' | 'user';
}

const RESERVED = new Set<string>([...HOST_NAMES, ...BUILTIN_NAMES, ...KEYWORDS]);

export function check(program: Program): void {
  const scopes: Map<string, Binding>[] = [new Map()];
  for (const n of HOST_NAMES) scopes[0].set(n, { mutable: false, kind: 'host' });
  for (const n of BUILTIN_NAMES) scopes[0].set(n, { mutable: false, kind: 'builtin' });

  let loopDepth = 0;
  let fnDepth = 0;

  const lookup = (name: string): Binding | undefined => {
    for (let i = scopes.length - 1; i >= 0; i--) {
      const b = scopes[i].get(name);
      if (b) return b;
    }
    return undefined;
  };

  const declare = (name: string, mutable: boolean, line: number, column: number): void => {
    if (RESERVED.has(name)) {
      throw new CompileError(`「${name}」は予約語・組み込み名なので変数名に使えません`, line, column);
    }
    const scope = scopes[scopes.length - 1];
    if (scope.has(name)) {
      throw new CompileError(`「${name}」はこのスコープで既に宣言されています`, line, column);
    }
    scope.set(name, { mutable, kind: 'user' });
  };

  const withScope = (fn: () => void): void => {
    scopes.push(new Map());
    try {
      fn();
    } finally {
      scopes.pop();
    }
  };

  function checkExpr(e: Expr): void {
    switch (e.kind) {
      case 'number':
      case 'bool':
      case 'null':
        return;
      case 'string':
        for (const p of e.parts) if (typeof p !== 'string') checkExpr(p);
        return;
      case 'ident': {
        if (!lookup(e.name)) {
          throw new CompileError(
            `未定義の名前です: 「${e.name}」（let で宣言するか、スペルを確認してください）`,
            e.line, e.column,
          );
        }
        return;
      }
      case 'array':
        e.items.forEach(checkExpr);
        return;
      case 'map':
        for (const en of e.entries) {
          if (en.key === '__proto__' || en.key === 'constructor' || en.key === 'prototype') {
            throw new CompileError(`マップのキー「${en.key}」は使えません`, e.line, e.column);
          }
          checkExpr(en.value);
        }
        return;
      case 'unary':
        checkExpr(e.expr);
        return;
      case 'binary':
        checkExpr(e.left);
        checkExpr(e.right);
        return;
      case 'range':
        checkExpr(e.from);
        checkExpr(e.to);
        return;
      case 'call':
        checkExpr(e.callee);
        e.args.forEach(checkExpr);
        return;
      case 'member':
        checkExpr(e.object);
        return;
      case 'index':
        checkExpr(e.object);
        checkExpr(e.index);
        return;
      case 'lambda':
        fnDepth++;
        withScope(() => {
          for (const p of e.params) declare(p, true, e.line, e.column);
          if (e.exprBody) checkExpr(e.exprBody);
          else checkBlock(e.body);
        });
        fnDepth--;
        return;
    }
  }

  function checkBlock(stmts: Stmt[]): void {
    // function declarations are hoisted within their block
    for (const s of stmts) {
      if (s.kind === 'fn') declare(s.name, false, s.line, s.column);
    }
    for (const s of stmts) checkStmt(s, false);
  }

  function checkStmt(s: Stmt, topLevel: boolean): void {
    switch (s.kind) {
      case 'let': {
        // allow a lambda to refer to itself (recursion through the variable)
        if (s.value && s.value.kind === 'lambda') {
          declare(s.name, s.mutable, s.line, s.column);
          checkExpr(s.value);
        } else {
          if (s.value) checkExpr(s.value);
          declare(s.name, s.mutable, s.line, s.column);
        }
        return;
      }
      case 'assign': {
        if (s.target.kind === 'ident') {
          const b = lookup(s.target.name);
          if (!b) {
            throw new CompileError(
              `未定義の変数への代入です: 「${s.target.name}」（先に let で宣言してください）`,
              s.line, s.column,
            );
          }
          if (b.kind !== 'user' || !b.mutable) {
            throw new CompileError(`「${s.target.name}」には代入できません`, s.line, s.column);
          }
        } else {
          checkExpr(s.target);
        }
        checkExpr(s.value);
        return;
      }
      case 'expr':
        checkExpr(s.expr);
        return;
      case 'if':
        checkExpr(s.cond);
        withScope(() => checkBlock(s.then));
        if (s.otherwise) withScope(() => checkBlock(s.otherwise as Stmt[]));
        return;
      case 'while':
        checkExpr(s.cond);
        loopDepth++;
        withScope(() => checkBlock(s.body));
        loopDepth--;
        return;
      case 'for':
        checkExpr(s.iterable);
        loopDepth++;
        withScope(() => {
          declare(s.name, true, s.line, s.column);
          checkBlock(s.body);
        });
        loopDepth--;
        return;
      case 'fn':
        fnDepth++;
        withScope(() => {
          for (const p of s.params) declare(p, true, s.line, s.column);
          checkBlock(s.body);
        });
        fnDepth--;
        return;
      case 'return':
        if (s.value) checkExpr(s.value);
        return;
      case 'break':
      case 'continue':
        if (loopDepth === 0) {
          throw new CompileError(`${s.kind} はループの外では使えません`, s.line, s.column);
        }
        return;
      case 'try':
        withScope(() => checkBlock(s.body));
        withScope(() => {
          declare(s.catchName, true, s.line, s.column);
          checkBlock(s.catchBody);
        });
        return;
      case 'throw':
        checkExpr(s.value);
        return;
      case 'onCommand':
        if (!topLevel) {
          throw new CompileError('on command はトップレベルにだけ書けます', s.line, s.column);
        }
        withScope(() => {
          declare('args', false, s.line, s.column);
          checkBlock(s.body);
        });
        return;
      case 'onMessage':
        if (!topLevel) {
          throw new CompileError('on message はトップレベルにだけ書けます', s.line, s.column);
        }
        withScope(() => checkBlock(s.body));
        return;
      case 'match':
        checkExpr(s.subject);
        for (const arm of s.arms) {
          if (arm.pattern) checkExpr(arm.pattern);
          withScope(() => checkBlock(arm.body));
        }
        return;
      case 'block':
        withScope(() => checkBlock(s.body));
        return;
    }
  }

  // top level: hoist fn declarations, then check each statement as top-level
  for (const s of program.body) {
    if (s.kind === 'fn') declare(s.name, false, s.line, s.column);
  }
  for (const s of program.body) checkStmt(s, true);
  void fnDepth;
}
