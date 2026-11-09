# GitHub経由でFirebase全自動デプロイ（Hosting + Rules + Functions）設定ガイド

GitHubリポジトリへ `push`（`main` または `master` ブランチ）した際に、GitHub Actionsが自動でビルドし、以下のすべてを Firebase（`wasechat-c6d1f`）へ一括デプロイするように構成されています：
1. **Firebase Hosting**（Webフロントエンド画面）
2. **Firestore Security Rules**（`firestore.rules` セキュリティルール）
3. **Cloud Functions**（`/api/send-push` Web Push通知用バックエンドサーバー）

---

## 1. サービスアカウントに必要な権限（重要）

GitHub Secrets に登録するサービスアカウント（`FIREBASE_SERVICE_ACCOUNT_WASECHAT_C6D1F`）には、Functions や Rules をデプロイするための権限が必要です。

### 一括で付与する場合（一番簡単）
[Google Cloud Console - IAM 画面](https://console.cloud.google.com/iam-admin/iam?project=wasechat-c6d1f) で、該当のサービスアカウントに以下のいずれかのロールを付与します：
- **Firebase 管理者** (`roles/firebase.admin`)
- または **編集者** (`roles/editor`)

### 個別に付与する場合
- **Firebase Hosting 管理者** (`roles/firebasehosting.admin`)
- **Firebase Rules 管理者** (`roles/firebaserules.admin`)
- **Cloud Functions 管理者** (`roles/cloudfunctions.admin`)
- **サービス アカウント ユーザー** (`roles/iam.serviceAccountUser`)
- **Cloud Build 編集者** (`roles/cloudbuild.builds.editor`)
- **Artifact Registry 書き込み** (`roles/artifactregistry.writer`)

---

## 2. GitHub Secrets の登録確認
GitHub リポジトリの **Settings ➔ Secrets and variables ➔ Actions** にて、以下が登録されていることを確認してください：
- **Name**: `FIREBASE_SERVICE_ACCOUNT_WASECHAT_C6D1F`
- **Secret**: サービスアカウントの JSON キー全文

---

## 3. GitHubへPushする手順

```bash
git add .
git commit -m "feat: setup full auto deployment for Hosting, Rules, and Functions"
git push origin main
```

プッシュ後、GitHub の **「Actions」** タブでデプロイが開始され、約2〜3分で Hosting、Firestore ルール、Functions のすべてが本番環境に自動反映されます。
