# GitHub経由でFirebase自動デプロイ（Hosting + Firestore Rules）設定ガイド

GitHubリポジトリへ `push`（`main` または `master` ブランチ）した際に、GitHub Actionsが自動でビルドし、Firebase（`wasechat-c6d1f`）へ以下を自動デプロイします：
1. **Firebase Hosting**（Webフロントエンド画面）
2. **Firestore Security Rules**（`firestore.rules` セキュリティルール）

※**Cloud Functions は課金（クレジットカード）登録が必須なため除外**し、**完全無料（Sparkプラン）のままクレカ登録不要**で動く構成にしています。

---

## 1. サービスアカウントに必要な権限
- **Firebase Hosting 管理者** (`roles/firebasehosting.admin`)
- **Firebase Rules 管理者** (`roles/firebaserules.admin`)
*(※または一括で「Firebase 管理者」が付与されていればOKです)*

---

## 2. GitHubへPushする手順

```bash
git add .
git commit -m "fix: deploy hosting and firestore rules without cloud functions"
git push origin main
```

プッシュ後、GitHub の **「Actions」** タブでデプロイが開始され、Artifact Registry などの課金エラーなしで正常に完了します。
