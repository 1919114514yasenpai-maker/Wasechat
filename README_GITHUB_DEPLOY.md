# GitHub経由でFirebase Hostingへ自動デプロイする設定ガイド

GitHubリポジトリへ `push`（`main` または `master` ブランチ）した際に、GitHub Actionsが自動でビルドおよびFirebase Hostingへのデプロイを実行するように設定しました。

---

## 1. 含まれるワークフロー
- **本番デプロイ (`.github/workflows/firebase-hosting-merge.yml`)**:
  `main` または `master` ブランチに push / マージされると自動で本番環境（live channel）にデプロイされます。GitHub Actionsタブからの手動実行（workflow_dispatch）にも対応しています。
- **プレビューデプロイ (`.github/workflows/firebase-hosting-pull-request.yml`)**:
  Pull Requestが作成されると、動作確認用のプレビューURLを自動生成してPRコメントに投稿します。

---

## 2. 初回セットアップ手順

デプロイを実行するために、GitHubリポジトリにFirebaseへのアクセス権限（サービスアカウントキー）を登録します。以下の**方法A**または**方法B**のいずれかを実施してください。

### 【方法A: Firebase CLIで自動設定（推奨・一番簡単）】
ローカルのターミナル（プロジェクトディレクトリ）で以下を実行するだけです：

```bash
firebase init hosting:github
```
1. 画面の指示に従ってGitHubアカウントを認証します。
2. デプロイ対象リポジトリ名（例: `ユーザー名/リポジトリ名`）を入力します。
3. デプロイ前ビルドスクリプトとして `npm run build` を選択します。
4. これによりGitHub Secretsにサービスアカウントキーが自動登録されます。

---

### 【方法B: 手動でGitHub Secretsに設定する場合】

1. **サービスアカウントキー（JSON）を取得**:
   - [Google Cloud Console - サービスアカウント](https://console.cloud.google.com/iam-admin/serviceaccounts?project=wasechat-c6d1f) にアクセスします。
   - プロジェクト `wasechat-c6d1f` を選択します。
   - `firebase-adminsdk` または「サービスアカウントを作成」から新しいサービスアカウントを作成（ロールに **Firebase Hosting 管理者 (roles/firebasehosting.admin)** を付与）します。
   - 対象サービスアカウントの「キー」タブ ➔「鍵を追加」➔「新しい鍵を作成」➔ **JSON** を選択してダウンロードします。

2. **GitHubリポジトリにSecretを登録**:
   - お使いのGitHubリポジトリを開きます。
   - **Settings**（設定） ➔ **Secrets and variables** ➔ **Actions** を開きます。
   - **New repository secret** ボタンをクリックします。
   - **Name**: `FIREBASE_SERVICE_ACCOUNT_WASECHAT_C6D1F`（または `FIREBASE_SERVICE_ACCOUNT`）
   - **Secret**: ダウンロードしたJSONファイルの中身をすべて貼り付けます。
   - **Add secret** をクリックして保存します。

---

## 3. GitHubへPushする手順

ローカルや環境でコミットしてGitHubにプッシュします：

```bash
# Git初期化（まだの場合）
git init
git add .
git commit -m "feat: configure Firebase Hosting CI/CD via GitHub Actions"

# ブランチ名をmainに変更
git branch -M main

# リモートリポジトリを追加（ご自身のGitHub URLに変更してください）
git remote add origin https://github.com/<your-username>/<your-repo-name>.git

# プッシュ
git push -u origin main
```

プッシュが完了すると、GitHubリポジトリの **「Actions」** タブでデプロイジョブが自動起動し、Firebase Hostingへ反映されます！
