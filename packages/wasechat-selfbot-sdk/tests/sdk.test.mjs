import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  MAX_BOT_CODE_LENGTH,
  MAX_BOT_LOGS,
  MAX_BOT_REPLIES,
  MAX_BOT_REPLY_LENGTH,
  MAX_BOT_STATE_LENGTH,
  SELF_BOT_TEMPLATES,
  createMockSelfBotContext,
  getBotRoomType,
  isBotEligibleRoom,
  parseStoreJson,
  runSelfBotHandler,
  validateSelfBotCode,
  validateSelfBotStateJson,
} from '../dist/index.js';
import * as typesEntry from '../dist/types.js';
import * as harnessEntry from '../dist/harness.js';
import * as templatesEntry from '../dist/templates.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.resolve(__dirname, '..');

test('room eligibility matches WaseChat v1 rules', () => {
  assert.equal(isBotEligibleRoom('dm_alice_bob'), true);
  assert.equal(isBotEligibleRoom('pri_secret1'), true);
  assert.equal(isBotEligibleRoom('private_rooms'), false);
  assert.equal(isBotEligibleRoom('general'), false);
  assert.equal(getBotRoomType('dm_alice_bob'), 'dm');
  assert.equal(getBotRoomType('pri_secret1'), 'pri');
  assert.equal(getBotRoomType('private_rooms'), null);
});

test('validateSelfBotCode enforces max length', () => {
  assert.deepEqual(validateSelfBotCode('ctx.reply("ok");'), { ok: true });
  assert.equal(validateSelfBotCode('a'.repeat(MAX_BOT_CODE_LENGTH + 1)).ok, false);
});

test('validateSelfBotStateJson rejects invalid JSON and oversized payloads', () => {
  const valid = validateSelfBotStateJson('{"hits":2}');
  assert.equal(valid.ok, true);
  assert.equal(validateSelfBotStateJson('{bad').ok, false);
  assert.equal(validateSelfBotStateJson('[1,2,3]').ok, false);
  assert.equal(validateSelfBotStateJson('{"a":"' + 'x'.repeat(MAX_BOT_STATE_LENGTH) + '"}').ok, false);
});

test('parseStoreJson strips forbidden prototype keys', () => {
  const parsed = parseStoreJson('{"ok":1,"__proto__":{"polluted":true},"constructor":{},"prototype":{}}');
  assert.equal(parsed.ok, 1);
  assert.equal(Object.prototype.hasOwnProperty.call(parsed, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(parsed, 'constructor'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(parsed, 'prototype'), false);
});

test('mock harness enforces reply, log, and state limits', () => {
  const harness = createMockSelfBotContext({
    roomId: 'dm_test_1',
    text: '!spam',
    userId: 'alice',
    now: 1700000000000,
    stateJson: '{"initial":true}',
  });

  assert.equal(Object.isFrozen(harness.msg), true);
  assert.equal(harness.msg.roomType, 'dm');

  for (let i = 0; i < 6; i++) {
    harness.ctx.reply('r'.repeat(MAX_BOT_REPLY_LENGTH + 50));
    harness.ctx.log({ i, payload: 'l'.repeat(300) });
  }
  harness.ctx.store.set('__proto__', 'nope');
  harness.ctx.store.set('big', 'z'.repeat(MAX_BOT_STATE_LENGTH + 100));

  const res = harness.getResult(true);
  assert.equal(res.ok, true);
  assert.equal(res.replies.length, MAX_BOT_REPLIES);
  assert.equal(res.replies[0].length, MAX_BOT_REPLY_LENGTH);
  assert.equal(res.logs.length, MAX_BOT_LOGS);
  assert.equal(res.logs[0].length, 200);
  // Oversized state update falls back safely to initial state
  assert.equal(res.stateJson, '{"initial":true}');
});

test('runSelfBotHandler persists store updates and catches errors', () => {
  const okRes = runSelfBotHandler(
    (msg, ctx) => {
      if (msg.text === '!inc') {
        const next = Number(ctx.store.get('n') || 0) + 1;
        ctx.store.set('n', next);
        ctx.reply(`count=${next}`);
      }
    },
    { text: '!inc', stateJson: '{"n":2}' }
  );
  assert.equal(okRes.ok, true);
  assert.deepEqual(okRes.replies, ['count=3']);
  assert.equal(okRes.stateJson, '{"n":3}');

  const errRes = runSelfBotHandler(() => {
    throw new Error('boom');
  });
  assert.equal(errRes.ok, false);
  assert.equal(errRes.error, 'boom');
});

test('SELF_BOT_TEMPLATES exports the four baseline templates', () => {
  const ids = SELF_BOT_TEMPLATES.map((t) => t.id);
  assert.deepEqual(ids, ['greeting', 'counter', 'gacha', 'formatter']);
});

test('package exports targets and LICENSE file are valid', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(pkgRoot, 'package.json'), 'utf8'));
  assert.equal(pkg.sideEffects, false);
  assert.ok(Array.isArray(pkg.files) && pkg.files.includes('LICENSE'));
  assert.equal(fs.existsSync(path.join(pkgRoot, 'LICENSE')), true);

  for (const [subpath, entry] of Object.entries(pkg.exports)) {
    if (typeof entry === 'string') {
      assert.equal(fs.existsSync(path.join(pkgRoot, entry)), true, `missing export ${subpath}`);
      continue;
    }
    for (const target of Object.values(entry)) {
      assert.equal(fs.existsSync(path.join(pkgRoot, target)), true, `missing export target ${target}`);
    }
  }

  assert.equal(typesEntry.MAX_BOT_CODE_LENGTH, MAX_BOT_CODE_LENGTH);
  assert.equal(harnessEntry.isBotEligibleRoom('dm_1'), true);
  assert.equal(templatesEntry.SELF_BOT_TEMPLATES.length, 4);
});
