# GitHub経由でFirebase Hostingへ自動デプロイする設定ガイド

GitHubリポジトリへ `push`（`main` または `master` ブランチ）した際に、GitHub Actionsが自動でビルドおよびFirebase Hostingへのデプロイを実行するように設定されています。

---

## ⚠️ エラー「The process '.../npx' failed with exit code 1」の解決方法

このエラーは `FirebaseExtended/action-hosting-deploy`（裏で動く `firebase-tools`）が実行途中で失敗した際に出力される汎用エラーです。主な原因と対処法は以下の通りです：

### 原因1: GitHub Secretsにサービスアカウントキーが未登録または空
GitHub ActionsがFirebaseへの認証を行えずにエラーになります。
**【解決手順】**
1. [Google Cloud サービスアカウント管理画面](https://console.cloud.google.com/iam-admin/serviceaccounts?project=wasechat-c6d1f) を開きます。
2. サービスアカウント（例: `firebase-adminsdk` または作成したアカウント）を選択します。
3. **「キー」タブ ➔「鍵を追加」➔「新しい鍵を作成」➔「JSON」** を選択してダウンロードします。
4. GitHubリポジトリの **Settings ➔ Secrets and variables ➔ Actions** を開きます。
5. **New repository secret** をクリック：
   - **Name**: `FIREBASE_SERVICE_ACCOUNT_WASECHAT_C6D1F`
   - **Secret**: ダウンロードしたJSONファイルの中身（最初から最後まで全体）を貼り付けます。
6. 保存後、GitHub Actionsを再実行します。

### 原因2: サービスアカウントに必要な権限（ロール）が不足している
サービスアカウントにデプロイ権限がないとHTTP 403で失敗します。
**【解決手順】**
[Google Cloud IAM画面](https://console.cloud.google.com/iam-admin/iam?project=wasechat-c6d1f) で該当サービスアカウントに以下のロールが付与されていることを確認してください：
- **Firebase Hosting 管理者** (`roles/firebasehosting.admin`)
- （Service Management / Service Account Userなどの基本権限）

### 原因3: firebase.json の rewrite設定（※修正済み）
存在しないCloud Functions（`/api/**` ➔ `function: api`）を参照していると、Firebase Hostingがルーティング検証でエラーになりデプロイを拒否します。
今回、`firebase.json` の設定をSPA向け（すべてのパスを `/index.html` にルーティング）にクリーンアップ済みです。

---

## 3. GitHubへ変更をプッシュして再実行

```bash
git add .
git commit -m "fix: resolve firebase hosting deploy action issues"
git push origin main
```
プッシュ後、GitHubリポジトリの **「Actions」** タブを開き、緑色のチェック（成功）になることを確認してください。
