import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { compileWaseScript, WASESCRIPT_TEMPLATES } from './index';

// Minimal assert shim so the standalone node:test suite runs under Jest.
const assert = {
  equal: (a: unknown, b: unknown, msg?: string) => expect(a).toBe(b),
  deepEqual: (a: unknown, b: unknown) => expect(a).toEqual(b),
  match: (a: string, re: RegExp) => expect(a).toMatch(re),
  ok: (v: unknown, msg?: string) => expect(v).toBeTruthy(),
};
void assert;

// Test harness mimicking selfBotSandbox.ts: code is a JS function body
// receiving (msg, ctx). This eval-equivalent exists ONLY in tests; the
// compiler itself never evaluates user code.
interface RunResult {
  replies: string[];
  logs: string[];
  state: Record<string, unknown>;
  error?: string;
}

function run(source: string, text: string, state: Record<string, unknown> = {}): RunResult {
  const compiled = compileWaseScript(source);
  if (!compiled.ok) {
    return { replies: [], logs: [], state, error: compiled.diagnostics[0].message };
  }
  const replies: string[] = [];
  const logs: string[] = [];
  const storeObj: Record<string, unknown> = JSON.parse(JSON.stringify(state));
  const ctx = {
    reply: (t: string) => {
      if (replies.length < 3 && String(t).trim()) replies.push(String(t).slice(0, 800));
    },
    log: (v: unknown) => {
      if (logs.length < 5) logs.push(String(v).slice(0, 200));
    },
    store: {
      get: (k: string) =>
        Object.prototype.hasOwnProperty.call(storeObj, k) ? storeObj[k] : undefined,
      set: (k: string, v: unknown) => {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') return;
        storeObj[k] = v;
      },
      del: (k: string) => {
        delete storeObj[k];
      },
    },
  };
  const msg = Object.freeze({
    roomId: 'dm_test',
    roomType: 'dm',
    text,
    userId: 'mutsu',
    now: 1798281591000,
  });
  try {
    const fn = new Function('msg', 'ctx', '"use strict";\n' + String(compiled.output));
    fn(msg, ctx);
    return { replies, logs, state: storeObj };
  } catch (err) {
    return { replies, logs, state: storeObj, error: err instanceof Error ? err.message : String(err) };
  }
}

const template = (id: string): string => {
  const t = WASESCRIPT_TEMPLATES.find((x) => x.id === id);
  assert.ok(t, `template ${id}`);
  return t.code;
};

test('all four ported templates compile', () => {
  for (const t of WASESCRIPT_TEMPLATES) {
    const r = compileWaseScript(t.code);
    assert.equal(r.ok, true, t.id);
  }
});

test('greeting template', () => {
  assert.deepEqual(run(template('greeting'), '!hello').replies, ['こんにちは、mutsu さん！']);
  assert.deepEqual(run(template('greeting'), 'おはよ').replies, ['こんにちは、mutsu さん！']);
  assert.deepEqual(run(template('greeting'), 'やっほー').replies, []);
});

test('counter template persists state across runs', () => {
  const first = run(template('counter'), '!count');
  assert.deepEqual(first.replies, ['カウント: 1 回目']);
  const second = run(template('counter'), '!count', first.state);
  assert.deepEqual(second.replies, ['カウント: 2 回目']);
  const reset = run(template('counter'), '!reset', second.state);
  assert.deepEqual(reset.replies, ['カウントをリセットしました']);
  assert.equal(reset.state.hits, 0);
});

test('gacha template picks from pool', () => {
  const r = run(template('gacha'), '!gacha');
  assert.equal(r.replies.length, 1);
  assert.match(r.replies[0], /^結果: (UR ★5|SR ★4|R ★3|N ★2)$/);
});

test('formatter template with args', () => {
  assert.deepEqual(run(template('formatter'), '!upper hello').replies, ['HELLO']);
  assert.deepEqual(run(template('formatter'), '!rev abc').replies, ['cba']);
  assert.deepEqual(run(template('formatter'), '!upper').replies, []);
});

test('functions, recursion, closures, interpolation', () => {
  const src = `
    fn fib(n) {
      if n < 2 { return n }
      return fib(n - 1) + fib(n - 2)
    }
    let double = fn(x) => x * 2
    on command "!fib" {
      reply("fib(10)={fib(10)} double={double(21)}")
    }`;
  assert.deepEqual(run(src, '!fib').replies, ['fib(10)=55 double=42']);
});

test('for / range / arrays / maps / match', () => {
  const src = `
    on command "!sum" {
      let total = 0
      for i in 1..5 { total += i }
      let scores = {a: 10, b: 20}
      let label = "?"
      match total {
        10 => { label = "ten" }
        _ => { label = "other" }
      }
      reply("{total} {scores.a + scores["b"]} {label} {len(keys(scores))}")
    }`;
  assert.deepEqual(run(src, '!sum').replies, ['10 30 ten 2']);
});

