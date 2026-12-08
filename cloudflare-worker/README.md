# Wasechat パスキー鍵発行用 Cloudflare Worker

クレジットカード登録不要の **Cloudflare Workers 無料プラン** を使って、FIDO2 / WebAuthn のチャレンジ発行・公開鍵登録検証・署名検証を行うエッジAPIです。
既存の通知用 Worker（`wasechat-push`）とは別の Worker（`wasechat-passkey-worker`）として動作するため、既存の通知機能に影響を与えずに追加できます。

## Cloudflare ダッシュボードの Git 連携でのデプロイ手順（パターンB）

1. **Cloudflare ダッシュボード → Workers & Pages → アプリを作成 → Git リポジトリを接続**
2. 以下のように設定：
   - **プロジェクト名**: `wasechat-passkey-worker`（`wrangler.toml` の `name` と一致させる）
   - **ビルド コマンド**: `npm run build`（または空欄）
   - **デプロイ コマンド**: `npx wrangler deploy`
   - **詳細設定 → ルートディレクトリ（パス）**: `cloudflare-worker`
3. デプロイ後、作成した Worker の **「設定」→「変数とシークレット」** に `PASSKEY_HMAC_SECRET`（暗号化シークレット）を追加
4. 発行された URL（例: `https://wasechat-passkey-worker.<your-subdomain>.workers.dev`）を GitHub の `Variables`（または `Secrets`）に `VITE_CLOUDFLARE_PASSKEY_URL` として登録し、`Deploy to Firebase on merge` を実行すると本番サイト（Firebase Hosting）にも反映されます。
