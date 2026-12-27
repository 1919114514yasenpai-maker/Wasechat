# WaseChat セルフBot言語・ランタイム仕様書

WaseChat の DM・プライベートルーム向け **セルフBot（Self-Bot）** 用のスクリプト言語・DSL・ランタイムを複数人で設計・開発するための仕様ドキュメントです。

このドキュメントは以下の 2 段階で構成されています。

1. **現行 v1 仕様（実装済み・互換ベースライン）** — 既存コードと今すぐ接続するためのインターフェース契約
2. **v2 拡張要件（設計・実装ターゲット）** — ゲーム・タスク管理・対話フローなど、大きめの機能を作れるようにするための拡張仕様

> **新言語 `selfbot-lang`（実装済み）**: WaseChat を含む複数チャット基盤（Discord / Slack / LINE / Webhook）で動作する汎用・Bot専用言語の仕様は [`docs/selfbot-lang.md`](./selfbot-lang.md) を参照してください。

---

## 1. 対象ルーム・プライバシー原則（v1 / v2 共通）

新しい言語・ランタイムを追加する場合も、以下の原則は **必須（変更不可）** です。

- **対象ルーム**: `dm_*` および `pri_*`（`private_rooms` と公開ルームは対象外）
- **一度きりメッセージ（`viewOnce`）**: 絶対にBotへ渡さない・保存しない・再送信しない
- **再帰発火の防止**: Botが生成した返信メッセージには再発火しない
- **E2EE / Sealed Sender の維持**:
  - `shareReply: true` の場合、DMは `sendSealedDmEnvelope`（Sealed Sender）、プライベートルームは既存E2EE経路で送信する
  - `shareReply: false` の場合、送信者端末のローカル表示のみとし、Firestore・`localStorage` へ平文保存しない
- **秘密情報への非アクセス**: メインウィンドウの DOM、`localStorage`、Cookie、Firebase Auth トークン、E2EE秘密鍵へアクセスさせない

---

## 2. 現行 v1 ランタイム仕様（実装済み）

関連ファイル:
- エンジン・型定義・テンプレート: `src/lib/bots/botEngine.ts`
- 隔離サンドボックス実行: `src/lib/bots/selfBotSandbox.ts`
- Firestore同期・発火制御: `src/hooks/useBots.ts`
- 管理UI・テスト実行: `src/components/chat/BotManagerModal.tsx`
- セキュリティルール: `firestore.rules`（`match /custom_bots/{botId}`）
- ユニットテスト: `src/lib/bots/botEngine.test.ts`

### 2.1 実行方式
- 非表示の `<iframe sandbox="allow-scripts">` を毎回生成（`allow-same-origin` / `allow-forms` / `allow-popups` / `allow-top-navigation` は **付与しない**）
- CSP: `default-src 'none'; script-src 'unsafe-inline';`（外部通信・外部スクリプト完全遮断）
- 親ウィンドウ ↔ iframe 間は `postMessage` + 毎回生成の `nonce` で通信
- **800ms のハードタイムアウト** 超過時に iframe を破棄して強制終了

### 2.2 制限値（v1）
| 項目 | 上限値 | 定数名 |
| --- | --- | --- |
| コード長 | `8000` 文字 | `MAX_BOT_CODE_LENGTH` |
| 永続状態（`stateJson`） | `4096` 文字 | `MAX_BOT_STATE_LENGTH` |
| 返信件数（1実行） | `3` 件 | `MAX_REPLIES` |
| 1返信あたり文字数 | `800` 文字 | `MAX_BOT_REPLY_LENGTH` |
| ログ件数（1実行） | `5` 件 | `MAX_LOGS` |
| 1ログあたり文字数 | `200` 文字 | `200`（固定） |
| 実行タイムアウト | `800` ms | `DEFAULT_TIMEOUT_MS` |
| `ctx.store` キー長 | `64` 文字 | （`__proto__` / `constructor` / `prototype` 禁止） |

### 2.3 入力 `msg`（`Object.freeze` 済み・読み取り専用）
```ts
interface SandboxMsg {
  roomId: string;
  roomType: 'dm' | 'pri';
  text: string;     // 最大 2000 文字
  userId: string;
  now: number;      // Unix ms
}
```

### 2.4 提供 API `ctx`
```ts
interface SandboxCtx {
  reply(text: string): void;
  log(value: unknown): void;
  store: {
    get(key: string): unknown;
    set(key: string, value: unknown): void;
    del(key: string): void;
  };
}
```

