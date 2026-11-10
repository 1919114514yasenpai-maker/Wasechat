/**
 * Firestore Security Rules Test Suite for Wasechat
 * 
 * This suite verifies the "Dirty Dozen" security payloads defined in security_spec.md.
 * To run these tests:
 * 1. Install dependencies: npm install --save-dev @firebase/rules-unit-testing
 * 2. Start Firestore Emulator: firebase emulators:start --only firestore
 * 3. Run tests: npx jest src/firestore.rules.test.ts
 */

import { assertFails, assertSucceeds, initializeTestEnvironment, RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { readFileSync } from 'fs';

const PROJECT_ID = 'wasechat-security-test';
const appId = 'c_68da442d1d346823_migration_html-842';
const rootPath = `artifacts/${appId}/public/data`;

describe('Wasechat Security Fortress Rules', () => {
  let testEnv: RulesTestEnvironment;

  beforeAll(async () => {
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: {
        rules: readFileSync('firestore.rules', 'utf8'),
        host: '127.0.0.1',
        port: 8080,
      },
    });
  });

  afterAll(async () => {
    await testEnv.cleanup();
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
  });

  // [1] Identity Spoofing (なりすましユーザー登録)
  it('Payload [1] - Should deny creating a user profile for a different authUid', async () => {
    const context = testEnv.authenticatedContext('attacker_uid');
    const db = context.firestore();
    const badPayload = { 
      id: 'victim_user', 
      authUid: 'victim_uid', // Attacker trying to set victim's UID
      time: Date.now() 
    };
    await assertFails(db.doc(`${rootPath}/users/victim_user`).set(badPayload));
  });

  // [2] Shadow Field Injection (不正フィールド割り当てによる権限昇格)
  it('Payload [2] - Should deny self-assigning isAdmin: true', async () => {
    const context = testEnv.authenticatedContext('new_user_uid');
    const db = context.firestore();
    const shadowPayload = { 
      id: 'new_user', 
      authUid: 'new_user_uid', 
      time: Date.now(),
      isAdmin: true // Malicious field
    };
    await assertFails(db.doc(`${rootPath}/users/new_user`).set(shadowPayload));
  });

  // [3] Message Hijacking (他者名義による虚偽メッセージ送信)
  it('Payload [3] - Should deny sending messages as another user', async () => {
    const context = testEnv.authenticatedContext('attacker_uid');
    const db = context.firestore();
    // Pre-create user to satisfy ownsCustomId exists() check
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const adminDb = context.firestore();
      await adminDb.doc(`${rootPath}/users/victim_user`).set({ id: 'victim_user', authUid: 'victim_uid', time: 0 });
    });

    const fakeMessage = { 
      id: 'msg_999', 
      u: 'victim_user', 
      t: 'Hijacked!', 
      time: Date.now(), 
      roomId: 'public' 
    };
    await assertFails(db.doc(`${rootPath}/messages/msg_999`).set(fakeMessage));
  });

  // [5] Immutable Field Tampering (作成後の所有者書き換え)
  it('Payload [5] - Should deny updating immutable field "u" in timeline', async () => {
    const context = testEnv.authenticatedContext('owner_uid');
    const db = context.firestore();
    
    // Setup initial tweet
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const adminDb = context.firestore();
      await adminDb.doc(`${rootPath}/users/owner_user`).set({ id: 'owner_user', authUid: 'owner_uid', time: 0 });
      await adminDb.doc(`${rootPath}/timeline/tweet_1`).set({ id: 'tweet_1', u: 'owner_user', t: 'Original', time: 0 });
    });

    const docRef = db.doc(`${rootPath}/timeline/tweet_1`);
    await assertFails(docRef.update({ u: 'hacker_user' }));
  });

  // [8] Privilege Escalation via Ban Modification (自己凍結解除)
  it('Payload [8] - Should deny non-admins from modifying bans', async () => {
    const context = testEnv.authenticatedContext('banned_uid');
    const db = context.firestore();
    
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const adminDb = context.firestore();
      await adminDb.doc(`${rootPath}/bans/banned_uid`).set({ banned: true, adminId: 'admin_1', time: 0 });
    });

    await assertFails(db.doc(`${rootPath}/bans/banned_uid`).update({ banned: false }));
  });

  // [10] Illegal Action Shortcut (タイムライン更新に偽装した全フィールド上書き)
  it('Payload [10] - Should deny updating "t" when performing "likes" action', async () => {
    const context = testEnv.authenticatedContext('visitor_uid');
    const db = context.firestore();

    await testEnv.withSecurityRulesDisabled(async (context) => {
      const adminDb = context.firestore();
      await adminDb.doc(`${rootPath}/timeline/tweet_1`).set({ id: 'tweet_1', u: 'owner', t: 'Original', time: 0 });
    });

    await assertFails(db.doc(`${rootPath}/timeline/tweet_1`).update({ 
      t: 'Modified content', 
      likes: { 'visitor_uid': true } 
    }));
  });
});
