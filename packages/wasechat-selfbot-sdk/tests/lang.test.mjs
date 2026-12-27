import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOTSCRIPT_HEADER_PREFIX,
  BOTSCRIPT_TEMPLATES,
  compileBotScriptToJs,
  createBotRunner,
  createBotScriptCompiler,
  createMockSelfBotContext,
  fromDiscordMessageLike,
  fromGenericWebhook,
  fromLineWebhookEvent,
  fromSlackEventLike,
  fromWaseChatContext,
  isBotScriptSource,
  parseBotScript,
  runBotScript,
  stripBotScriptHeader,
  withBotScriptHeader,
} from '../dist/index.js';
import * as langEntry from '../dist/lang/index.js';
import * as adaptersEntry from '../dist/lang/adapters.js';

function evalCompiledWithMock(jsCode, mockOpts = {}) {
  const harness = createMockSelfBotContext(mockOpts);
  let error = null;
  let ok = true;
  try {
    const fn = new Function('msg', 'ctx', '"use strict";\n' + jsCode);
    fn(harness.msg, harness.ctx);
  } catch (err) {
    ok = false;
    error = err instanceof Error ? err.message : String(err);
  }
  const res = harness.getResult(ok, error ?? undefined);
  return res;
}

test('selfbot-lang header helpers detect, prepend, and strip cleanly', () => {
  assert.equal(isBotScriptSource('#!selfbot-lang\non command "hi" {}'), true);
  assert.equal(isBotScriptSource('#!botscript\non command "hi" {}'), true);
  assert.equal(isBotScriptSource('  // @lang selfbot-lang\nreply "ok"'), true);
  assert.equal(isBotScriptSource('ctx.reply("js");'), false);

  const wrapped = withBotScriptHeader('reply "hello"');
  assert.equal(wrapped.startsWith(`${BOTSCRIPT_HEADER_PREFIX}\n`), true);
  assert.equal(isBotScriptSource(wrapped), true);
  assert.equal(withBotScriptHeader(wrapped), wrapped);
  assert.equal(stripBotScriptHeader(wrapped), 'reply "hello"');
});

test('General-purpose constructs: variables, templates, lists, maps, ranges, loops, and functions', () => {
  const code = `#!botscript
const TAX = 2
fn factorial(n, acc = 1) {
  if n <= 1 {
    return acc
  }
  return factorial(n - 1, acc * n)
}

on command "calc" (args) {
  let sum = 0
  for i in 1..5 {
    if i == 3 { continue }
    sum += i
  }
  let rev = []
  for j in 3..1 {
    push(rev, j)
  }
  let n = 0
  let wsum = 0
  while n < 5 {
    n += 1
    if n == 4 { break }
    wsum += n
  }
  let item = { name: "potion", price: 100 }
  item.price *= TAX
  item.price /= 2
  let fact5 = factorial(5)
  let raw = 'literal \${not_expanded}'
  reply "\${item.name}=\${item.price}, sum=\${sum}, wsum=\${wsum}, fact=\${fact5}, rev=\${join(rev, '-')}, raw=\${raw}"
}`;

  const ev = fromGenericWebhook({
    platform: 'discord',
    channelId: 'c1',
    userId: 'u1',
    userName: 'Alice',
    text: '!calc extra',
  });

  const res = runBotScript(code, ev);
  assert.equal(res.ok, true, res.error);
  assert.deepEqual(res.replies, [
    'potion=100, sum=12, wsum=6, fact=120, rev=3-2-1, raw=literal ${not_expanded}',
  ]);

  // Compiled JS matches interpreter output
  const compiled = compileBotScriptToJs(code);
  assert.equal(compiled.ok, true);
  assert.ok(compiled.output.length < 13000, `compiled preamble + program should stay compact (${compiled.output.length})`);
  const jsRes = evalCompiledWithMock(compiled.output, { text: '!calc extra', userId: 'u1', roomId: 'dm_1' });
  assert.equal(jsRes.ok, true, jsRes.error);
  assert.deepEqual(jsRes.replies, res.replies);
});