### 2.5 Firestore 保存スキーマ
パス: `artifacts/{appId}/public/data/custom_bots/{botId}`

- `get` / `list` / `create` / `update` / `delete` はすべて **所有者本人のみ**（`ownerUid == request.auth.uid && ownsCustomId(appId, ownerId)`）
- `botId` は `^bot_[a-zA-Z0-9_\-]+$`（6〜80文字）
- 主要フィールド:
  - `kind`: `'custom' | 'self'`
  - `name`（1〜40文字）, `icon`（1〜8文字）, `description`（最大160文字）
  - `enabled`: `boolean`
  - `roomScope`: `'all_private' | 'dm' | 'pri' | 'selected'`
  - `roomIds`: `string[]`（最大30件）
  - `shareReply`: `boolean`
  - `prefix`: `string`（最大4文字）
  - `rules`: `BotRule[]`（最大20件、カスタムBot用）
  - `code`: `string`（最大8000文字、セルフBot用）
  - `stateJson`: `string`（最大4096文字、JSONオブジェクト文字列）
  - `createdAt`, `updatedAt`: `number`

---

## 3. v2 拡張要件（大規模セルフBot対応）

単一の小さなスクリプトだけでなく、**ミニゲーム・タスク管理・定時リマインダー・対話ウィザード・外部サービス連携** のような大きめの機能を作れるようにするための要件です。

### 3.1 マルチファイル & モジュール分割
- 単一 `8KB` 制限から、**複数ファイル構成（例: 合計 64〜256KB）** へ拡張する
- `import` / `export`（または独自言語のモジュール構文）で共通ロジックや自作ライブラリを再利用できるようにする
- Firestore の 1 ドキュメント 1MB 上限を超えないよう、コード本体はチャンク分割またはローカル保存＋暗号化同期を検討する

### 3.2 大容量ストレージ（`ctx.store` 拡張）
- Firestore の `stateJson`（4KB）を主ストレージから「軽量メタ・設定・同期用」に位置づけ直す
- **IndexedDB** をメインの永続KVストアにし、数MB級のデータ（スコア・履歴・タスク・ゲーム状態など）を保存可能にする
- スコープ分離: `bot` 全体 / `room` 単位 / `user` 単位
- 期待する API 案:
  - `await ctx.store.get(key)`
  - `await ctx.store.set(key, value)`
  - `await ctx.store.del(key)`
  - `await ctx.store.list(prefix?)`

### 3.3 イベント駆動 & 非同期・長時間実行
- 現行の「自分のメッセージ送信時のみ・同期実行」を拡張する:
  - `on('message:out', handler)` — 自分の送信時
  - `on('message:in', handler)` — 受信時（E2EE復号後のローカルメモリ上のみ）
  - `on('command', name, handler)` — スラッシュ / 接頭辞コマンド定義
  - `on('action', id, handler)` — リッチUIのボタン押下 / フォーム送信
  - `on('schedule', spec, handler)` — タイマー・定期実行（タブ稼働中ローカル実行、またはリモートWorker実行）
- `async / await` を正式サポートし、**隔離 Web Worker（または隔離iframe内Worker）** で UI スレッドをブロックせずに **2〜5秒** 程度まで実行可能にする

### 3.4 Declarative リッチUI応答（ミニアプリ化）
- 任意の HTML / CSS / スクリプト注入は **禁止（XSS防止）**
- 代わりに **安全なJSON定義（Declarative UI）** を返すことで、チャット内に高機能UIを描画できるようにする:
  - カード（タイトル・説明・バッジ）
  - ボタン / 選択肢（押下で `on('action', ...)` を発火）
  - 入力フォーム（テキスト・数値・セレクト）
  - 簡易テーブル / 進捗バー / リスト
- ルーム共有（`shareReply: true`）する際は、非対応クライアントや通知でも読めるフォールバックテキストを必ず持たせる

### 3.5 Capability（権限）ベースの外部連携・アプリAPI
デフォルトは **完全隔離・通信不可** とし、ユーザーがBotごとに明示的に許可した権限のみ解放する。

