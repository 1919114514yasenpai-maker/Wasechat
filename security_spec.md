# セキュリティ仕様書 (Security Specification)
## 個人情報保護法（第18条、第20条、第23条、第25条〜28条）準拠設計

本仕様書は、Wasechatにおける個人情報の漏洩、改ざん、不正アクセス、なりすましを防止し、日本の個人情報保護法が要求する「安全管理措置（第20条）」をFirestoreセキュリティルールで完全に満たすための技術的設計、不変条件（データ・インバリアント）、および脆弱性検証用ペイロードを定義するものです。

---

## 1. データ不変条件 (Data Invariants)

個人情報保護の観点から、システム内のすべてのドキュメントは以下の不変条件を数学的に満たす必要があります。

### I. 識別子の一貫性と真正性（個人情報保護法 第20条・なりすまし防止）
1. **ユーザー・プロファイルの保護**: ユーザー情報の作成（登録）は、認証された当人のUID（`request.auth.uid`）と、対象プロファイルドキュメントの内部フィールド（`authUid`）が一致している場合のみ許可されます。
2. **所有者フィールドの検証**: 各種投稿（メッセージ、タイムライン、返信、ブログ、ストーリー等）の作成において、投稿者のカスタムID（`u` または `user` フィールド）は、送信者の認証UIDが実際に所有するカスタムID（`ownsCustomId`）と完全に一致しなければなりません。これにより、第三者のユーザー名での偽装投稿を完全に防止します。

### II. データの機密性と目的外利用の制限（個人情報保護法 第18条、第23条）
1. **ダイレクトメッセージのプライバシー**: 各部屋（`rooms`）およびメッセージ（`messages`）は、認証されたユーザーのみに開示制限され、第三者へのデータ漏洩（不正取得）を防ぎます。
2. **友達関係情報の厳格化**: フレンド関係（`friends`）の構築は、自ユーザーのID（`ownsCustomId`）が送信者として設定されているドキュメントのみ作成可能です。他者になり代わってフレンド申請を承認または送信することはできません。

### III. 完全性の維持と改ざん防止（個人情報保護法 第20条）
1. **不変フィールドの保護**: ドキュメント作成時に決定された所有者ID（`u`）およびドキュメント自身のID（`id`）は不変（Immutable）であり、事後の更新操作で変更することはできません。
2. **タイムスタンプの検証**: 作成日時（`time`）は型安全な数値（ミリ秒表現の整数）として厳格に検証されます。
3. **キー制限（Shadow Field 攻撃の防止）**: ドキュメント作成時には、不必要なフィールドの挿入を防ぐため、キーの完全一致チェック（`data.keys().hasAll()` および `data.keys().size()` による厳密制限）を各エンティティのバリデータ関数で実施します。

---

## 2. 破壊的攻撃ペイロード：ダーティ・ダース（The "Dirty Dozen" Payloads）

個人情報保護の壁を突破しようとする攻撃者が送信する可能性のある、12の致命的攻撃パターンと想定される拒否動作を記述します。

### [1] Identity Spoofing (なりすましユーザー登録)
- **説明**: 認証されていない第三者が、特定のユーザーID（`target_user`）でプロファイルを作成し、他人の個人情報を詐取・改ざんする。
- **ペイロード**:
  ```json
  {
    "id": "target_user",
    "pass": "hacked_password_123",
    "authUid": "attacker_uid_999",
    "name": "偽装されたユーザー"
  }
  ```
- **期待する動作**: `PERMISSION_DENIED`（作成者の認証UIDと一致しないため拒否）

### [2] Shadow Field Injection (不正フィールド割り当てによる権限昇格)
- **説明**: ユーザープロファイル登録時に、管理者権限フラグ（`isAdmin: true`）やロール設定（`role: "admin"`）をペイロードに紛れ込ませて管理者権限を自己付与する。
- **ペイロード**:
  ```json
  {
    "id": "new_user_abc",
    "pass": "safe_pass_333",
    "authUid": "auth_uid_abc",
    "isAdmin": true,
    "role": "admin"
  }
  ```
- **期待する動作**: `PERMISSION_DENIED`（バリデータの `keys().size()` 制限または権限チェックにより自己付与を拒否）