test('Bot triggers: command aliases, match, exact, regex capture, event, and stop', () => {
  const code = `#!botscript
on command ["hi", "hello"] (a) {
  reply "cmd:\${command}:\${join(a, '|')}"
  stop
}
on exact "ping" {
  reply "pong"
  stop
}
on match ["coffee", "tea"] {
  reply "drink"
}
on regex "order\\s+(\\d+)" as m {
  reply "qty=\${m[1]}"
}
on event "reaction_add" {
  react "👍"
  log "reacted by \${user.name}"
}
on any {
  send "always:\${event.type}"
}`;

  const cmdEv = fromWaseChatContext({ roomId: 'dm_1', userId: 'bob', text: '/HELLO world 42' });
  const r1 = runBotScript(code, cmdEv);
  assert.equal(r1.ok, true);
  assert.deepEqual(r1.replies, ['cmd:hello:world|42']);
  assert.equal(r1.stopped, true);

  const exactEv = fromWaseChatContext({ roomId: 'dm_1', userId: 'bob', text: '  PING  ' });
  const r2 = runBotScript(code, exactEv);
  assert.deepEqual(r2.replies, ['pong']);

  const matchRegexEv = fromWaseChatContext({ roomId: 'dm_1', userId: 'bob', text: 'Want tea order 7 pls' });
  const r3 = runBotScript(code, matchRegexEv);
  assert.deepEqual(r3.replies, ['drink', 'qty=7', 'always:message']);

  const reactEv = fromGenericWebhook({
    platform: 'slack',
    eventType: 'reaction_add',
    channelId: 'C9',
    userId: 'U1',
    userName: 'Ken',
  });
  const r4 = runBotScript(code, reactEv);
  assert.equal(r4.ok, true);
  assert.deepEqual(r4.reactions, ['👍']);
  assert.deepEqual(r4.replies, ['always:reaction_add']);
  assert.deepEqual(r4.logs, ['reacted by Ken']);
});

test('Bot features: store scoping, cooldowns, roles, whisper, dice roll, pick, rand, and cards', () => {
  const code = `#!botscript
on command "admin" {
  if !has_role("moderator") {
    whisper "権限がありません"
    stop
  }
  reply "OK \${user.name}"
}
on command "hit" {
  if !cooldown(store.userKey("hit"), 5) {
    let rem = cooldown_remaining(store.userKey("hit"), 5)
    whisper "wait:\${rem}"
    stop
  }
  let n = store.inc(store.userKey("count"), 1)
  let d = roll("2d6")
  let p = pick(["A", "B", "C"])
  let r = rand(1, 3)
  card {
    title: "Result",
    body: "count=\${n} roll=\${d.total} pick=\${p} rand=\${r}",
    buttons: [{ id: "again", label: "Retry" }]
  }
}`;

  const denied = runBotScript(
    code,
    fromDiscordMessageLike({
      channelId: '100',
      guildId: 'g1',
      content: '!admin',
      author: { id: 'u1', username: 'guest' },
      member: { roles: ['member'] },
    })
  );
  assert.equal(denied.ok, true);
  assert.deepEqual(denied.whispers, ['権限がありません']);
  assert.deepEqual(denied.replies, []);

  const granted = runBotScript(
    code,
    fromDiscordMessageLike({
      channelId: '100',
      guildId: 'g1',
      content: '!admin',
      author: { id: 'u2', username: 'boss', globalName: 'Boss' },
      member: { roles: { cache: { map: (fn) => [{ name: 'Moderator' }].map(fn) } } },
    })
  );
  assert.deepEqual(granted.replies, ['OK Boss']);

  const runner = createBotRunner(code);
  const t0 = 1_700_000_000_000;
  const hit1 = runner.runWebhook({
    platform: 'line',
    channelId: 'G1',
    userId: 'U9',
    text: '!hit',
    timestamp: t0,
  });
  assert.equal(hit1.ok, true);
  assert.equal(hit1.cards.length, 1);
  assert.equal(hit1.cards[0].title, 'Result');
  assert.match(hit1.cards[0].body, /^count=1 roll=\d+ pick=[ABC] rand=[123]$/);
  assert.equal(hit1.cards[0].buttons?.[0]?.label, 'Retry');

  const hit2 = runner.runWebhook({
    platform: 'line',
    channelId: 'G1',
    userId: 'U9',
    text: '!hit',
    timestamp: t0 + 2000,
  });
  assert.deepEqual(hit2.whispers, ['wait:3']);

  const hit3 = runner.runWebhook({
    platform: 'line',
    channelId: 'G1',
    userId: 'U9',
    text: '!hit',
    timestamp: t0 + 5000,
  });
  assert.equal(hit3.cards.length, 1);
  assert.match(hit3.cards[0].body, /^count=2 /);
});

