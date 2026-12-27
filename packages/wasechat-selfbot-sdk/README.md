# WaseChat Self-Bot SDK & `selfbot-lang`

WaseChat のセルフBot開発基盤と、**複数サービス共通で使える汎用Bot専用プログラミング言語 `selfbot-lang`**（ゼロ依存・`eval` 不要インタプリタ + サンドボックス JS コンパイラ + 各サービス向けアダプタ）を提供する SDK です。

言語仕様の詳細はリポジトリの `docs/selfbot-lang.md` および `docs/selfbot-language-spec.md` を参照してください。

## 含まれるもの

- **`selfbot-lang` 言語エンジン (`./lang`)**:
  - 汎用構文（変数・配列・連想配列・文字列補間・ループ・ユーザー定義関数）＋ Bot 専用構文（`on command` / `on match` / `on exact` / `on regex` / `on event` / `reply` / `whisper` / `card` / `store` / `cooldown` / `roll`）
  - ゼロ `eval` AST インタプリタ (`runSelfBotLang`) & ステップ上限・ReDoS 検証・プロトタイプ汚染対策
  - WaseChat 隔離サンドボックス等向け JS コンパイラ (`compileSelfBotLangToJs`, `createSelfBotLangCompiler`)
- **マルチプラットフォーム・アダプタ (`./adapters`)**:
  - `fromWaseChatContext` / `fromDiscordMessageLike` / `fromSlackEventLike` / `fromLineWebhookEvent` / `fromGenericWebhook` / `createBotRunner`
- **v1 / v2 ランタイム契約 & ハーネス (`./types`, `./harness`, `./templates`)**:
  - `SelfBotMsg`, `SelfBotCtx`, `SelfBotCompiler`, `createMockSelfBotContext`, `runSelfBotHandler`, `SELFBOT_LANG_TEMPLATES`, `SELF_BOT_TEMPLATES`

## インストール（GitHub Packages / npm）

GitHub Packages からインストールする場合、利用側の `.npmrc` に以下を追加してください（`<OWNER>` はリポジトリ所有者のユーザー名・Org名に置き換え）。

```ini
@<OWNER>:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=${NODE_AUTH_TOKEN}
```

```bash
npm install @<OWNER>/wasechat-selfbot-sdk
```

## 使い方（`selfbot-lang` を他サービスで動かす）

```ts
import {
  createBotRunner,
  fromDiscordMessageLike,
  fromSlackEventLike,
  fromLineWebhookEvent,
  fromWaseChatContext,
} from '@<OWNER>/wasechat-selfbot-sdk';

const script = `#!selfbot-lang
on command "roll" (args) {
  let expr = arg(0, "2d6")
  let d = roll(expr)
  reply "🎲 \${user.name} (\${platform}): \${d.total}"
}`;

const runner = createBotRunner(script);

// Discord
const discordRes = runner.run(fromDiscordMessageLike({
  channelId: '123',
  guildId: '456',
  content: '!roll 2d6',
  author: { id: 'u1', username: 'alice' },
}));

// Slack
const slackRes = runner.run(fromSlackEventLike({
  type: 'message',
  text: '/roll 1d100',
  user: 'U1',
  channel: 'C1',
}));

// LINE Webhook
const lineRes = runner.run(fromLineWebhookEvent({
  type: 'message',
  source: { type: 'group', userId: 'U9', groupId: 'G1' },
  message: { type: 'text', text: '!roll' },
}));

// WaseChat
const waseRes = runner.run(fromWaseChatContext({
  roomId: 'dm_alice_bob',
  userId: 'alice',
  text: '!roll',
}));
```

## JS ハンドラ用ローカルテストハーネス

```ts
import { runSelfBotHandler, validateSelfBotCode } from '@<OWNER>/wasechat-selfbot-sdk';

const result = runSelfBotHandler(
  (msg, ctx) => {
    if (msg.text === '!count') {
      const next = Number(ctx.store.get('hits') ?? 0) + 1;
      ctx.store.set('hits', next);
      ctx.reply(`カウント: ${next}`);
    }
  },
  { roomId: 'dm_alice_bob', userId: 'alice', text: '!count', stateJson: '{"hits":1}' }
);
console.log(result.replies);   // ['カウント: 2']
console.log(validateSelfBotCode('ctx.reply("hello");')); // { ok: true }
```

## ビルド・パッケージ検証・公開方法

`packages/wasechat-selfbot-sdk` ディレクトリで以下のスクリプトを実行できます。

- `npm run check` — 型チェック (`typecheck`)・クリーンビルド (`build`)・全テスト (`test`)・tarball 検証 (`pack:check`) を一括実行
- `npm run publish:github:dry-run` / `npm run publish:github` — GitHub Packages 向け公開（要 PAT `write:packages`）
- `npm run publish:npm:dry-run` / `npm run publish:npm` — npmjs.org 向け公開（`--access public` 付き）

### GitHub Actions で自動公開する（推奨）

`.github/workflows/publish-selfbot-sdk.yml` が用意されています。

1. **GitHub Packages**: `selfbot-sdk-v0.1.0` のように `selfbot-sdk-v*` タグを push するか、Actions タブから手動実行（デフォルトで `GITHUB_TOKEN` を使って自動公開されます。パッケージスコープも `@<repo-owner>/wasechat-selfbot-sdk` に自動調整されます）。
2. **npmjs.org**: リポジトリ Settings → Secrets に `NPM_TOKEN` を登録したうえで、Actions の手動実行時に `registry: npm`（必要なら `package_name` も指定）を選んで実行します。

## ライセンス

`PolyForm-Noncommercial-1.0.0`
