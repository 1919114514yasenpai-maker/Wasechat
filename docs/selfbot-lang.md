# `selfbot-lang` 言語仕様書

`selfbot-lang` は、**WaseChat・Discord・Slack・LINE・Webhook** など複数のチャットサービスで同じコードがそのまま動く、**汎用かつ Bot 専用に設計されたプログラミング言語** です。

---

## 1. 設計コンセプト（汎用 × Bot専用）

- **汎用プログラミング機能**: 変数 (`let` / `const`)、文字列補間 (`"..."` + `${...}`)、Raw文字列 (`'...'`)、数値/配列/連想配列、範囲式 (`0..10`)、`if / else`、`while`、`for ... in`、`break / continue`、デフォルト引数付きユーザー定義関数 (`fn ...`)・再帰
- **Bot 専用ファーストクラス構文**:
  - トリガーブロック: `on command` / `on match` / `on exact` / `on regex` / `on event` / `on any`
  - 送信・反応: `reply` / `whisper` / `send` / `react` / `card` / `log` / `stop`
  - スコープ付き永続ストア: `store.userKey` / `store.channelKey` / `store.inc` / `store.get` / `store.set` / `store.del`
  - Bot 向け組み込み関数: `cooldown` / `cooldown_remaining` / `has_role` / `roll` (`"2d6"`) / `pick` / `rand` / `arg`
- **デュアル実行エンジン**:
  1. **ゼロ `eval` インタプリタ (`runSelfBotLang`)**: サーバー・Edge Worker・CSP 環境でも動く AST 直解釈実行
  2. **サンドボックス JS コンパイラ (`compileSelfBotLangToJs`)**: WaseChat の隔離 `<iframe sandbox="allow-scripts">` 等へ変換実行
- **安全性**:
  - 実行ステップ上限 (`maxSteps = 20000`) による無限ループ遮断
  - 再帰深さ制限 (`maxCallDepth = 32`)
  - ReDoS の危険があるネスト量指定子付き正規表現を構文解析時に拒否
  - `__proto__` / `constructor` / `prototype` へのアクセス・代入を遮断

---

## 2. ヘッダと構文一覧

WaseChat Self-Bot の先頭に `#!selfbot-lang`（互換エイリアス `#!botscript`）を書くと自動で `selfbot-lang` としてコンパイル実行されます。

```text
#!selfbot-lang

const TAX = 1.1

fn formatPrice(n) {
  return round(n * TAX)
}

on command ["price", "calc"] (args) {
  let amount = num(arg(0, 100), 100)
  reply "税込: ${formatPrice(amount)} 円 (on ${platform})"
  stop
}
```

### 2.1 トリガー (`on ... { ... }`)
| 構文 | 用途 |
| --- | --- |
| `on command "ping" { ... }` | `!ping` や `/ping` に反応（大小文字区別なし） |
| `on command ["hi", "hello"] (a) { ... }` | 複数コマンド名を受け、引数を配列 `a` に束縛 |
| `on match ["coffee", "tea"] { ... }` | 部分一致（キーワード反応） |
| `on exact "おはよ" { ... }` | 前後空白を除いた完全一致 |
| `on regex "order\\s+(\\d+)" (m) { ... }` | 安全な正規表現一致（`m[1]` でキャプチャ参照、`as m` も可） |
| `on event "reaction_add" { ... }` | メッセージ以外のイベント（Slack/Discord/Webhook 等） |
| `on any { ... }` | すべての受信イベントで実行 |

### 2.2 Bot 出力・制御文
- `reply <式>` — 通常返信（`maxReplies` まで）
- `whisper <式>` — 本人向けエフェメラル応答（対応していない基盤ではクライアント側でフォールバック可能）
- `send <式>` / `send <チャンネルID>, <式>` — 現チャンネルまたは別チャンネル宛て出力
- `react <絵文字式>` — リアクション追加
- `card { title: "...", body: "...", footer: "...", buttons: [...] }` — リッチカード出力（非対応環境向けに `fallbackText` も自動生成）
- `log <式>` — デバッグログ
- `stop` — 以降の `on` ブロック実行を即座に終了

### 2.3 コンテキスト変数（プラットフォーム共通正規化）
- `platform`: `'wasechat'` / `'discord'` / `'slack'` / `'line'` / `'webhook'` 等
- `user`: `{ id, name, roles }`
- `channel`: `{ id, kind, name }` (`kind` は `'dm' | 'group' | 'public' | 'thread'`)
- `msg`: `{ id, text, command, prefix, args, rawArgs, now }`
- `event`: `{ platform, type, actionId, now, user, channel, msg }`
- `text`, `command`, `args`, `rawArgs`, `now`

---

## 3. マルチプラットフォーム・アダプタ (`@wasechat/selfbot-sdk/adapters`)

各チャット基盤のイベント JSON を `BotEvent` へ正規化する軽量アダプタを同梱しています（外部 SDK へのランタイム依存ゼロ）。

```ts
import {
  runSelfBotLang,
  createBotRunner,
  fromWaseChatContext,
  fromDiscordMessageLike,
  fromSlackEventLike,
  fromLineWebhookEvent,
  fromGenericWebhook,
} from '@wasechat/selfbot-sdk';
```

- `fromWaseChatContext(ctx)` — WaseChat DM / プライベートルーム
- `fromDiscordMessageLike(msg)` — discord.js `Message` 等
- `fromSlackEventLike(ev)` — Slack Events API `message` 等
- `fromLineWebhookEvent(ev)` — LINE Messaging API Webhook
- `fromGenericWebhook(payload)` — 任意の Webhook / CLI / HTTP API
- `createBotRunner(code)` — 永続 `stateJson` を保持して連続実行するステートフルランナー
