# wasechat-push (Cloudflare Worker)

Wasechat の Web Push 通知送信用 Cloudflare Worker です。

> **注意**: すでに Cloudflare ダッシュボード上で稼働中の `wasechat-push` に独自コードがある場合は、GitHub 連携を有効にする前にその内容を `cloudflare-worker-push/src/index.ts` に反映してください（既存の通知動作を維持できます）。

## Cloudflare ダッシュボード（Git 連携）の設定値

- **リポジトリ**: `1919114514yasenpai-maker/Wasechat`
- **Production branch**: `main`
- **Root directory**: `cloudflare-worker-push`
- **Build command**: `npm run build`
- **Deploy command**: `npx wrangler deploy`
- **Watch paths**: `cloudflare-worker-push/*`

## 必要な Secrets（Cloudflare Worker の Settings → Variables and Secrets）

| 名前 | 種別 | 内容 |
| --- | --- | --- |
| `VAPID_PUBLIC_KEY` | Plaintext または Secret | Web Push 公開鍵（フロントの `VAPID_PUBLIC_KEY` と一致させる） |
| `VAPID_PRIVATE_KEY` | Secret | Web Push 秘密鍵（Base64URL の P-256 `d` 値） |
| `VAPID_SUBJECT` | Plaintext（任意） | `mailto:...`（`wrangler.toml` にも初期値あり） |
| `ALLOWED_ORIGINS` | Plaintext（任意） | 許可オリジン（`wrangler.toml` にも初期値あり） |

## GitHub Actions で自動デプロイする場合の Secrets

- `CLOUDFLARE_API_TOKEN`（Workers Scripts Edit 権限）
- `CLOUDFLARE_ACCOUNT_ID`（任意）
- `VAPID_PUBLIC_KEY`（任意・登録すると自動同期）
- `VAPID_PRIVATE_KEY`（任意・登録すると自動同期）
- `VAPID_SUBJECT`（任意・登録すると自動同期）
