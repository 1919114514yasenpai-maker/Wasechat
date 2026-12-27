import type { SelfBotTemplate } from './types.js';

export const SELF_BOT_TEMPLATES: readonly SelfBotTemplate[] = [
  {
    id: 'greeting',
    name: 'Greeting Self-Bot',
    icon: '👋',
    code: `// msg: { text, userId, roomId, roomType, now }
// ctx: { reply(text), store: { get(k), set(k, v) } }
const text = msg.text.trim();
if (text === '!hello' || text === 'おはよ') {
  ctx.reply('こんにちは、' + msg.userId + ' さん！');
}`,
  },
  {
    id: 'counter',
    name: 'Counter Self-Bot',
    icon: '📊',
    code: `const text = msg.text.trim();
if (text === '!count') {
  const n = (Number(ctx.store.get('hits')) || 0) + 1;
  ctx.store.set('hits', n);
  ctx.reply('カウント: ' + n + ' 回目');
}
if (text === '!reset') {
  ctx.store.set('hits', 0);
  ctx.reply('カウントをリセットしました');
}`,
  },
  {
    id: 'gacha',
    name: 'Gacha Self-Bot',
    icon: '🎰',
    code: `if (msg.text.trim() === '!gacha') {
  const pool = ['UR ★5', 'SR ★4', 'R ★3', 'R ★3', 'N ★2'];
  const pick = pool[Math.floor(Math.random() * pool.length)];
  ctx.reply('結果: ' + pick);
}`,
  },
  {
    id: 'formatter',
    name: 'Formatter Self-Bot',
    icon: '✍️',
    code: `if (msg.text.startsWith('!upper ')) {
  const body = msg.text.slice(7).trim();
  if (body) ctx.reply(body.toUpperCase());
}
if (msg.text.startsWith('!rev ')) {
  const body = msg.text.slice(5);
  if (body) ctx.reply(Array.from(body).reverse().join(''));
}`,
  },
];
