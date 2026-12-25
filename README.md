# Wasechat

**Wasechat** は、暗号化ペアチャット、公開タイムライン、スタンプショップや着せ替え機能を備えたコミュニケーションSNSです。

![Version](https://img.shields.io/badge/version-1.0.3-7c3aed)
![License](https://img.shields.io/badge/license-PolyForm_Noncommercial_1.0.0-orange)
![Node](https://img.shields.io/badge/node-%3E%3D20-339933)

---

## 主な機能

- **暗号化チャット & 通話**: E2EEペアチャット・プライベートルーム、消滅メッセージ、安全番号QR照合、WebRTC音声・ビデオ通話（最大6人）
- **タイムライン・ブログ**: 公開／限定投稿、コメント、ブックマーク、下書き・予約投稿
- **ショップ & カスタマイズ**: スタンプ・テーマ・カードフレームの作成・購入・着せ替え
- **通知・認証・プライバシー**: パスキー（WebAuthn）ログイン、Web Push 通知、QRコード共有、最終アクティブ時刻の非記録

---

## 開発環境セットアップ

### 前提条件

- Node.js 20 以上
- npm

### 手順

```bash
# 1. 依存関係のインストール
npm install

# 2. 環境変数ファイルの作成（必要な値を設定）
cp .env.example .env

# 3. 開発サーバーの起動
npm run dev
```

---

## 主なコマンド

| コマンド | 内容 |
| :--- | :--- |
| `npm run dev` | 開発サーバー起動 |
| `npm run build` | 本番用ビルド |
| `npm start` | ビルド済みアプリの起動 |
| `npm run lint` | 型チェック・Lint 実行 |
| `npm test` | ユニットテスト実行 |

---

## ライセンス

[PolyForm Noncommercial License 1.0.0](./LICENSE)（改変・再配布可／商用利用不可）
