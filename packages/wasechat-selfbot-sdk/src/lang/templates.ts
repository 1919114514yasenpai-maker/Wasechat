export interface BotScriptTemplate {
  id: string;
  name: string;
  icon: string;
  description: string;
  code: string;
}

export const SELFBOT_LANG_TEMPLATES: readonly BotScriptTemplate[] = [
  {
    id: 'greeting',
    name: 'Greeting (selfbot-lang)',
    icon: '👋',
    description: 'コマンドや挨拶に反応して返信する基本Bot',
    code: `#!selfbot-lang
# WaseChat・Discord・Slack・LINE 共通で動く挨拶Bot
on command ["hello", "hi"] {
  reply "こんにちは、\${user.name} さん！ (\${platform})"
  stop
}

on exact "おはよ" {
  reply "おはようございます、\${user.name} さん！"
}`,
  },
  {
    id: 'counter',
    name: 'Counter & Cooldown (selfbot-lang)',
    icon: '📊',
    description: '状態保存・クールダウン付きカウンターBot',
    code: `#!selfbot-lang
on command "count" {
  if !cooldown(store.channelKey("count"), 2) {
    let wait = cooldown_remaining(store.channelKey("count"), 2)
    whisper "あと \${wait} 秒待ってね"
    stop
  }
  let n = store.inc(store.channelKey("hits"), 1)
  reply "累計カウント: \${n} 回目"
}

on command "reset" {
  store.set(store.channelKey("hits"), 0)
  reply "カウントをリセットしました"
}`,
  },
  {
    id: 'rpg_dice',
    name: 'TRPG Dice & Card (selfbot-lang)',
    icon: '🎲',
    description: 'ダイス・ガチャ・リッチカードを使うゲームBot',
    code: `#!selfbot-lang
on command "roll" (args) {
  let expr = arg(0, "2d6")
  let res = roll(expr)
  if res == null {
    reply "使い方: !roll 2d6"
    stop
  }
  reply "🎲 \${expr} => \${res.total} [\${join(res.rolls, ', ')}]"
}

on command "gacha" {
  let pool = ["UR ★5", "SR ★4", "R ★3", "R ★3", "N ★2"]
  let item = pick(pool)
  card {
    title: "ガチャ結果",
    body: "\${user.name} さんは【\${item}】を引きました！",
    footer: "platform: \${platform}"
  }
}`,
  },
  {
    id: 'formatter',
    name: 'Utility Functions (selfbot-lang)',
    icon: '🛠️',
    description: 'ユーザー定義関数・ループ・配列を使う汎用Bot',
    code: `#!selfbot-lang
fn reverseText(s) {
  let chars = split(s, "")
  let out = ""
  for i in (len(chars) - 1)..0 {
    out += chars[i]
  }
  return out
}

on command "upper" (args) {
  if len(args) > 0 {
    reply upper(rawArgs)
  }
}

on command "rev" (args) {
  if len(rawArgs) > 0 {
    reply reverseText(rawArgs)
  }
}`,
  },
];

export const BOTSCRIPT_TEMPLATES = SELFBOT_LANG_TEMPLATES;