| 権限キー（案） | 内容 | 注意点 |
| --- | --- | --- |
| `storage:large` | IndexedDB 大容量ストア | Bot/ルーム単位でクォータ制限 |
| `net:http` | 指定ドメインへの HTTP リクエスト | **許可ドメインの allowlist 必須**。サーバープロキシ経由で SSRF 対策 |
| `chat:send` | 対象ルームへのメッセージ送信 | DMは Sealed Sender、プライベートルームは E2EE 必須 |
| `chat:poll` | 投票作成などのルーム操作 | 対象ルームの権限チェックに従う |
| `notify:local` | 端末内ローカル通知 | レート制限必須 |
| `privacy:external_text` | メッセージ本文を外部APIへ渡す | **E2EE保護対象外に出る警告＋明示オプトイン必須** |

### 3.6 実行基盤の 2 段構成
目的と規模に応じて **同じ API 契約（`msg` / `ctx` / Declarative UI）** で動かせるようにする。

1. **ローカル実行（推奨デフォルト）**
   - 独自言語 → **JavaScript へトランスパイル** して隔離サンドボックス実行、または **Wasm インタプリタ** 実行
   - オフライン・低遅延・E2EE完結
2. **リモート実行（大型・常駐・外部連携向け・任意）**
   - 外部 **Webhook / Cloudflare Worker** 連携
   - 常駐タイマー・外部DB・重い処理に対応
   - `privacy:external_text` を明示同意したBotのみ本文転送を許可

---

## 4. 新言語 / ランタイムを統合するための開発ガイド

コントリビューターが独自言語・トランスパイラ・インタプリタを実装する際は、以下の契約を満たすと WaseChat へ最小の差分で組み込めます。

### 4.1 推奨インターフェース
```ts
export interface SelfBotCompileResult {
  ok: true;
  target: 'js' | 'wasm';
  output: string | Uint8Array;
  diagnostics?: { line: number; column: number; message: string }[];
} | {
  ok: false;
  diagnostics: { line: number; column: number; message: string }[];
};
```

- 言語の文法・AST・型検査・コンパイラは **副作用ゼロの純粋モジュール**（例: `src/lib/bots/lang/`）として分離する
- 実行は必ず既存の隔離サンドボックス（`executeSelfBotInSandbox` または後継の Worker サンドボックス）を通す
- `BotManagerModal` の「テスト実行」で、コンパイルエラーの行番号・列番号と実行時エラーをアプリを落とさず表示できること

### 4.2 必須セキュリティ要件
- [ ] メインウィンドウでの `eval` / `new Function` を一切使わない
- [ ] 無限ループ・過大再帰・巨大配列確保をタイムアウト / ステップ上限で強制停止できる
- [ ] 許可されていない外部通信・ストレージ・DOMアクセスができない
- [ ] `__proto__` / `constructor` / `prototype` 等のプロトタイプ汚染経路を塞ぐ
- [ ] 出力サイズ・返信件数・状態サイズの上限を超えた際に安全に切り捨て or エラー化する
- [ ] `viewOnce` メッセージおよびBot自身の返信で再発火しない

### 4.3 最低限のテスト・受け入れ条件
- [ ] 現行の 4 テンプレート（あいさつ / カウンター / ガチャ / 文字列変換）を新言語で移植して動作する
- [ ] 構文エラー時に行番号・理由付きの診断メッセージを返す
- [ ] 無限ループを実行しても UI が固まらずタイムアウト終了する
- [ ] 出力件数・文字数・状態サイズの上限超過を安全に処理する
- [ ] 正常終了時に `ctx.store` の状態が次回実行へ引き継がれる
- [ ] `npm test`・`npm run lint`・`npm run build` がすべて通る

---

## 5. GitHub Issue 切り出し用チェックリスト

開発分担する際は、以下の項目を個別の Issue に分割すると進めやすいです。

- [ ] **言語仕様**: 文法（変数・制御構文・関数・モジュール・エラー処理・型システム有無）の確定
- [ ] **コンパイラ / VM**: レキサー・パーサー・AST・JSトランスパイル（または Wasm ランタイム）の実装
- [ ] **診断 / エディタ支援**: 行番号付きエラー表示・シンタックスハイライト・テンプレート整備
- [ ] **v2 ランタイム基盤**: 隔離 Web Worker 化・`async/await` 対応・マルチファイル読み込み
- [ ] **大容量ストア**: IndexedDB アダプタ・スコープ分離・暗号化バックアップ
- [ ] **イベント / リッチUI**: コマンド登録・ボタン操作・Declarative UI レンダラー
- [ ] **Capability 権限**: 権限確認UI・許可ドメイン HTTP プロキシ・E2EE外送信オプトイン警告
- [ ] **リモート実行（任意）**: 共通I/Fでの Webhook / Cloudflare Worker 連携