test('string/array methods and builtins', () => {
  const src = `
    on command "!t" {
      let parts = split(args)
      let up = parts.map(fn(w) => upper(w))
      reply(join(sort(up), "-"))
    }`;
  assert.deepEqual(run(src, '!t banana apple cherry').replies, ['APPLE-BANANA-CHERRY']);
});

test('try/catch and throw', () => {
  const src = `
    on command "!div" {
      try {
        let x = 10 / num(args)
        reply("{x}")
      } catch e {
        reply("エラー: {e}")
      }
    }`;
  assert.deepEqual(run(src, '!div 0').replies, ['エラー: 0で割ることはできません']);
  assert.deepEqual(run(src, '!div 4').replies, ['2.5']);
});

test('syntax error reports line and column', () => {
  const r = compileWaseScript('let x = 1\nif x > { reply(x) }');
  assert.equal(r.ok, false);
  if (!r.ok) {
    assert.equal(r.diagnostics[0].line, 2);
    assert.ok(r.diagnostics[0].column >= 1);
  }
});

test('undefined variable is a compile error', () => {
  const r = compileWaseScript('reply(unknownName)');
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.diagnostics[0].message, /未定義/);
});

test('reserved names cannot be redeclared', () => {
  assert.equal(compileWaseScript('let reply = 1').ok, false);
  assert.equal(compileWaseScript('let len = 1').ok, false);
  assert.equal(compileWaseScript('const x = 1\nx = 2').ok, false);
});

test('infinite loop hits the step limit instead of hanging', () => {
  const r = run('while true { let x = 1 }', 'hi');
  assert.match(r.error ?? '', /ステップ上限/);
});

test('deep recursion hits the depth limit', () => {
  const r = run('fn f(n) { return f(n + 1) }\nreply(f(0))', 'hi');
  assert.match(r.error ?? '', /再帰の深さ上限|ステップ上限/);
});

test('prototype pollution paths are blocked', () => {
  const r1 = run('let m = {}\nm["__proto__"] = {polluted: true}\nreply("done")', 'hi');
  assert.match(r1.error ?? '', /使えないキー/);
  const r2 = run('reply(msg.constructor)', 'hi');
  assert.deepEqual(r2.replies, []); // null -> empty reply is dropped by sandbox rules
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
  const r3 = run('store.set("__proto__", 1)', 'hi');
  assert.match(r3.error ?? '', /使えないキー/);
});

test('no access to host globals by name', () => {
  // window / document / fetch / localStorage are simply undefined names
  for (const name of ['window', 'document', 'fetch', 'localStorage', 'globalThis', 'eval']) {
    assert.equal(compileWaseScript(`reply(${name})`).ok, false, name);
  }
});

test('output size warning over the v1 sandbox limit', () => {
  const r = compileWaseScript('reply("hi")');
  assert.equal(r.ok, true);
  if (r.ok) {
    // runtime prelude alone is documented; warning appears iff over 8000
    const over = String(r.output).length > 8000;
    assert.equal((r.diagnostics ?? []).some((d) => d.severity === 'warning'), over);
  }
});

test('japanese identifiers and comments', () => {
  const src = `
    # コメント
    let 名前 = msg.userId // 行コメント
    on command "!hi" { reply("やっほー、{名前}！") }`;
  assert.deepEqual(run(src, '!hi').replies, ['やっほー、mutsu！']);
});

test('examples compile within the v1 sandbox limit and run', () => {
  for (const f of ['examples/todo.wase', 'examples/quiz.wase']) {
    const src = readFileSync(join(__dirname, f), 'utf8');
    const r = compileWaseScript(src);
    assert.equal(r.ok, true, f);
    if (r.ok) assert.ok(String(r.output).length <= 8000, `${f}: ${String(r.output).length}`);
  }
  for (const t of WASESCRIPT_TEMPLATES) {
    const r = compileWaseScript(t.code);
    assert.equal(r.ok, true, t.id);
    if (r.ok) assert.ok(String(r.output).length <= 8000, t.id);
  }
});

test('todo example flow', () => {
  const src = readFileSync(join(__dirname, 'examples/todo.wase'), 'utf8');
  let r = run(src, '!todo add 牛乳を買う');
  assert.deepEqual(r.replies, ['追加しました（全1件）']);
  r = run(src, '!todo add レポート', r.state);
  r = run(src, '!todo', r.state);
  assert.deepEqual(r.replies, ['1. 牛乳を買う\n2. レポート']);
  r = run(src, '!todo done 1', r.state);
  assert.deepEqual(r.replies, ['完了にしました（残り1件）']);
});

test('quiz example flow', () => {
  const src = readFileSync(join(__dirname, 'examples/quiz.wase'), 'utf8');
  const q = run(src, '!quiz');
  assert.equal(q.replies.length, 1);
  const answer = q.state.quizAnswer as string;
  assert.ok(answer);
  const a = run(src, answer, q.state);
  assert.deepEqual(a.replies, ['正解！ 通算 1 問正解']);
});