test('Adapters normalize Slack, LINE, Discord, WaseChat, and Webhooks uniformly', () => {
  const slackEv = fromSlackEventLike({
    type: 'message',
    text: '!echo ok',
    user: 'U123',
    channel: 'D456',
    channel_type: 'im',
    ts: '1700000000.123',
  });
  assert.equal(slackEv.platform, 'slack');
  assert.equal(slackEv.channel.kind, 'dm');
  assert.equal(slackEv.now, 1700000000123);

  const lineEv = fromLineWebhookEvent({
    type: 'message',
    timestamp: 1700000001000,
    source: { type: 'group', userId: 'U1', groupId: 'C1' },
    message: { id: 'm1', type: 'text', text: '!hello' },
  });
  assert.equal(lineEv.platform, 'line');
  assert.equal(lineEv.channel.kind, 'group');
  assert.equal(lineEv.channel.id, 'C1');
});

test('Security limits: step budget stops infinite loops, blocks prototype pollution and unsafe regex', () => {
  const loopCode = `#!botscript
while true {
  let x = 1
}`;
  const ev = fromWaseChatContext({ roomId: 'dm_1', userId: 'u1', text: 'hi' });
  const rLoop = runBotScript(loopCode, ev, { limits: { maxSteps: 200 } });
  assert.equal(rLoop.ok, false);
  assert.match(rLoop.error ?? '', /ステップ/);

  const compiledLoop = compileBotScriptToJs(loopCode);
  assert.equal(compiledLoop.ok, true);
  const jsLoop = evalCompiledWithMock(compiledLoop.output, { text: 'hi' });
  assert.equal(jsLoop.ok, false);
  assert.match(jsLoop.error ?? '', /ステップ/);

  const redosParse = parseBotScript('on regex "(a+)+$" { reply "x" }');
  assert.equal(redosParse.ok, false);
  assert.ok(redosParse.diagnostics.length > 0);
  assert.equal(redosParse.diagnostics[0].line, 1);

  const protoCode = `#!botscript
let m = {}
m["__proto__"] = "bad"
store.set("__proto__", "bad")
reply "\${m['__proto__'] == null}"`;
  const rProto = runBotScript(protoCode, ev);
  assert.equal(rProto.ok, true);
  assert.deepEqual(rProto.replies, ['true']);
  assert.equal(({}).polluted, undefined);
});

test('Parser diagnostics report exact line and column errors and all templates parse cleanly', () => {
  const bad = parseBotScript('let a = 1\nreply "unterminated');
  assert.equal(bad.ok, false);
  assert.equal(bad.diagnostics[0].line, 2);
  assert.ok(bad.diagnostics[0].column >= 7);

  const compiler = createBotScriptCompiler();
  assert.equal(compiler.id, 'selfbot-lang');

  for (const tpl of BOTSCRIPT_TEMPLATES) {
    assert.equal(isBotScriptSource(tpl.code), true, `${tpl.id} must have header`);
    const compiled = compiler.compile(tpl.code);
    assert.equal(compiled.ok, true, `${tpl.id} failed to compile`);
  }

  assert.equal(typeof langEntry.runBotScript, 'function');
  assert.equal(typeof adaptersEntry.fromDiscordMessageLike, 'function');
});
