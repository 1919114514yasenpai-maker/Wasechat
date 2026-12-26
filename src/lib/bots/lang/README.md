# WaseScript — WaseChat セルフBot用スクリプト言語

`docs/selfbot-language-spec.md`（WaseChat リポジトリ）に基づく新言語の実装です。
WaseScript ソースを、既存の隔離サンドボックス（`executeSelfBotInSandbox`）で
そのまま実行できる JavaScript 関数本体へトランスパイルします。

- コンパイラは副作用ゼロの純粋モジュール（DOM・通信・ストレージに触れない）
- 生成JSは `(msg, ctx)` を受け取る関数本体。実行は必ず既存サンドボックス経由
- 未使用の組み込み関数は生成JSから除去されるため、典型的なBotは
  現行v1のコード長上限 8000 文字以内に収まる（4テンプレート・サンプルで確認済み）

## クイックスタート

```ts
import { compileWaseScript } from './lang';

const result = compileWaseScript(source);
if (!result.ok) {
  // result.diagnostics: { line, column, message }[]
} else {
  // result.output: string（サンドボックスへ渡すJS）
  await executeSelfBotInSandbox({ code: result.output as string, ctx, stateJson });
}
```

## 言語仕様（v0.1）

### 基本

```wase
// コメント（# も可）
let count = 0          // 変更可
const name = "むつ"     // 変更不可
reply("こんにちは、{name} さん！")   // 文字列補間 {式}
log(count)
```

- セミコロンは省略可。識別子に日本語も使える
- 値: 数値 / 文字列 / 真偽値 / `null` / 配列 `[1, 2]` / マップ `{a: 1, "b": 2}` / 関数
- 偽として扱われるのは `false` / `null` / `0` / `""` のみ

### ホストAPI（サンドボックス契約）

| 名前 | 内容 |
| --- | --- |
| `msg.text` / `msg.userId` / `msg.roomId` / `msg.roomType` / `msg.now` | 受信メッセージ（読み取り専用） |
| `reply(text)` | 返信する（上限はサンドボックス側: 3件・各800文字） |
| `log(value)` | テスト実行ログ（最大5件） |
| `store.get(key, default?)` / `store.set(key, value)` / `store.del(key)` | 永続状態（stateJson 4KB、キー64文字まで） |

`window` / `document` / `fetch` / `localStorage` / `eval` などは言語に存在せず、
書くとコンパイルエラー（未定義の名前）になります。

### イベントハンドラ

```wase
on command "!hello" {
  // "!hello" または "!hello 引数..." で発火。args に引数文字列が入る
  reply("やっほー {args}")
}

on message {
  // すべての対象メッセージで実行
  if contains(msg.text, "おはよ") { reply("おはよ！") }
}
```

トップレベルの文も毎メッセージ実行されます（v1互換）。
`on command` / `on message` はトップレベルにだけ書けます。

### 制御構文・関数

```wase
fn fib(n) {
  if n < 2 { return n }
  return fib(n - 1) + fib(n - 2)
}
let double = fn(x) => x * 2

if x > 10 { reply("大") } else if x > 0 { reply("小") } else { reply("ゼロ以下") }

for i in 1..5 { log(i) }        // 1,2,3,4（終端は含まない）
for item in ["a", "b"] { log(item) }
while count < 3 { count += 1 }  // break / continue 可

match msg.text {
  "はい" => { reply("OK") }
  "いいえ" => reply("NG")
  _ => { }
}

try {
  let x = 10 / 0
} catch e {
  reply("エラー: {e}")
}
```

### 演算子

`+`（数値加算 / 文字列連結 / 配列結合）、`- * / %`（数値のみ、0除算はエラー）、
`== !=`（配列・マップは深い等価比較）、`< <= > >=`、
`&& || !`（`and` / `or` / `not` も可）、`x in list`（含有判定）、
複合代入 `+= -= *= /= %=`、添字 `a[0]` / `a[-1]`（末尾から）、メンバー `m.key`。

存在しないキー・添字は `null` を返します（例外にはなりません）。

### 組み込み関数

`len str num type` / `trim upper lower contains startsWith endsWith replace split join slice reverse repeat` /
`keys values has push sort sum` / `random randint choice` /
`floor ceil round abs min max sqrt pow clamp` / `range(a, b)`・`range(b)`

文字列・配列・マップのメソッド記法も使えます:
`args.trim()`、`list.map(fn(x) => x * 2)`、`list.filter(...)`、`list.pop()`、
`list.includes(v)`、`list.indexOf(v)`、`text.length` など。

### 制限値・安全性（仕様書 §4.2 対応）

| 項目 | 対策 |
| --- | --- |
| メインウィンドウでの eval | コンパイラは評価しない。実行は既存の隔離iframeサンドボックスのみ |
| 無限ループ | ループ・関数呼び出しごとにステップ計数（既定 100,000）で強制停止。加えてサンドボックスの 800ms タイムアウト |
| 過大再帰 | 呼び出し深さ上限（既定 200） |
| 巨大配列・文字列 | 配列 10,000 要素 / 文字列 20,000 文字 / range 10,000 要素でエラー |
| プロトタイプ汚染 | `__proto__` / `constructor` / `prototype` はマップキー・storeキー・メンバーアクセスすべてで遮断。マップは null プロトタイプで生成 |
| 外部通信・DOM・ストレージ | 言語に名前が存在しない（コンパイルエラー）。生成JSも `msg` / `ctx` 以外に触れない |
| 出力・状態の上限 | サンドボックス側の既存制限（返信3件/800文字、stateJson 4KB）がそのまま効く |
| viewOnce / 再帰発火 | 言語側では扱わない。既存の発火制御（useBots）が担当する前提 |

診断: 構文エラー・未定義変数・予約語の再宣言・const への代入などは
行番号・列番号付きで返ります（`BotManagerModal` のテスト実行で表示可能）。

## テンプレート・サンプル

- `src/templates.ts` — 既存4テンプレート（あいさつ / カウンター / ガチャ / 文字列変換）の移植
- `examples/todo.wase` — タスク管理Bot
- `examples/quiz.wase` — 対話フロー（出題→回答判定）Bot

## WaseChat への統合（実装済み）

- 本モジュールは `src/lib/bots/lang/` に配置。Bot レコードの
  `language: 'js' | 'wasescript'`（既存Botは未設定 = `'js'`）で切り替える
- 実行経路（`useBots.ts`）とテスト実行（`BotManagerModal.tsx`）で
  ソースを `compileWaseScript` に通し、生成JSを既存サンドボックスへ渡す。
  コンパイル失敗時は行・列付き診断を表示する
- ソースは従来どおり `code` フィールド（最大8000文字）に保存。
  生成JS用にサンドボックスのコード長上限を 64KB まで分離している
  （`MAX_COMPILED_CODE_LENGTH`）
- Firestore ルール（`custom_bots`）は `language` フィールドを許可済み

## まだ実装していない v2 要件

仕様書 §3 のうち、以下は本実装の範囲外（ランタイム基盤側の作業）です。

- マルチファイル / モジュール分割（§3.1）
- IndexedDB 大容量ストア・スコープ分離（§3.2）— 現状は stateJson 4KB の `store`
- 受信イベント・スケジュール・async 実行、隔離 Web Worker 化（§3.3）
  — `on message` / `on command` は現行の「自分の送信時」発火の範囲で動作
- Declarative リッチUI（§3.4）
- Capability 権限・外部HTTP連携（§3.5）、リモート実行（§3.6）

## 開発

```sh
npm test   # Jest（wasescript.test.ts）
```
