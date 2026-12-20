# wasechat-economy-worker

Wasechat のコイン経済・購入・ギフト・エール・スポットライト・管理者コイン調整/BAN をサーバー側で一括処理するための専用 Cloudflare Worker です。

## Cloudflare ダッシュボード（Git 連携）の設定値

- **リポジトリ**: `1919114514yasenpai-maker/Wasechat`
- **Production branch**: `main`
- **Root directory**: `cloudflare-worker-economy`
- **Build command**: `npm run build`
- **Deploy command**: `npx wrangler deploy`
- **Watch paths**: `cloudflare-worker-economy/*`

## 必要な Secrets（Cloudflare Worker の Settings → Variables and Secrets）

| 名前 | 種別 | 内容 |
| --- | --- | --- |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Secret | Firebase サービスアカウント JSON（1行またはそのまま） |
| `ALLOWED_ORIGINS` | Plaintext（任意） | 許可オリジン（`wrangler.toml` に初期値あり） |
| `FIREBASE_APP_ID` | Plaintext（任意） | `c_68da442d1d346823_migration_html-842`（`wrangler.toml` に初期値あり） |

## デプロイ後のフロント反映

1. 発行された URL（例: `https://wasechat-economy-worker.1919114514yasenpai.workers.dev`）を GitHub の **Settings → Secrets and variables → Actions → Variables** に `VITE_ECONOMY_API_URL` として登録します。
2. `Deploy to Firebase on merge` を実行すると本番 Firebase Hosting に反映されます。
3. 独自サブドメインを使う場合は `firebase.json` の `connect-src` と `wrangler.toml` の `ALLOWED_ORIGINS` も合わせてください。

## ローカル手動デプロイ手順

```bash
cd cloudflare-worker-economy
npm install
npm run build
npx wrangler@3 secret put FIREBASE_SERVICE_ACCOUNT_JSON
npm run deploy
```
