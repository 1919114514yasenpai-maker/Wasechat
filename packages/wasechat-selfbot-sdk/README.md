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

## インストール（GitHub Releases / GitHub Packages / npm）

### 方法 1: `.npmrc`・トークン不要でインストール（Public リポジトリ推奨）

GitHub Actions が `selfbot-lang` リポジトリ側に生成する GitHub Release の `.tgz` を直接指定すると、認証設定なしでそのままインストールできます（`<OWNER>` はオーナー名に置き換え）。

```bash
npm install https://github.com/<OWNER>/selfbot-lang/releases/download/selfbot-sdk-latest/wasechat-selfbot-sdk.tgz
```

### 方法 2: GitHub Packages からインストール

GitHub Packages (`npm.pkg.github.com`) は Public パッケージであっても利用時に `read:packages` 権限のトークン認証が必須です。未設定のまま `npm install @<OWNER>/wasechat-selfbot-sdk` を実行すると `npmjs.org` を参照して `E404` になります。利用側の `~/.npmrc` に以下を設定してください。

```ini
@<OWNER>:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=<read:packages 権限の GitHub PAT>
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

### GitHub Actions で自動公開・自動 push する（推奨）

`.github/workflows/publish-selfbot-sdk.yml` が `packages/wasechat-selfbot-sdk/` の変更を検知して自動でビルド・テスト・公開まで行います。

1. **GitHub Packages（設定不要・完全自動）**:
   - `main` または `master` ブランチに `packages/wasechat-selfbot-sdk/` の変更を push すると自動起動し、テスト通過後に `GITHUB_TOKEN` を使って `@<repo-owner>/wasechat-selfbot-sdk` として自動公開します。
   - 公開済みバージョンと重複する場合は自動でパッチ番号（例: `0.1.0` → `0.1.1`）を繰り上げるため、毎回の `package.json` 手動更新は不要です（`selfbot-sdk-v*` タグの push や Actions 手動実行にも対応）。
2. **npmjs.org（任意）**:
   - リポジトリ Secrets に `NPM_TOKEN` を登録し、手動実行で `registry: npm` / `both` を選ぶか、Variables に `SELFBOT_SDK_PUBLISH_NPM=true`（必要なら `SELFBOT_SDK_NPM_PACKAGE_NAME`）を設定すると自動公開されます。
3. **別 GitHub リポジトリ（`selfbot-lang`）への GitHub Release 作成・自動 `git push`**:
   - Secrets に `SELFBOT_LANG_MIRROR_TOKEN`（または `SELFBOT_SDK_MIRROR_TOKEN`、対象リポジトリの `contents: write` 権限のある PAT）を設定すると、SDK の `.tgz` リリースが Wasechat ではなく `<owner>/selfbot-lang`（`SELFBOT_SDK_RELEASE_REPO` / `SELFBOT_LANG_MIRROR_REPO` で変更可）へ自動作成されます。
   - Variables に `SELFBOT_SDK_MIRROR_REPO`（例: `<owner>/selfbot-sdk`）を設定すると、`packages/wasechat-selfbot-sdk` のソース自体も別リポジトリへ自動 push されます。

## ライセンス

`PolyForm-Noncommercial-1.0.0`
