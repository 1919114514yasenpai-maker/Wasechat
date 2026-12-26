// The four existing self-bot templates (botEngine.ts SELF_BOT_TEMPLATES)
// ported to WaseScript, per spec §4.3 acceptance criteria.
export interface WaseScriptTemplate {
  id: string;
  name: string;
  icon: string;
  code: string;
}

export const WASESCRIPT_TEMPLATES: WaseScriptTemplate[] = [
  {
    id: 'greeting',
    name: 'Greeting Self-Bot',
    icon: '👋',
    code: `// msg: { text, userId, roomId, roomType, now }
// reply(text) / log(value) / store.get(k) / store.set(k, v)
on command "!hello" {
  reply("こんにちは、{msg.userId} さん！")
}
on message {
  if trim(msg.text) == "おはよ" {
    reply("こんにちは、{msg.userId} さん！")
  }
}`,
  },
  {
    id: 'counter',
    name: 'Counter Self-Bot',
    icon: '📊',
    code: `on command "!count" {
  let n = (num(store.get("hits", 0)) or 0) + 1
  store.set("hits", n)
  reply("カウント: {n} 回目")
}
on command "!reset" {
  store.set("hits", 0)
  reply("カウントをリセットしました")
}`,
  },
  {
    id: 'gacha',
    name: 'Gacha Self-Bot',
    icon: '🎰',
    code: `on command "!gacha" {
  let pool = ["UR ★5", "SR ★4", "R ★3", "R ★3", "N ★2"]
  reply("結果: {choice(pool)}")
}`,
  },
  {
    id: 'formatter',
    name: 'Formatter Self-Bot',
    icon: '✍️',
    code: `on command "!upper" {
  if args != "" {
    reply(upper(args))
  }
}
on command "!rev" {
  if args != "" {
    reply(reverse(args))
  }
}`,
  },
];
