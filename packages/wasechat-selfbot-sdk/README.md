# WaseChat Self-Bot SDK

WaseChat の DM・プライベートルーム向け **セルフBot（Self-Bot）** および独自言語・トランスパイラ開発用の型定義・バリデータ・ローカルテストハーネスです。

詳細な言語仕様・v2 拡張要件はリポジトリの `docs/selfbot-language-spec.md` を参照してください。

## 含まれるもの

- **v1 ランタイム契約の型定義・上限値定数** (`SelfBotMsg`, `SelfBotCtx`, `MAX_BOT_CODE_LENGTH` など)
- **v2 向けコンパイラ / Capability 型定義** (`SelfBotCompiler`, `SelfBotCompileResult`, `SelfBotCapability`)
- **バリデーションヘルパー** (`isBotEligibleRoom`, `validateSelfBotCode`, `validateSelfBotStateJson`, `parseStoreJson`)
- **Node.js ローカルテストハーネス** (`createMockSelfBotContext`, `runSelfBotHandler`) — `eval` / `new Function` を使わずに本番と同じ制限値でテストできます
- **公式 4 テンプレート** (`SELF_BOT_TEMPLATES`: `greeting`, `counter`, `gacha`, `formatter`)

サブパス指定（`./types`, `./harness`, `./templates`）での個別 import にも対応しています。

## インストール（GitHub Packages / npm）

GitHub Packages からインストールする場合、利用側の `.npmrc` に以下を追加してください（`<OWNER>` はリポジトリ所有者のユーザー名・Org名に置き換え）。

```ini
@<OWNER>:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=${NODE_AUTH_TOKEN}
```

その後インストールします。

```bash
npm install @<OWNER>/wasechat-selfbot-sdk
```

## 使い方

```ts
import { runSelfBotHandler, validateSelfBotCode } from '@<OWNER>/wasechat-selfbot-sdk';
// 個別 import も可能:
// import type { SelfBotCompiler } from '@<OWNER>/wasechat-selfbot-sdk/types';

const result = runSelfBotHandler(
  (msg, ctx) => {
    if (msg.text === '!count') {
      const next = Number(ctx.store.get('hits') ?? 0) + 1;
      ctx.store.set('hits', next);
      ctx.reply(`カウント: ${next}`);
    }
  },
  {
    roomId: 'dm_alice_bob',
    userId: 'alice',
    text: '!count',
    stateJson: '{"hits":1}',
  }
);

console.log(result.replies);   // ['カウント: 2']
console.log(result.stateJson); // '{"hits":2}'
console.log(validateSelfBotCode('ctx.reply("hello");')); // { ok: true }
```

## ビルド・パッケージ検証・公開方法

`packages/wasechat-selfbot-sdk` ディレクトリで以下のスクリプトを実行できます。

- `npm run check` — 型チェック (`typecheck`)・クリーンビルド (`build`)・テスト (`test`)・tarball 検証 (`pack:check`) を一括実行
- `npm run publish:github:dry-run` / `npm run publish:github` — GitHub Packages 向け公開（要 PAT `write:packages`）
- `npm run publish:npm:dry-run` / `npm run publish:npm` — npmjs.org 向け公開（`--access public` 付き）

### GitHub Actions で自動公開する（推奨）

`.github/workflows/publish-selfbot-sdk.yml` が用意されています。

1. **GitHub Packages**: `selfbot-sdk-v0.1.0` のように `selfbot-sdk-v*` タグを push するか、Actions タブから手動実行（デフォルトで `GITHUB_TOKEN` を使って自動公開されます。パッケージスコープも `@<repo-owner>/wasechat-selfbot-sdk` に自動調整されます）。
2. **npmjs.org**: リポジトリ Settings → Secrets に `NPM_TOKEN` を登録したうえで、Actions の手動実行時に `registry: npm`（必要なら `package_name` も指定）を選んで実行します。

## ライセンス

`PolyForm-Noncommercial-1.0.0`
