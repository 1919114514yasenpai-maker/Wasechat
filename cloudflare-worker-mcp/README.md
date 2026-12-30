# wasechat-mcp-server (Cloudflare Workers MCP Server)

Wasechat の機能（チャットルーム・メッセージ・タイムライン・ブログ・プロフィール照会等）を **Model Context Protocol (MCP 2025-03-26 / 2024-11-05 Streamable HTTP)** として公開する Cloudflare Worker です。同じ MCP ハンドラはアプリ本体（`/api/mcp`）にも組み込まれています。

## エンドポイント

- `GET /health` — 稼働状態・対応プロトコル確認
- `POST /mcp`（および `POST /`）— MCP JSON-RPC 2.0 Streamable HTTP エンドポイント

## デプロイ手順（Cloudflare Workers）

```bash
cd cloudflare-worker-mcp
npm install
npx wrangler deploy
```

### 推奨シークレット設定

```bash
# 任意: Claude Desktop / Cursor 等の MCP クライアント向け固定アクセストークン（16文字以上のランダム文字列）
npx wrangler secret put MCP_ACCESS_TOKEN

# 任意: MCP_ACCESS_TOKEN 利用時に紐付ける自身の Wasechat ID
npx wrangler secret put MCP_SERVICE_USER_ID

# 任意: Firestore サーバー権限参照・書き込み用サービスアカウント JSON
npx wrangler secret put FIREBASE_SERVICE_ACCOUNT_JSON
```

## 認証方式

1. **Firebase ID トークン (`Authorization: Bearer <Firebase ID Token>`)**
   - Google JWKS (`RS256`) で署名と有効期限を検証し、ログイン中ユーザーの権限範囲内でのみルーム閲覧・投稿を許可します。
2. **MCP アクセストークン (`Authorization: Bearer <MCP_ACCESS_TOKEN>`)**
   - 環境シークレットに設定された場合のみ有効です。非設定時は一切受け付けません。

## クライアント接続設定例（Claude Desktop / Cursor 等）

```json
{
  "mcpServers": {
    "wasechat": {
      "type": "streamable-http",
      "url": "https://wasechat-mcp-server.<your-subdomain>.workers.dev/mcp",
      "headers": {
        "Authorization": "Bearer <YOUR_FIREBASE_ID_TOKEN_OR_MCP_ACCESS_TOKEN>"
      }
    }
  }
}
```