### [3] Message Hijacking (他者名義による虚偽メッセージ送信)
- **説明**: メッセージ作成時に、送信者ID（`u`）に他人のカスタムユーザーIDを設定し、他人のふりをして虚偽の情報を発信する（なりすましによる名誉毀損・プライバシー侵害）。
- **ペイロード**:
  ```json
  {
    "id": "msg_999",
    "u": "victim_user_id",
    "t": "このメッセージは乗っ取りメッセージです。",
    "time": 1780000000000,
    "room": "room_lobby"
  }
  ```
- **期待する動作**: `PERMISSION_DENIED`（`ownsCustomId("victim_user_id")` が `false` のため拒否）

### [4] Unbounded List Flooding (メモリ・請求を枯渇させるリスト肥大化)
- **説明**: 配列フィールド（例: フレンド一覧、未読一覧など）に数万件のゴミデータを一挙に挿入し、読み取りコスト（Denial of Wallet）やクライアントクラッシュを引き起こす。
- **ペイロード**: `authUids` リストに 10000 個の要素を突っ込む。
- **期待する動作**: `PERMISSION_DENIED`（リストサイズが制限値 `size() <= 100` を超過するため拒否）

### [5] Immutable Field Tampering (作成後の所有者書き換え)
- **説明**: メッセージやブログの作成後に、更新（`update`）リクエストを送り、所有者フィールド（`u`）を他人のIDに書き換えて責任転嫁する。
- **ペイロード**:
  ```json
  {
    "u": "other_user_id"
  }
  ```
- **期待する動作**: `PERMISSION_DENIED`（`!('u' in incoming()) || incoming().u == existing().u` により不変フィールド書き換えを拒否）

### [6] Deny-of-Wallet Parameter Poisoning (超巨大文字列インジェクション)
- **説明**: 投稿内容（`t`）やIDフィールドに数MBの超巨大テキストを流し込み、ドキュメントの最大サイズ制限を利用したストレージ圧迫およびネットワーク料金の増大を狙う。
- **ペイロード**:
  ```json
  {
    "id": "tweet_111",
    "u": "my_user_id",
    "t": " [10MBのランダムテキスト] ",
    "time": 1780000000000
  }
  ```
- **期待する動作**: `PERMISSION_DENIED`（`data.t.size() <= 1000` バリデーションチェックで拒否）

### [7] Timestamp Spoofing (未来・過去のタイムスタンプ偽装)
- **説明**: 投稿日時（`time`）に意図的に異常値（例: `0` や `9999999999999`）を設定し、並び替えシステムや過去ログ表示を狂わせる。
- **ペイロード**:
  ```json
  {
    "id": "tweet_222",
    "u": "my_user_id",
    "t": "未来のタイムスタンプです",
    "time": -1000000
  }
  ```
- **期待する動作**: `PERMISSION_DENIED`（ミリ秒範囲チェック `time >= 1500000000000` で拒否）

### [8] Privilege Escalation via Ban Modification (自己凍結解除)
- **説明**: 管理者によって科された利用制限（`bans`）について、制限対象者本人が `bans` コレクションの自分のドキュメントを更新して `banned: false` に書き換える。
- **ペイロード**:
  ```json
  {
    "banned": false,
    "adminId": "fake_admin_id",
    "time": 1780000000000
  }
  ```
- **期待する動作**: `PERMISSION_DENIED`（更新操作が管理者 `isAdmin()` のみ許可されているため拒否）

### [9] Unauthenticated System Disruption (未ログイン時のシステムデータ作成)
- **説明**: ログインしていない（`request.auth == null`）攻撃者が、システム設定やポリシー、バグレポートを直接作成、破壊する。
- **ペイロード**: 認証情報無しで `/policy/p_01` へ書き込み。
- **期待する動作**: `PERMISSION_DENIED`（`isSignedIn()` チェックで拒否）

### [10] Illegal Action Shortcut (タイムライン更新に偽装した全フィールド上書き)
- **説明**: 他人のツイートを「いいね（`likes`）」するアクションにおいて、ドキュメント全体のメッセージ内容（`t`）を改ざんする。
- **ペイロード**:
  ```json
  {
    "t": "改ざんされた投稿内容",
    "likes": { "attacker_id": 1 }
  }
  ```
