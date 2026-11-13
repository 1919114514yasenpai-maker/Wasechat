# Wasechat パスキー鍵発行用 Cloudflare Worker

クレジットカード登録不要の **Cloudflare Workers 無料プラン** を使って、FIDO2 / WebAuthn のチャレンジ発行・公開鍵登録検証・署名検証を行うエッジAPIです。
既存の通知用 Worker（`wasechat-push`）とは別の Worker（`wasechat-passkey-worker`）として動作するため、既存の通知機能に影響を与えずに追加できます。

## GitHub Actions 経由での自動デプロイ手順（おすすめ）

1. **Cloudflare API トークン・Account ID を取得**
   - Cloudflare ダッシュボード右上の「マイプロフィール」→「API トークン」→「トークンを作成」
   - テンプレート **「Cloudflare Workers の編集」** を選択して作成
   - Cloudflare ダッシュボードトップ（または Workers ページ右側）にある **Account ID** をコピー
2. **GitHub リポジトリの Secrets に登録**
   - GitHub リポジトリ → `Settings` → `Secrets and variables` → `Actions` → `New repository secret`
   - `CLOUDFLARE_API_TOKEN` : 取得した API トークン
   - `CLOUDFLARE_ACCOUNT_ID` : コピーした Account ID
   - `PASSKEY_HMAC_SECRET` : 任意のランダム文字列（署名用シークレット）
3. **デプロイして URL を設定**
   - `main` に push（または GitHub Actions の `Deploy Passkey Worker to Cloudflare` を手動実行 `Run workflow`）
   - 発行された URL（例: `https://wasechat-passkey-worker.<your-subdomain>.workers.dev`）を GitHub の `Variables`（または `Secrets`）に `VITE_CLOUDFLARE_PASSKEY_URL` として登録し、`Deploy to Firebase on merge` を実行すると本番サイト（Firebase Hosting）にも反映されます。