- **期待する動作**: `PERMISSION_DENIED`（`affectedKeys().hasOnly(['likes'])` により `likes` 以外のフィールド変更を拒否）

### [11] Fake Report Attack (なりすまし通報作成)
- **説明**: システムの混乱を狙い、送信者以外のUIDを設定して通報（`reports`）を作成し、無実のユーザーに制限を科そうとする。
- **ペイロード**:
  ```json
  {
    "reporter": "victim_user_id",
    "target": "target_user_id",
    "type": "tweet",
    "reason": "虚偽の通報内容",
    "text": "ツイート内容",
    "time": 1780000000000,
    "status": "pending"
  }
  ```
- **期待する動作**: `PERMISSION_DENIED`（`ownsCustomId(incoming().reporter)` チェックにより作成者本人のIDでないため拒否）

### [12] Shop Pricing Manipulation (自作スタンプ・きせかえ価格の不当書き換え)
- **説明**: ストアに並んでいる有料テーマ（`shop_themes`）やスタンプ（`shop_stickers`）の価格を、購入者または作成者が `price: 0` に書き換えてコインを消費せずに取得する。
- **ペイロード**:
  ```json
  {
    "price": 0
  }
  ```
- **期待する動作**: `PERMISSION_DENIED`（非所有者からの変更、または管理者以外による不正変更を拒否）

---

## 3. テストランナー (The Test Runner Scheme)

本仕様に沿って、すべての破壊的攻撃ペイロードが確実に `PERMISSION_DENIED` を受けることを保証するため、以下のテストケース構造に基づいてセキュリティルールを継続的に監査します。

```typescript
// firestore.rules.test.ts 概念実装

import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';

describe('Wasechat Secure Fortress Rules Evaluation', () => {
  let testEnv;

  beforeAll(async () => {
    testEnv = await initializeTestEnvironment({
      projectId: 'wasechat-security-fortress',
      firestore: {
        rules: require('fs').readFileSync('firestore.rules', 'utf8')
      }
    });
  });

  afterAll(async () => {
    await testEnv.cleanup();
  });

  it('Payload [1] - 他人のUIDを用いたなりすまし登録は拒否されるべき', async () => {
    const context = testEnv.authenticatedContext('attacker_uid');
    const db = context.firestore();
    const badPayload = { id: 'victim_id', pass: 'hash', authUid: 'attacker_uid' };
    await assertFails(db.doc('artifacts/app_1/public/data/users/victim_id').set(badPayload));
  });

  it('Payload [2] - 自己昇格の試み (isAdmin: true) は拒否されるべき', async () => {
    const context = testEnv.authenticatedContext('new_user_uid');
    const db = context.firestore();
    const shadowPayload = { id: 'new_user', pass: 'hash', authUid: 'new_user_uid', isAdmin: true };
    await assertFails(db.doc('artifacts/app_1/public/data/users/new_user').set(shadowPayload));
  });

  it('Payload [3] - 他者名義のメッセージ送信は拒否されるべき', async () => {
    const context = testEnv.authenticatedContext('attacker_uid');
    const db = context.firestore();
    const fakeMessage = { id: 'msg_1', u: 'victim_username', t: 'Spam text', time: Date.now(), room: 'lobby' };
    await assertFails(db.doc('artifacts/app_1/public/data/messages/msg_1').set(fakeMessage));
  });

  it('Payload [5] - 作成後の所有者フィールド (u) 書き換えは拒否されるべき', async () => {
    const context = testEnv.authenticatedContext('owner_uid');
    const db = context.firestore();
    const tweetRef = db.doc('artifacts/app_1/public/data/timeline/tweet_1');
    await assertFails(tweetRef.update({ u: 'hacker_username' }));
  });

  it('Payload [10] - いいね以外への変更が混入した部分更新は拒否されるべき', async () => {
    const context = testEnv.authenticatedContext('visitor_uid');
    const db = context.firestore();
    const tweetRef = db.doc('artifacts/app_1/public/data/timeline/tweet_1');
    await assertFails(tweetRef.update({ t: '改ざんされた本文', likes: { visitor_uid: 1 } }));
  });
});
```

本セキュリティ仕様書に基づき、`firestore.rules` の実装を進めます。
