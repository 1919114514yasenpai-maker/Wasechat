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
        rules: readFileSync(process.env.FIRESTORE_RULES_PATH ?? 'firestore.rules', 'utf8'),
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

  it.each(['pass', 'secretQuestion', 'secretAnswer', 'masterKey'])(
    'keeps %s out of new or updated profiles',
    async (field) => {
      const uid = 'profile_owner_uid';
      const profile = { id: 'profile_owner', authUid: uid, time: 1 };
      const path = `${rootPath}/users/${profile.id}`;
      const owner = testEnv.authenticatedContext(uid).firestore().doc(path);
      const adminUid = 'profile_admin_uid';
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await context.firestore().doc(`${rootPath}/admins/${adminUid}`).set({ active: true });
      });
      const admin = testEnv.authenticatedContext(adminUid).firestore().doc(path);

      await assertFails(owner.set({ ...profile, [field]: 'synthetic-value' }));
      await assertSucceeds(owner.set(profile));
      await assertFails(owner.update({ [field]: 'synthetic-value' }));
      await assertFails(admin.update({ [field]: 'synthetic-value' }));
    },
  );

  it('allows normal profile updates and cleanup on an existing legacy profile', async () => {
    const path = `${rootPath}/users/legacy_profile`;
    const uid = 'legacy_profile_uid';
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await context.firestore().doc(path).set({
        id: 'legacy_profile', authUid: uid, time: 1,
        pass: 'synthetic-legacy-value', masterKey: 'synthetic-legacy-key',
      });
    });
    const owner = testEnv.authenticatedContext(uid).firestore().doc(path);
    await assertFails(owner.update({ pass: 'synthetic-replacement' }));
    await assertSucceeds(owner.update({ name: 'Updated profile' }));
    await assertSucceeds(owner.set({ id: 'legacy_profile', authUid: uid, time: 1, name: 'Clean profile' }));
    const profile = (await owner.get()).data();
    expect(profile).not.toHaveProperty('pass');
    expect(profile).not.toHaveProperty('masterKey');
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

  // [12] Shop & Stamp Application Integrity
  it('Payload [12a] - Should allow owner to submit valid theme application and deny self-approval', async () => {
    const context = testEnv.authenticatedContext('creator_uid');
    const db = context.firestore();

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc(`${rootPath}/users/creator_1`).set({
        id: 'creator_1',
        authUid: 'creator_uid',
        time: 1700000000000
      });
    });

    const appIdDoc = 'app_theme_12345';
    await assertSucceeds(db.doc(`${rootPath}/stamp_applications/${appIdDoc}`).set({
      id: appIdDoc,
      u: 'creator_1',
      applicantId: 'creator_1',
      authUid: 'creator_uid',
      title: 'テストテーマ',
      price: 50,
      imageUrl: 'data:image/png;base64,iVBORw0KGgo=',
      themeConfig: {
        primary: '#8b5cf6',
        bgLight: '#f8fafc',
        textLight: '#1e293b',
        headerLight: '#ffffff',
        bgDark: '#0f172a',
        textDark: '#f8fafc',
        headerDark: '#1e293b'
      },
      status: 'pending',
      isTheme: true,
      time: Date.now()
    }));

    // Applicant cannot self-approve
    await assertFails(db.doc(`${rootPath}/stamp_applications/${appIdDoc}`).update({ status: 'approved' }));
    // Applicant can cancel their own pending application
    await assertSucceeds(db.doc(`${rootPath}/stamp_applications/${appIdDoc}`).update({ status: 'cancelled' }));
  });

  it('Payload [12b] - Should deny non-admins from manipulating shop_themes price', async () => {
    const context = testEnv.authenticatedContext('attacker_uid');
    const db = context.firestore();

    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc(`${rootPath}/shop_themes/theme_1`).set({
        id: 'theme_1',
        name: 'Paid Theme',
        price: 100,
        creator: 'creator_1',
        themeConfig: {
          primary: '#8b5cf6',
          bgLight: '#f8fafc',
          textLight: '#1e293b',
          headerLight: '#ffffff',
          bgDark: '#0f172a',
          textDark: '#f8fafc',
          headerDark: '#1e293b'
        },
        time: 1700000000000
      });
    });

    await assertFails(db.doc(`${rootPath}/shop_themes/theme_1`).update({ price: 0 }));
  });

  it('Payload [12c] - Should allow admin to approve and reject both modern and legacy stamp applications', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.doc(`${rootPath}/admins/admin_uid`).set({ role: 'admin', userId: 'admin_user', time: 0 });
      await db.doc(`${rootPath}/stamp_applications/legacy_theme_1`).set({
        u: 'legacy_creator',
        title: '旧テーマ',
        price: 0,
        status: 'pending',
        isTheme: true,
        themeConfig: { primary: '#8b5cf6' },
        legacyExtra: true
      });
      await db.doc(`${rootPath}/stamp_applications/modern_pack_1`).set({
        id: 'modern_pack_1',
        u: 'creator_1',
        applicantId: 'creator_1',
        authUid: 'creator_uid',
        title: 'スタンプパック',
        price: 100,
        imageUrl: 'data:image/png;base64,iVBORw0KGgo=',
        items: ['data:image/png;base64,iVBORw0KGgo='],
        isPack: true,
        status: 'pending',
        time: 1700000000000
      });
    });

    const adminCtx = testEnv.authenticatedContext('admin_uid');
    const adminDb = adminCtx.firestore();

    // Admin can reject legacy theme application even with missing applicantId/authUid & extra fields
    await assertSucceeds(adminDb.doc(`${rootPath}/stamp_applications/legacy_theme_1`).update({ status: 'rejected' }));

    // Admin can approve modern pack application and publish to shop_stickers
    await assertSucceeds(adminDb.doc(`${rootPath}/shop_stickers/pack_modern_pack_1`).set({
      id: 'pack_modern_pack_1',
      name: 'スタンプパック',
      price: 100,
      icon: '🎨',
      creator: 'creator_1',
      imageUrl: 'data:image/png;base64,iVBORw0KGgo=',
      items: ['data:image/png;base64,iVBORw0KGgo='],
      time: Date.now()
    }));
    await assertSucceeds(adminDb.doc(`${rootPath}/stamp_applications/modern_pack_1`).update({ status: 'approved' }));
  });

  // [13] Client-Side Account-Linking Modification Blocking (Server-Only Enforcement)
  it('Payload [13] - Should deny client-side modification of authUid, authUids, email, or authProvider even with verified email', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc(`${rootPath}/users/user_multi`).set({
        id: 'user_multi',
        authUid: 'pc_uid',
        authUids: ['pc_uid'],
        email: 'member@example.com',
        authProvider: 'google',
        isMigrated: true,
        disabledLegacyLogin: true,
        time: 1700000000000
      });
    });

    const unverifiedCtx = testEnv.authenticatedContext('attacker_uid', {
      email: 'member@example.com',
      email_verified: false,
      firebase: { sign_in_provider: 'password' }
    });
    await assertFails(unverifiedCtx.firestore().doc(`${rootPath}/users/user_multi`).update({
      authUid: 'attacker_uid',
      authUids: ['pc_uid', 'attacker_uid']
    }));

    const verifiedCtx = testEnv.authenticatedContext('ipad_uid', {
      email: 'member@example.com',
      email_verified: true,
      firebase: { sign_in_provider: 'password' }
    });
    await assertFails(verifiedCtx.firestore().doc(`${rootPath}/users/user_multi`).update({
      authUid: 'ipad_uid',
      authUids: ['pc_uid', 'ipad_uid'],
      authProvider: 'password'
    }));

    const ownerCtx = testEnv.authenticatedContext('pc_uid', {
      email: 'member@example.com',
      email_verified: true,
      firebase: { sign_in_provider: 'google.com' }
    });
    await assertFails(ownerCtx.firestore().doc(`${rootPath}/users/user_multi`).update({
      email: 'new-email@example.com'
    }));
  });

  // [14] Self-Coin Inflation Blocking
  it('Payload [14] - Should deny self-minting huge coins while allowing normal purchases and small bonuses', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc(`${rootPath}/users/coin_user`).set({
        id: 'coin_user',
        authUid: 'coin_uid',
        coins: 50,
        time: 1700000000000
      });
    });

    const userCtx = testEnv.authenticatedContext('coin_uid');
    // Attacker tries to inflate coins to 99999
    await assertFails(userCtx.firestore().doc(`${rootPath}/users/coin_user`).update({ coins: 99999 }));
    // Normal share bonus (+100) is allowed
    await assertSucceeds(userCtx.firestore().doc(`${rootPath}/users/coin_user`).update({ coins: 150 }));
  });

  // [15] users_secrets Confidentiality & Overwrite Blocking
  it('Payload [15] - Should deny non-owners from reading migrated user secrets or overwriting any user secrets', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.doc(`${rootPath}/users/migrated_u`).set({
        id: 'migrated_u',
        authUid: 'migrated_uid',
        isMigrated: true,
        disabledLegacyLogin: true,
        time: 1700000000000
      });
      await db.doc(`${rootPath}/users_secrets/migrated_u`).set({
        pass: 'a'.repeat(128),
        secretQuestion: 'q',
        secretAnswer: 'b'.repeat(128),
        masterKey: 'c'.repeat(128)
      });
      await db.doc(`${rootPath}/users/legacy_u`).set({
        id: 'legacy_u',
        authUid: 'legacy_uid',
        time: 1700000000000
      });
      await db.doc(`${rootPath}/users_secrets/legacy_u`).set({
        pass: 'd'.repeat(128),
        masterKey: ''
      });
    });

    const attackerCtx = testEnv.authenticatedContext('attacker_uid');
    // Non-owner cannot read migrated user's secrets
    await assertFails(attackerCtx.firestore().doc(`${rootPath}/users_secrets/migrated_u`).get());
    // Non-owner cannot overwrite even unmigrated user's password
    await assertFails(attackerCtx.firestore().doc(`${rootPath}/users_secrets/legacy_u`).update({
      pass: 'e'.repeat(128),
      masterKey: 'hacked'
    }));
  });

  // [16] Room Membership Protection & Reply Schema Validation
  it('Payload [16] - Should deny self-joining or kicking room members, allow creator invite & self-leave, and enforce reply schema', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.doc(`${rootPath}/users/creator_u`).set({ id: 'creator_u', authUid: 'creator_uid', time: 0 });
      await db.doc(`${rootPath}/users/joiner_u`).set({ id: 'joiner_u', authUid: 'joiner_uid', time: 0 });
      await db.doc(`${rootPath}/rooms/pri_1`).set({
        id: 'pri_1',
        name: 'Secret Room',
        isPrivate: true,
        creator: 'creator_u',
        members: ['creator_u'],
        memberUids: ['creator_uid'],
        time: 0
      });
    });

    const creatorCtx = testEnv.authenticatedContext('creator_uid');
    const joinerCtx = testEnv.authenticatedContext('joiner_uid');
    // Outsider cannot kick creator or arbitrarily self-join
    await assertFails(joinerCtx.firestore().doc(`${rootPath}/rooms/pri_1`).update({
      members: ['joiner_u'],
      memberUids: ['joiner_uid']
    }));
    await assertFails(joinerCtx.firestore().doc(`${rootPath}/rooms/pri_1`).update({
      members: ['creator_u', 'joiner_u'],
      memberUids: ['creator_uid', 'joiner_uid']
    }));
    // Creator can add member
    await assertSucceeds(creatorCtx.firestore().doc(`${rootPath}/rooms/pri_1`).update({
      members: ['creator_u', 'joiner_u'],
      memberUids: ['creator_uid', 'joiner_uid']
    }));
    // Joined member can remove themselves
    await assertSucceeds(joinerCtx.firestore().doc(`${rootPath}/rooms/pri_1`).update({
      members: ['creator_u'],
      memberUids: ['creator_uid']
    }));
    // Oversized or malformed reply is denied
    await assertFails(joinerCtx.firestore().doc(`${rootPath}/replies/r1`).set({
      id: 'r1',
      tweetId: 't1',
      u: 'joiner_u',
      t: '',
      time: Date.now()
    }));
  });

  // [17] One-Time Friend QR Token Replay Prevention
  it('Payload [17] - Should allow single-use QR token redemption once and deny replay or unauthorized list', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.doc(`${rootPath}/users/alice`).set({ id: 'alice', authUid: 'alice_uid', time: 0 });
      await db.doc(`${rootPath}/users/bob`).set({ id: 'bob', authUid: 'bob_uid', time: 0 });
      await db.doc(`${rootPath}/users/eve`).set({ id: 'eve', authUid: 'eve_uid', time: 0 });
    });

    const aliceCtx = testEnv.authenticatedContext('alice_uid');
    const bobCtx = testEnv.authenticatedContext('bob_uid');
    const eveCtx = testEnv.authenticatedContext('eve_uid');
    const tokenId = 'fqr_1700000000000_AbCdEfGh123456';
    const now = Date.now();

    // Alice mints active token
    await assertSucceeds(aliceCtx.firestore().doc(`${rootPath}/friend_qr_tokens/${tokenId}`).set({
      token: tokenId,
      ownerId: 'alice',
      ownerUid: 'alice_uid',
      status: 'active',
      createdAt: now,
      expiresAt: now + 900000
    }));

    // Eve cannot list Alice's active QR tokens
    await assertFails(eveCtx.firestore().collection(`${rootPath}/friend_qr_tokens`).get());

    // Bob checks non-existent friend doc before redeeming, redeems token, and creates friend doc
    await assertSucceeds(bobCtx.firestore().doc(`${rootPath}/friends/fr_alice_bob`).get());
    await assertSucceeds(bobCtx.firestore().doc(`${rootPath}/friend_qr_tokens/${tokenId}`).update({
      status: 'used',
      usedBy: 'bob',
      usedByUid: 'bob_uid',
      usedAt: now + 1000
    }));
    await assertSucceeds(bobCtx.firestore().doc(`${rootPath}/friends/fr_alice_bob`).set({
      user: 'bob',
      friend: 'alice',
      time: now + 1000
    }));

    // Eve cannot replay or reset the already-used token
    await assertFails(eveCtx.firestore().doc(`${rootPath}/friend_qr_tokens/${tokenId}`).update({
      status: 'used',
      usedBy: 'eve',
      usedByUid: 'eve_uid',
      usedAt: now + 2000
    }));
    await assertFails(eveCtx.firestore().doc(`${rootPath}/friend_qr_tokens/${tokenId}`).update({
      status: 'active'
    }));
  });

  // [18] DM Anti-Spoofing & Participant Privacy
  it('Payload [18] - Should deny injecting forged messages into another pair DM or reading restricted DMs', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.doc(`${rootPath}/users/alice`).set({ id: 'alice', authUid: 'alice_uid', time: 0 });
      await db.doc(`${rootPath}/users/bob`).set({ id: 'bob', authUid: 'bob_uid', time: 0 });
      await db.doc(`${rootPath}/users/eve`).set({ id: 'eve', authUid: 'eve_uid', time: 0 });
      await db.doc(`${rootPath}/messages/msg_secret_1`).set({
        id: 'msg_secret_1',
        u: 'alice',
        t: 'Secret DM',
        time: 1000,
        roomId: 'dm_alice_bob',
        participants: ['alice', 'bob'],
        participantUids: ['alice_uid', 'bob_uid']
      });
    });

    const eveCtx = testEnv.authenticatedContext('eve_uid');
    // Eve cannot inject a message into dm_alice_bob
    await assertFails(eveCtx.firestore().doc(`${rootPath}/messages/msg_forged_1`).set({
      id: 'msg_forged_1',
      u: 'eve',
      t: 'Injected',
      time: Date.now(),
      roomId: 'dm_alice_bob',
      participants: ['alice', 'bob']
    }));
    // Eve cannot read alice & bob's DM
    await assertFails(eveCtx.firestore().doc(`${rootPath}/messages/msg_secret_1`).get());
  });

  // [19] Real-Time Poll Voter Integrity (DM & Private Chat Only)
  it('Payload [19] - Should deny public polls, allow DM poll voting only for own authUid, and deny outsider votes or forged keys', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.doc(`${rootPath}/users/alice`).set({ id: 'alice', authUid: 'alice_uid', time: 0 });
      await db.doc(`${rootPath}/users/bob`).set({ id: 'bob', authUid: 'bob_uid', time: 0 });
      await db.doc(`${rootPath}/users/eve`).set({ id: 'eve', authUid: 'eve_uid', time: 0 });
    });

    const aliceCtx = testEnv.authenticatedContext('alice_uid');
    const bobCtx = testEnv.authenticatedContext('bob_uid');
    const eveCtx = testEnv.authenticatedContext('eve_uid');
    const pollId = 'poll_1700000000000_AbCd1234';

    // Public poll creation must be denied
    await assertFails(aliceCtx.firestore().doc(`${rootPath}/polls/poll_public_1`).set({
      id: 'poll_public_1',
      question: '公開投票',
      options: ['A', 'B'],
      votes: {},
      creator: 'alice',
      creatorUid: 'alice_uid',
      isAnonymous: false,
      isClosed: false,
      isRestricted: false,
      roomId: 'public',
      participantUids: ['alice_uid'],
      createdAt: Date.now(),
      endsAt: 0
    }));

    // Valid DM poll creation succeeds
    await assertSucceeds(aliceCtx.firestore().doc(`${rootPath}/polls/${pollId}`).set({
      id: pollId,
      question: '今日のランチは？',
      options: ['ラーメン', 'カレー'],
      votes: {},
      creator: 'alice',
      creatorUid: 'alice_uid',
      isAnonymous: false,
      isClosed: false,
      isRestricted: true,
      roomId: 'dm_alice_bob',
      participantUids: ['alice_uid', 'bob_uid'],
      createdAt: Date.now(),
      endsAt: 0
    }));

    // Bob (DM participant) votes validly under his own UID
    await assertSucceeds(bobCtx.firestore().doc(`${rootPath}/polls/${pollId}`).update({
      votes: { bob_uid: 1 }
    }));

    // Outsider Eve cannot read or vote in alice & bob's DM poll
    await assertFails(eveCtx.firestore().doc(`${rootPath}/polls/${pollId}`).get());
    await assertFails(eveCtx.firestore().doc(`${rootPath}/polls/${pollId}`).update({
      votes: { bob_uid: 1, eve_uid: 0 }
    }));

    // Bob cannot overwrite Alice's vote or use out-of-range option index
    await assertFails(bobCtx.firestore().doc(`${rootPath}/polls/${pollId}`).update({
      votes: { bob_uid: 1, alice_uid: 0 }
    }));
    await assertFails(bobCtx.firestore().doc(`${rootPath}/polls/${pollId}`).update({
      votes: { bob_uid: 5 }
    }));
  });

  // [20] Escrow Coin Gift Atomicity (DM & Private Chat Only)
  it('Payload [20] - Should deny public room gifts, unbacked gifts, or inflating balance without valid gift tx', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.doc(`${rootPath}/users/alice`).set({ id: 'alice', authUid: 'alice_uid', coins: 300, time: 0 });
      await db.doc(`${rootPath}/users/bob`).set({ id: 'bob', authUid: 'bob_uid', coins: 50, time: 0 });
    });

    const aliceCtx = testEnv.authenticatedContext('alice_uid');
    const bobCtx = testEnv.authenticatedContext('bob_uid');
    const giftId = 'gift_1700000000000_XyZ9876';

    // Alice cannot mint a gift without deducting her coins atomically
    await assertFails(aliceCtx.firestore().doc(`${rootPath}/coin_gifts/${giftId}`).set({
      id: giftId,
      fromUser: 'alice',
      fromUid: 'alice_uid',
      toUser: 'bob',
      recipientUids: ['bob_uid'],
      amount: 200,
      message: 'ありがとう！',
      roomId: 'dm_alice_bob',
      status: 'pending',
      createdAt: Date.now()
    }));

    // Alice cannot create a gift targeting public room
    await assertFails(aliceCtx.firestore().doc(`${rootPath}/coin_gifts/gift_public_1`).set({
      id: 'gift_public_1',
      fromUser: 'alice',
      fromUid: 'alice_uid',
      toUser: 'bob',
      recipientUids: ['bob_uid'],
      amount: 50,
      message: '公開部屋NG',
      roomId: 'public',
      status: 'pending',
      createdAt: Date.now()
    }));

    // Bob cannot inflate coins via a fake lastGiftTxId
    await assertFails(bobCtx.firestore().doc(`${rootPath}/users/bob`).update({
      coins: 5000,
      lastGiftTxId: 'gift_fake_999'
    }));
  });

  // [21] Admin Official Account Toggle, Avatar Reset With Reason & Ban Controls
  it('Payload [21] - Should allow admin to set isOfficial, reset avatar with reason, and ban users while denying non-admins', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.doc(`${rootPath}/admins/admin_uid`).set({ role: 'admin', userId: 'admin_user', time: 0 });
      await db.doc(`${rootPath}/users/alice`).set({ id: 'alice', authUid: 'alice_uid', avatarUrl: 'https://example.com/a.png', time: 0 });
    });

    const adminCtx = testEnv.authenticatedContext('admin_uid');
    const aliceCtx = testEnv.authenticatedContext('alice_uid');

    // Non-admin cannot self-assign isOfficial or forge avatarResetReason
    await assertFails(aliceCtx.firestore().doc(`${rootPath}/users/alice`).update({ isOfficial: true }));
    await assertFails(aliceCtx.firestore().doc(`${rootPath}/users/alice`).update({ avatarResetReason: 'fake' }));

    // Admin can set isOfficial and reset another user's avatar with reason
    await assertSucceeds(adminCtx.firestore().doc(`${rootPath}/users/alice`).update({ isOfficial: true }));
    await assertSucceeds(adminCtx.firestore().doc(`${rootPath}/users/alice`).update({
      avatarUrl: '',
      avatarResetReason: 'ガイドライン違反のため初期画像に戻しました',
      avatarResetAt: Date.now(),
      avatarResetBy: 'admin_user'
    }));

    // Admin can also set isOfficial on a legacy user doc (missing id/time, has following/authProvider: 'legacy' and null fields)
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc(`${rootPath}/users/Everychat`).set({
        following: { alice: true },
        authProvider: 'legacy',
        role: null,
        avatarUrl: null
      });
      await ctx.firestore().doc(`${rootPath}/users/Mutsu_0120`).set({
        id: 'Mutsu_0120',
        authUid: 'mutsu_uid',
        time: 0
      });
      await ctx.firestore().doc(`${rootPath}/stamp_applications/legacy_app_null`).set({
        u: 'alice',
        title: null,
        imageUrl: null,
        status: 'pending'
      });
    });
    await assertSucceeds(adminCtx.firestore().doc(`${rootPath}/users/Everychat`).update({ isOfficial: true }));

    // Mutsu_0120 owner UID without /admins/{uid} doc (even with admin email) MUST be denied admin operations
    const mutsuCtx = testEnv.authenticatedContext('mutsu_uid', {
      email: 'aimutsu0120@gmail.com',
      email_verified: true
    });
    await assertFails(mutsuCtx.firestore().doc(`${rootPath}/users/Everychat`).update({ isOfficial: false }));
    await assertFails(mutsuCtx.firestore().doc(`${rootPath}/stamp_applications/legacy_app_null`).update({ status: 'rejected' }));

    // Existing admin grants /admins/mutsu_uid; afterwards Mutsu_0120 passes isAdmin()
    await assertSucceeds(adminCtx.firestore().doc(`${rootPath}/admins/mutsu_uid`).set({
      role: 'admin',
      userId: 'Mutsu_0120',
      active: true,
      grantedByUid: 'admin_uid',
      time: Date.now()
    }));
    await assertSucceeds(mutsuCtx.firestore().doc(`${rootPath}/users/Everychat`).update({ isOfficial: false }));
    await assertSucceeds(mutsuCtx.firestore().doc(`${rootPath}/stamp_applications/legacy_app_null`).update({ status: 'rejected' }));

    // Non-admin cannot hijack Mutsu_0120 via legacy migration
    await assertFails(aliceCtx.firestore().doc(`${rootPath}/users/Mutsu_0120`).update({
      authUid: 'alice_uid',
      authUids: ['mutsu_uid', 'alice_uid']
    }));

    // Admin can ban alice, and alice cannot ban bob
    await assertFails(aliceCtx.firestore().doc(`${rootPath}/bans/bob`).set({
      banned: true,
      time: Date.now(),
      adminId: 'alice'
    }));
    await assertSucceeds(adminCtx.firestore().doc(`${rootPath}/bans/alice`).set({
      banned: true,
      time: Date.now(),
      adminId: 'admin_user',
      reason: '迷惑行為'
    }));
  });

  // [22] Secret Question Setup for Google/Email Accounts (without legacy pass field)
  it('Payload [22] - Should allow owner without pass field to save UTF-8 secretQuestion and secretAnswer', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.doc(`${rootPath}/users/google_u`).set({
        id: 'google_u',
        authUid: 'google_uid',
        authProvider: 'google',
        time: 0
      });
    });

    const googleCtx = testEnv.authenticatedContext('google_uid');
    const otherCtx = testEnv.authenticatedContext('other_uid');

    // Owner without `pass` can save Japanese UTF-8 secretQuestion & secretAnswer hash
    await assertSucceeds(googleCtx.firestore().doc(`${rootPath}/users_secrets/google_u`).set({
      secretQuestion: '子どもの頃に一番大好きだった思い出の場所と食べ物の組み合わせは何ですか？',
      secretAnswer: 'f'.repeat(128)
    }, { merge: true }));

    // Non-owner cannot overwrite
    await assertFails(otherCtx.firestore().doc(`${rootPath}/users_secrets/google_u`).set({
      secretQuestion: '乗っ取り質問',
      secretAnswer: '0'.repeat(128)
    }, { merge: true }));
  });

  // [23] Private Bookmarks & Curated Lists Isolation and Schema Integrity
  it('Payload [23] - Should enforce owner-only access, list query isolation, and strict schema validation for bookmarks and bookmark_lists', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.doc(`${rootPath}/users/alice`).set({ id: 'alice', authUid: 'alice_uid', time: 0 });
      await db.doc(`${rootPath}/users/bob`).set({ id: 'bob', authUid: 'bob_uid', time: 0 });
    });

    const aliceCtx = testEnv.authenticatedContext('alice_uid');
    const bobCtx = testEnv.authenticatedContext('bob_uid');
    const now = Date.now();

    const listPayload = {
      id: 'bmlist_test123',
      ownerId: 'alice',
      ownerUid: 'alice_uid',
      name: '推し投稿まとめ',
      emoji: '📌',
      description: 'あとで見返すお気に入り',
      createdAt: now,
      updatedAt: now
    };
    await assertSucceeds(aliceCtx.firestore().doc(`${rootPath}/bookmark_lists/bmlist_test123`).set(listPayload));

    // Bob cannot create a list claiming Alice's ownerId or ownerUid
    await assertFails(bobCtx.firestore().doc(`${rootPath}/bookmark_lists/bmlist_spoof`).set({
      ...listPayload,
      id: 'bmlist_spoof',
      ownerUid: 'alice_uid'
    }));

    // Shadow field rejection on bookmark_lists
    await assertFails(aliceCtx.firestore().doc(`${rootPath}/bookmark_lists/bmlist_shadow`).set({
      ...listPayload,
      id: 'bmlist_shadow',
      isPublic: true
    }));

    const bmPayload = {
      id: 'bm_1234567890abcdef',
      ownerId: 'alice',
      ownerUid: 'alice_uid',
      targetType: 'tweet',
      targetId: 'tweet_abc123',
      listIds: ['bmlist_test123'],
      authorId: 'bob',
      isAnonymous: false,
      previewText: '素敵な投稿のプレビュー',
      createdAt: now,
      updatedAt: now
    };
    await assertSucceeds(aliceCtx.firestore().doc(`${rootPath}/bookmarks/bm_1234567890abcdef`).set(bmPayload));

    // Bob cannot read Alice's bookmark or list
    await assertFails(bobCtx.firestore().doc(`${rootPath}/bookmarks/bm_1234567890abcdef`).get());
    await assertFails(bobCtx.firestore().doc(`${rootPath}/bookmark_lists/bmlist_test123`).get());

    // Blanket list without ownerUid filter is denied for Bob
    await assertFails(bobCtx.firestore().collection(`${rootPath}/bookmarks`).get());
    // Scoped ownerUid query succeeds for Alice
    await assertSucceeds(
      aliceCtx.firestore().collection(`${rootPath}/bookmarks`).where('ownerUid', '==', 'alice_uid').get()
    );

    // Owner can update listIds and note, but cannot alter immutable targetId
    await assertSucceeds(aliceCtx.firestore().doc(`${rootPath}/bookmarks/bm_1234567890abcdef`).update({
      listIds: ['bmlist_test123'],
      note: '週末に確認する',
      updatedAt: now + 1000
    }));
    await assertFails(aliceCtx.firestore().doc(`${rootPath}/bookmarks/bm_1234567890abcdef`).update({
      targetId: 'tweet_tampered',
      updatedAt: now + 2000
    }));

    // Bob cannot delete Alice's bookmark
    await assertFails(bobCtx.firestore().doc(`${rootPath}/bookmarks/bm_1234567890abcdef`).delete());
  });

  // [24] @Mentions & Dedicated Inbox Notifications Zero-Trust Isolation
  it('Payload [24] - Should allow creating targeted mention notification for real user while blocking spoofing, cross-reads, and content tampering', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.doc(`${rootPath}/users/alice`).set({ id: 'alice', authUid: 'alice_uid', time: 0 });
      await db.doc(`${rootPath}/users/bob`).set({ id: 'bob', authUid: 'bob_uid', time: 0 });
      await db.doc(`${rootPath}/users/carol`).set({ id: 'carol', authUid: 'carol_uid', time: 0 });
    });

    const aliceCtx = testEnv.authenticatedContext('alice_uid');
    const bobCtx = testEnv.authenticatedContext('bob_uid');
    const carolCtx = testEnv.authenticatedContext('carol_uid');
    const now = Date.now();

    const validNotif = {
      id: 'notif_mention_bob_1',
      recipientId: 'bob',
      recipientUid: 'bob_uid',
      senderId: 'alice',
      senderUid: 'alice_uid',
      type: 'mention_tweet',
      sourceId: 'tweet_123',
      roomId: 'timeline',
      roomName: 'タイムライン',
      excerpt: '@bob お疲れ様です！',
      isAnonymous: false,
      isRead: false,
      createdAt: now
    };
    await assertSucceeds(aliceCtx.firestore().doc(`${rootPath}/inbox_notifications/notif_mention_bob_1`).set(validNotif));

    // Spoofing senderId fails
    await assertFails(carolCtx.firestore().doc(`${rootPath}/inbox_notifications/notif_spoof_1`).set({
      ...validNotif,
      id: 'notif_spoof_1',
      senderUid: 'carol_uid'
    }));

    // Wrong recipientUid pairing fails
    await assertFails(aliceCtx.firestore().doc(`${rootPath}/inbox_notifications/notif_mismatch`).set({
      ...validNotif,
      id: 'notif_mismatch',
      recipientUid: 'carol_uid'
    }));

    // Pre-marked as read fails
    await assertFails(aliceCtx.firestore().doc(`${rootPath}/inbox_notifications/notif_preread`).set({
      ...validNotif,
      id: 'notif_preread',
      isRead: true
    }));

    // Carol cannot read or list Bob's notifications
    await assertFails(carolCtx.firestore().doc(`${rootPath}/inbox_notifications/notif_mention_bob_1`).get());
    await assertFails(carolCtx.firestore().collection(`${rootPath}/inbox_notifications`).get());

    // Bob can list his own notifications and mark isRead = true, but cannot tamper with excerpt
    await assertSucceeds(
      bobCtx.firestore().collection(`${rootPath}/inbox_notifications`).where('recipientUid', '==', 'bob_uid').get()
    );
    await assertFails(bobCtx.firestore().doc(`${rootPath}/inbox_notifications/notif_mention_bob_1`).update({
      excerpt: 'tampered text',
      isRead: true
    }));
    await assertSucceeds(bobCtx.firestore().doc(`${rootPath}/inbox_notifications/notif_mention_bob_1`).update({
      isRead: true
    }));
  });

  // [25] Admin-only Official Account & Verification Enforcement
  it('Payload [25] - Should allow only admins to set isOfficial and isOfficialVerified and deny user self-verification', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.doc(`${rootPath}/users/admin_u`).set({ id: 'admin_u', authUid: 'admin_uid', isAdmin: true, role: 'admin', time: 0 });
      await db.doc(`${rootPath}/admins/admin_uid`).set({ role: 'admin', userId: 'admin_u', time: 0 });
      await db.doc(`${rootPath}/users/official_u`).set({ id: 'official_u', authUid: 'official_uid', isOfficial: true, isOfficialVerified: false, time: 0 });
    });

    const adminCtx = testEnv.authenticatedContext('admin_uid');
    const officialCtx = testEnv.authenticatedContext('official_uid');
    const newUserCtx = testEnv.authenticatedContext('new_user_uid');

    // New user cannot self-assign isOfficialVerified on create
    await assertFails(newUserCtx.firestore().doc(`${rootPath}/users/self_verified`).set({
      id: 'self_verified',
      authUid: 'new_user_uid',
      isOfficialVerified: true,
      time: Date.now()
    }));

    // Official user cannot self-verify on update
    await assertFails(officialCtx.firestore().doc(`${rootPath}/users/official_u`).update({
      isOfficialVerified: true
    }));

    // Admin can grant and revoke official verification
    await assertSucceeds(adminCtx.firestore().doc(`${rootPath}/users/official_u`).update({
      isOfficialVerified: true
    }));
    await assertSucceeds(adminCtx.firestore().doc(`${rootPath}/users/official_u`).update({
      isOfficialVerified: false
    }));
  });

  // [26] Private/Locked Account Timeline Visibility & Follow Enforcement
  it('Payload [26] - Should allow users to update own timelineVisibility and following while denying cross-user tampering and invalid visibility values', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.doc(`${rootPath}/users/alice`).set({ id: 'alice', authUid: 'alice_uid', time: 0 });
      await db.doc(`${rootPath}/users/bob`).set({ id: 'bob', authUid: 'bob_uid', time: 0 });
    });

    const aliceCtx = testEnv.authenticatedContext('alice_uid');
    const bobCtx = testEnv.authenticatedContext('bob_uid');

    // Owner can set valid timelineVisibility options and update following map
    await assertSucceeds(aliceCtx.firestore().doc(`${rootPath}/users/alice`).update({
      timelineVisibility: 'mutual',
      following: { bob: Date.now() }
    }));
    await assertSucceeds(aliceCtx.firestore().doc(`${rootPath}/users/alice`).update({
      timelineVisibility: 'followers'
    }));
    await assertSucceeds(aliceCtx.firestore().doc(`${rootPath}/users/alice`).update({
      timelineVisibility: 'following'
    }));

    // Invalid timelineVisibility fails
    await assertFails(aliceCtx.firestore().doc(`${rootPath}/users/alice`).update({
      timelineVisibility: 'invalid_scope'
    }));

    // Bob cannot tamper with Alice's timelineVisibility or following
    await assertFails(bobCtx.firestore().doc(`${rootPath}/users/alice`).update({
      timelineVisibility: 'public'
    }));
    await assertFails(bobCtx.firestore().doc(`${rootPath}/users/alice`).update({
      following: { bob: 1 }
    }));
  });

  // [27] Per-Tweet Visibility Control
  it('Payload [27] - Should allow author to set and update per-tweet visibility while blocking others and invalid values', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.doc(`${rootPath}/users/alice`).set({ id: 'alice', authUid: 'alice_uid', time: 0 });
      await db.doc(`${rootPath}/users/bob`).set({ id: 'bob', authUid: 'bob_uid', time: 0 });
    });

    const aliceCtx = testEnv.authenticatedContext('alice_uid');
    const bobCtx = testEnv.authenticatedContext('bob_uid');

    // Author can create tweet with per-post visibility
    await assertSucceeds(aliceCtx.firestore().doc(`${rootPath}/timeline/tweet_priv_1`).set({
      id: 'tweet_priv_1',
      u: 'alice',
      t: '相互フォロー向けの投稿',
      visibility: 'mutual',
      time: Date.now()
    }));

    // Author can update visibility afterwards
    await assertSucceeds(aliceCtx.firestore().doc(`${rootPath}/timeline/tweet_priv_1`).update({
      visibility: 'followers'
    }));
    await assertSucceeds(aliceCtx.firestore().doc(`${rootPath}/timeline/tweet_priv_1`).update({
      visibility: 'public'
    }));

    // Invalid visibility value is rejected
    await assertFails(aliceCtx.firestore().doc(`${rootPath}/timeline/tweet_priv_1`).update({
      visibility: 'secret_only'
    }));

    // Bob cannot alter Alice's tweet visibility
    await assertFails(bobCtx.firestore().doc(`${rootPath}/timeline/tweet_priv_1`).update({
      visibility: 'public'
    }));
  });

  // [28] Legacy Profile Unverified UID Binding & users_secrets Isolation
  it('Payload [28] - Should deny client-side unverified legacy UID binding and non-owner users_secrets reads', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.doc(`${rootPath}/users/legacy_target`).set({
        id: 'legacy_target',
        authProvider: 'legacy',
        time: 1000
      });
      await db.doc(`${rootPath}/users_secrets/legacy_target`).set({
        pass: 'a'.repeat(128),
        masterKey: ''
      });
    });

    const attackerCtx = testEnv.authenticatedContext('attacker_uid');
    // Non-owner cannot read legacy users_secrets doc
    await assertFails(attackerCtx.firestore().doc(`${rootPath}/users_secrets/legacy_target`).get());
    // Unverified client cannot hijack legacy profile by binding authUid
    await assertFails(attackerCtx.firestore().doc(`${rootPath}/users/legacy_target`).update({
      authUid: 'attacker_uid',
      authUids: ['attacker_uid'],
      isMigrated: true
    }));
  });

  // [29] Non-Public Timeline Confidentiality
  it('Payload [29] - Should deny reading non-public timeline posts to other users while allowing public and author reads', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.doc(`${rootPath}/users/alice`).set({ id: 'alice', authUid: 'alice_uid', time: 0 });
      await db.doc(`${rootPath}/users/bob`).set({ id: 'bob', authUid: 'bob_uid', time: 0 });
      await db.doc(`${rootPath}/admins/admin_uid`).set({ role: 'admin', userId: 'admin_u', time: 0 });
      await db.doc(`${rootPath}/timeline/tweet_public`).set({
        id: 'tweet_public',
        u: 'alice',
        t: 'Public post',
        visibility: 'public',
        time: 1000
      });
      await db.doc(`${rootPath}/timeline/tweet_mutual`).set({
        id: 'tweet_mutual',
        u: 'alice',
        t: 'Mutual-only post',
        visibility: 'mutual',
        time: 1001
      });
    });

    const aliceCtx = testEnv.authenticatedContext('alice_uid');
    const bobCtx = testEnv.authenticatedContext('bob_uid');
    const adminCtx = testEnv.authenticatedContext('admin_uid');

    // Bob can read public post and query visibility == 'public'
    await assertSucceeds(bobCtx.firestore().doc(`${rootPath}/timeline/tweet_public`).get());
    const publicPosts = await assertSucceeds(bobCtx.firestore().collection(`${rootPath}/timeline`)
      .where('visibility', '==', 'public').get());
    expect(publicPosts.docs.map((doc) => doc.id)).toEqual(['tweet_public']);

    // Bob cannot read Alice's mutual-only post or blanket-list all timeline docs
    await assertFails(bobCtx.firestore().doc(`${rootPath}/timeline/tweet_mutual`).get());
    await assertFails(bobCtx.firestore().collection(`${rootPath}/timeline`).get());

    // Author Alice and Admin can read the non-public post
    await assertSucceeds(aliceCtx.firestore().doc(`${rootPath}/timeline/tweet_mutual`).get());
    const ownPosts = await assertSucceeds(aliceCtx.firestore().collection(`${rootPath}/timeline`)
      .where('u', '==', 'alice').get());
    expect(ownPosts.docs.map((doc) => doc.id).sort()).toEqual(['tweet_mutual', 'tweet_public']);
    await assertSucceeds(adminCtx.firestore().doc(`${rootPath}/timeline/tweet_mutual`).get());
  });

  // [30] Private Room Read Protection & Strict DM participantUids Enforcement
  it('Payload [30] - Should deny outsiders from reading private rooms (passHash) and deny DM creation without participantUids', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.doc(`${rootPath}/users/alice`).set({ id: 'alice', authUid: 'alice_uid', time: 0 });
      await db.doc(`${rootPath}/users/bob`).set({ id: 'bob', authUid: 'bob_uid', time: 0 });
      await db.doc(`${rootPath}/users/eve`).set({ id: 'eve', authUid: 'eve_uid', time: 0 });
      await db.doc(`${rootPath}/rooms/public_room_1`).set({
        id: 'public_room_1',
        name: 'Public Lounge',
        isPrivate: false,
        creator: 'alice',
        time: 1000
      });
      await db.doc(`${rootPath}/rooms/pri_secret`).set({
        id: 'pri_secret',
        name: 'Secret Group',
        isPrivate: true,
        passHash: 'secret_hash_value',
        creator: 'alice',
        members: ['alice', 'bob'],
        memberUids: ['alice_uid', 'bob_uid'],
        time: 1000
      });
    });

    const aliceCtx = testEnv.authenticatedContext('alice_uid');
    const bobCtx = testEnv.authenticatedContext('bob_uid');
    const eveCtx = testEnv.authenticatedContext('eve_uid');

    // Eve cannot read private room or blanket-list rooms
    await assertFails(eveCtx.firestore().doc(`${rootPath}/rooms/pri_secret`).get());
    await assertFails(eveCtx.firestore().collection(`${rootPath}/rooms`).get());
    // Eve can list public rooms
    const publicRooms = await assertSucceeds(eveCtx.firestore().collection(`${rootPath}/rooms`)
      .where('isPrivate', '==', false).get());
    expect(publicRooms.docs.map((doc) => doc.id)).toEqual(['public_room_1']);
    // Exercise membership independently of room creation.
    await assertSucceeds(bobCtx.firestore().doc(`${rootPath}/rooms/pri_secret`).get());
    const joinedRooms = await assertSucceeds(bobCtx.firestore().collection(`${rootPath}/rooms`)
      .where('memberUids', 'array-contains', 'bob_uid').get());
    expect(joinedRooms.docs.map((doc) => doc.id)).toEqual(['pri_secret']);
    const createdRooms = await assertSucceeds(aliceCtx.firestore().collection(`${rootPath}/rooms`)
      .where('creator', '==', 'alice').get());
    expect(createdRooms.docs.map((doc) => doc.id).sort()).toEqual(['pri_secret', 'public_room_1']);

    // Alice cannot create a DM message omitting participantUids
    await assertFails(aliceCtx.firestore().doc(`${rootPath}/messages/msg_dm_no_uids`).set({
      id: 'msg_dm_no_uids',
      u: 'alice',
      t: 'Missing UIDs',
      time: Date.now(),
      roomId: 'dm_alice_bob',
      participants: ['alice', 'bob']
    }));
    // Valid DM message with participantUids succeeds
    await assertSucceeds(aliceCtx.firestore().doc(`${rootPath}/messages/msg_dm_valid`).set({
      id: 'msg_dm_valid',
      u: 'alice',
      t: 'Valid DM',
      time: Date.now(),
      roomId: 'dm_alice_bob',
      participants: ['alice', 'bob'],
      participantUids: ['alice_uid', 'bob_uid']
    }));
  });

  // [31] Display Role Self-Modification Blocking (H)
  it('Payload [31] - Should block users from setting or modifying roles, roleName, or roleColor while allowing admins', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.doc(`${rootPath}/admins/admin_uid`).set({ role: 'admin', userId: 'admin_u', time: 0 });
      await db.doc(`${rootPath}/users/alice`).set({ id: 'alice', authUid: 'alice_uid', time: 0 });
    });

    const aliceCtx = testEnv.authenticatedContext('alice_uid');
    const bobCtx = testEnv.authenticatedContext('bob_uid');
    const adminCtx = testEnv.authenticatedContext('admin_uid');

    // New user cannot self-assign display roles on create
    await assertFails(bobCtx.firestore().doc(`${rootPath}/users/bob`).set({
      id: 'bob',
      authUid: 'bob_uid',
      roles: [{ name: '運営スタッフ', color: '#ef4444' }],
      time: Date.now()
    }));

    // Existing owner cannot self-update roles, roleName, or roleColor
    await assertFails(aliceCtx.firestore().doc(`${rootPath}/users/alice`).update({
      roleName: '公式運営',
      roleColor: '#ef4444'
    }));
    await assertFails(aliceCtx.firestore().doc(`${rootPath}/users/alice`).update({
      roles: [{ name: 'モデレーター', color: '#8b5cf6' }]
    }));

    // Admin can set display roles
    await assertSucceeds(adminCtx.firestore().doc(`${rootPath}/users/alice`).update({
      roles: [{ name: 'コミュニティサポーター', color: '#10b981' }],
      roleName: 'コミュニティサポーター',
      roleColor: '#10b981'
    }));
  });

  // [32] Strict /admins/{uid} Lifecycle & Self-Delete Blocking (A)
  it('Payload [32] - Should restrict /admins/{uid} reads/writes and block self-deletion', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.doc(`${rootPath}/admins/admin_1`).set({ role: 'admin', userId: 'admin1', active: true, time: 0 });
      await db.doc(`${rootPath}/admins/admin_2`).set({ role: 'admin', userId: 'admin2', active: true, time: 0 });
    });

    const userCtx = testEnv.authenticatedContext('regular_uid');
    const admin1Ctx = testEnv.authenticatedContext('admin_1');

    // Regular user cannot read other admins, list admins, or write to /admins
    await assertFails(userCtx.firestore().doc(`${rootPath}/admins/admin_1`).get());
    await assertFails(userCtx.firestore().collection(`${rootPath}/admins`).get());
    await assertFails(userCtx.firestore().doc(`${rootPath}/admins/regular_uid`).set({ role: 'admin', time: Date.now() }));

    // Regular user CAN check own non-existent /admins/{self} doc (get returns null cleanly without throwing)
    await assertSucceeds(userCtx.firestore().doc(`${rootPath}/admins/regular_uid`).get());

    // Admin cannot delete themselves, but can list and delete another admin
    await assertSucceeds(admin1Ctx.firestore().collection(`${rootPath}/admins`).get());
    await assertFails(admin1Ctx.firestore().doc(`${rootPath}/admins/admin_1`).delete());
    await assertSucceeds(admin1Ctx.firestore().doc(`${rootPath}/admins/admin_2`).delete());
  });

  // [33] Parent Tweet Visibility Inheritance on Replies (F)
  it('Payload [33] - Should restrict non-public timeline replies to reply author, parent tweet author, and admins', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.doc(`${rootPath}/users/alice`).set({ id: 'alice', authUid: 'alice_uid', time: 0 });
      await db.doc(`${rootPath}/users/bob`).set({ id: 'bob', authUid: 'bob_uid', time: 0 });
      await db.doc(`${rootPath}/users/eve`).set({ id: 'eve', authUid: 'eve_uid', time: 0 });
      await db.doc(`${rootPath}/timeline/tweet_pub`).set({
        id: 'tweet_pub',
        u: 'alice',
        t: 'Public post',
        visibility: 'public',
        time: 1000
      });
      await db.doc(`${rootPath}/timeline/tweet_mut`).set({
        id: 'tweet_mut',
        u: 'alice',
        t: 'Mutual-only post',
        visibility: 'mutual',
        time: 1001
      });
    });

    const aliceCtx = testEnv.authenticatedContext('alice_uid');
    const bobCtx = testEnv.authenticatedContext('bob_uid');
    const eveCtx = testEnv.authenticatedContext('eve_uid');

    // Bob cannot create reply on Alice's mutual tweet if claiming tweetVisibility: 'public'
    await assertFails(bobCtx.firestore().doc(`${rootPath}/replies/rep_spoof`).set({
      id: 'rep_spoof',
      tweetId: 'tweet_mut',
      u: 'bob',
      t: 'Spoofed visibility',
      time: Date.now(),
      tweetVisibility: 'public',
      tweetAuthor: 'alice'
    }));

    // Alice replies to her own mutual tweet with matching visibility/author
    await assertSucceeds(aliceCtx.firestore().doc(`${rootPath}/replies/rep_mut_1`).set({
      id: 'rep_mut_1',
      tweetId: 'tweet_mut',
      u: 'alice',
      t: 'Private reply note',
      time: Date.now(),
      tweetVisibility: 'mutual',
      tweetAuthor: 'alice'
    }));

    // Bob replies to Alice's public tweet
    await assertSucceeds(bobCtx.firestore().doc(`${rootPath}/replies/rep_pub_1`).set({
      id: 'rep_pub_1',
      tweetId: 'tweet_pub',
      u: 'bob',
      t: 'Public reply',
      time: Date.now(),
      tweetVisibility: 'public',
      tweetAuthor: 'alice'
    }));

    // Eve cannot read non-public reply directly or blanket-list replies
    await assertFails(eveCtx.firestore().doc(`${rootPath}/replies/rep_mut_1`).get());
    await assertFails(eveCtx.firestore().collection(`${rootPath}/replies`).get());

    // Eve can read public reply and query tweetVisibility == 'public'
    await assertSucceeds(eveCtx.firestore().doc(`${rootPath}/replies/rep_pub_1`).get());
    const pubReplies = await assertSucceeds(
      eveCtx.firestore().collection(`${rootPath}/replies`).where('tweetVisibility', '==', 'public').get()
    );
    expect(pubReplies.docs.map((d) => d.id)).toEqual(['rep_pub_1']);

    // Alice can sync tweetVisibility after making tweet_mut public
    await assertSucceeds(aliceCtx.firestore().doc(`${rootPath}/timeline/tweet_mut`).update({ visibility: 'public' }));
    await assertSucceeds(aliceCtx.firestore().doc(`${rootPath}/replies/rep_mut_1`).update({ tweetVisibility: 'public' }));
  });

  // [34] Public Profile vs Private User Data Separation (D)
  it('Payload [34] - Should isolate email, pushSubscription, passkeys, lastReadTimes, and mutedRooms in users_private', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.doc(`${rootPath}/admins/admin_uid`).set({ role: 'admin', userId: 'admin_u', time: 0 });
      await db.doc(`${rootPath}/users/alice`).set({
        id: 'alice',
        authUid: 'alice_uid',
        email: 'alice@example.com',
        pushSubscription: { endpoint: 'https://fcm.googleapis.com/fcm/send/legacy' },
        passkeys: [{ id: 'pk_1', publicKey: 'pub_1' }],
        lastReadTimes: { public: 1000 },
        mutedRooms: { dm_alice_bob: true },
        time: 0
      });
      await db.doc(`${rootPath}/users/bob`).set({ id: 'bob', authUid: 'bob_uid', time: 0 });
      await db.doc(`${rootPath}/users_private/alice`).set({
        id: 'alice',
        email: 'alice@example.com',
        pushSubscription: { endpoint: 'https://fcm.googleapis.com/fcm/send/a1' },
        lastReadTimes: { dm_alice_bob: 2000 },
        mutedRooms: { dm_alice_bob: true },
        updatedAt: 1000
      });
    });

    const aliceCtx = testEnv.authenticatedContext('alice_uid', { email: 'alice@example.com', email_verified: true });
    const bobCtx = testEnv.authenticatedContext('bob_uid', { email: 'bob@example.com', email_verified: true });
    const adminCtx = testEnv.authenticatedContext('admin_uid');

    // Non-owner Bob cannot get Alice's users_private doc or list users_private
    await assertFails(bobCtx.firestore().doc(`${rootPath}/users_private/alice`).get());
    await assertFails(bobCtx.firestore().collection(`${rootPath}/users_private`).get());

    // Owner Alice and Admin can get Alice's users_private doc, though owner still cannot list
    await assertSucceeds(aliceCtx.firestore().doc(`${rootPath}/users_private/alice`).get());
    await assertFails(aliceCtx.firestore().collection(`${rootPath}/users_private`).get());
    await assertSucceeds(adminCtx.firestore().doc(`${rootPath}/users_private/alice`).get());

    // Owner Alice cannot self-update email inside users_private
    await assertFails(aliceCtx.firestore().doc(`${rootPath}/users_private/alice`).update({
      email: 'spoofed@example.com'
    }));

    // Owner Alice CAN update pushSubscription / mutedRooms / lastReadTimes in users_private
    await assertSucceeds(aliceCtx.firestore().doc(`${rootPath}/users_private/alice`).update({
      lastReadTimes: { dm_alice_bob: 3000 },
      mutedRooms: { dm_alice_bob: false },
      updatedAt: Date.now()
    }));

    // Bob cannot create a new public users/{id} doc containing restricted private fields
    await assertFails(bobCtx.firestore().doc(`${rootPath}/users/charlie`).set({
      id: 'charlie',
      authUid: 'bob_uid',
      email: 'bob@example.com',
      time: Date.now()
    }));

    // Bob cannot add restricted private fields (email, pushSubscription, passkeys, lastReadTimes, mutedRooms) to users/{id}
    await assertFails(bobCtx.firestore().doc(`${rootPath}/users/bob`).update({ email: 'bob@example.com' }));
    await assertFails(bobCtx.firestore().doc(`${rootPath}/users/bob`).update({ mutedRooms: { public: true } }));

    // Bob CAN update public top-level E2EE public keys on users/{id}
    await assertSucceeds(bobCtx.firestore().doc(`${rootPath}/users/bob`).update({
      e2eePubKey: 'jwk_pub_bob',
      e2eePubHistory: ['jwk_pub_bob'],
      e2eeUpdatedAt: Date.now()
    }));
  });

  // [34] Q&A Submission Read Isolation & Admin Reply Notifications
  it('Payload [34] - Should allow owner to read own Q&A replies, block cross-user/anon bug reads, and restrict qa_reply notifications to admins', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.doc(`${rootPath}/admins/admin_uid`).set({ role: 'admin', userId: 'admin_u', time: 0 });
      await db.doc(`${rootPath}/users/admin_u`).set({ id: 'admin_u', authUid: 'admin_uid', isAdmin: true, role: 'admin', time: 0 });
      await db.doc(`${rootPath}/users/alice`).set({ id: 'alice', authUid: 'alice_uid', time: 0 });
      await db.doc(`${rootPath}/users/bob`).set({ id: 'bob', authUid: 'bob_uid', time: 0 });
      await db.doc(`${rootPath}/bugs/qa_anon_1`).set({
        u: 'anon',
        t: '[質問フォーム]\nメール: secret@example.com\nカテゴリ: その他\n\n匿名質問',
        status: 'Open',
        time: 1000,
      });
    });

    const adminCtx = testEnv.authenticatedContext('admin_uid');
    const aliceCtx = testEnv.authenticatedContext('alice_uid');
    const bobCtx = testEnv.authenticatedContext('bob_uid');

    // Alice submits her Q&A question
    await assertSucceeds(aliceCtx.firestore().doc(`${rootPath}/bugs/qa_alice_1`).set({
      u: 'alice',
      t: '[質問フォーム]\nメール: alice@example.com\nカテゴリ: 安全機能・セキュリティ\n\nE2EEについて質問です',
      status: 'Open',
      time: 2000,
    }));

    // Alice cannot pre-forge an adminReply on create
    await assertFails(aliceCtx.firestore().doc(`${rootPath}/bugs/qa_alice_forged`).set({
      u: 'alice',
      t: 'forged',
      status: 'Resolved',
      adminReply: 'fake reply',
      time: 2001,
    }));

    // Alice can read & list her own Q&A doc, but CANNOT read Bob/anon docs or blanket-list all bugs
    await assertSucceeds(aliceCtx.firestore().doc(`${rootPath}/bugs/qa_alice_1`).get());
    await assertSucceeds(aliceCtx.firestore().collection(`${rootPath}/bugs`).where('u', '==', 'alice').get());
    await assertFails(bobCtx.firestore().doc(`${rootPath}/bugs/qa_alice_1`).get());
    await assertFails(bobCtx.firestore().doc(`${rootPath}/bugs/qa_anon_1`).get());
    await assertFails(bobCtx.firestore().collection(`${rootPath}/bugs`).where('u', '==', 'anon').get());
    await assertFails(bobCtx.firestore().collection(`${rootPath}/bugs`).get());

    // Bob cannot update Alice's question with a fake reply
    await assertFails(bobCtx.firestore().doc(`${rootPath}/bugs/qa_alice_1`).update({
      adminReply: 'fake',
      status: 'Resolved',
    }));

    // Admin CAN reply to Alice's question and send qa_reply notification
    await assertSucceeds(adminCtx.firestore().doc(`${rootPath}/bugs/qa_alice_1`).update({
      adminReply: '設定画面からパスフレーズを保存できます。',
      repliedAt: 3000,
      repliedBy: 'admin_u',
      status: 'Resolved',
    }));
    await assertSucceeds(adminCtx.firestore().doc(`${rootPath}/inbox_notifications/notif_qa_1`).set({
      id: 'notif_qa_1',
      recipientId: 'alice',
      recipientUid: 'alice_uid',
      senderId: 'admin_u',
      senderUid: 'admin_uid',
      type: 'qa_reply',
      sourceId: 'qa_alice_1',
      roomName: '安全機能・FAQ',
      excerpt: '設定画面からパスフレーズを保存できます。',
      isAnonymous: false,
      isRead: false,
      createdAt: 3000,
    }));

    // Non-admin Bob cannot spoof a qa_reply notification
    await assertFails(bobCtx.firestore().doc(`${rootPath}/inbox_notifications/notif_qa_spoof`).set({
      id: 'notif_qa_spoof',
      recipientId: 'alice',
      recipientUid: 'alice_uid',
      senderId: 'bob',
      senderUid: 'bob_uid',
      type: 'qa_reply',
      sourceId: 'qa_alice_1',
      excerpt: 'fake admin reply',
      isRead: false,
      createdAt: 3001,
    }));
  });
  // Refs #20: shop salesCount must be backed by a same-batch purchase
  // (newly unlocked + exactly `price` coins deducted by lastBuyerId).
  it('Payload [35] - Should deny unbacked salesCount increments and allow a backed theme purchase once', async () => {
    const themeConfig = {
      primary: '#8b5cf6', bgLight: '#f8fafc', textLight: '#1e293b',
      headerLight: '#ffffff', bgDark: '#0f172a', textDark: '#f8fafc', headerDark: '#1e293b',
    };
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.doc(`${rootPath}/users/buyer_1`).set({
        id: 'buyer_1', authUid: 'buyer_uid', coins: 200, time: 1, unlockedThemes: {},
      });
      await db.doc(`${rootPath}/users/attacker_1`).set({
        id: 'attacker_1', authUid: 'attacker_uid', coins: 200, time: 1, unlockedThemes: {},
      });
      await db.doc(`${rootPath}/shop_themes/theme_paid`).set({
        id: 'theme_paid', name: 'Paid Theme', price: 50, creator: 'creator_1',
        themeConfig, time: 1,
      });
    });

    const buyerDb = testEnv.authenticatedContext('buyer_uid').firestore();
    const buyerRef = buyerDb.doc(`${rootPath}/users/buyer_1`);
    const themeRef = buyerDb.doc(`${rootPath}/shop_themes/theme_paid`);

    // Legacy unbacked increment (no purchase at all) is denied.
    await assertFails(themeRef.update({ salesCount: 1 }));
    await assertFails(themeRef.update({ salesCount: 1, lastBuyerId: 'buyer_1' }));

    // Naming another buyer while paying/unlocking on your own document
    // does not satisfy the correspondence check.
    const attackerDb = testEnv.authenticatedContext('attacker_uid').firestore();
    const spoofBatch = attackerDb.batch();
    spoofBatch.update(attackerDb.doc(`${rootPath}/users/attacker_1`), {
      unlockedThemes: { theme_paid: true }, coins: 150,
    });
    spoofBatch.update(attackerDb.doc(`${rootPath}/shop_themes/theme_paid`), {
      salesCount: 1, lastBuyerId: 'buyer_1',
    });
    await assertFails(spoofBatch.commit());

    // Unlocking with the wrong coin deduction is denied as a whole batch.
    const wrongPriceBatch = buyerDb.batch();
    wrongPriceBatch.update(buyerRef, {
      unlockedThemes: { theme_paid: true }, coins: 190,
    });
    wrongPriceBatch.update(themeRef, { salesCount: 1, lastBuyerId: 'buyer_1' });
    await assertFails(wrongPriceBatch.commit());

    // The backed purchase succeeds (salesCount field absent -> 1).
    const purchaseBatch = buyerDb.batch();
    purchaseBatch.update(buyerRef, {
      unlockedThemes: { theme_paid: true }, coins: 150,
    });
    purchaseBatch.update(themeRef, { salesCount: 1, lastBuyerId: 'buyer_1' });
    await assertSucceeds(purchaseBatch.commit());

    // Replaying the same purchase is denied: the item is no longer
    // newly unlocked, even though the coin deduction matches again.
    const replayBatch = buyerDb.batch();
    replayBatch.update(buyerRef, {
      unlockedThemes: { theme_paid: true }, coins: 100,
    });
    replayBatch.update(themeRef, { salesCount: 2, lastBuyerId: 'buyer_1' });
    await assertFails(replayBatch.commit());
  });

  it('Payload [36] - Should allow backed free-sticker and paid-frame purchases', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.doc(`${rootPath}/users/buyer_1`).set({
        id: 'buyer_1', authUid: 'buyer_uid', coins: 200, time: 1,
        unlockedStickers: {}, unlockedFrames: {},
      });
      await db.doc(`${rootPath}/shop_stickers/pack_free`).set({
        id: 'pack_free', name: 'Free Pack', price: 0, creator: 'creator_1',
        items: ['x'], time: 1, salesCount: 3,
      });
      await db.doc(`${rootPath}/shop_frames/frame_paid`).set({
        id: 'frame_paid', name: 'Paid Frame', price: 30, creator: 'creator_1',
        frameConfig: {
          accent: '#7c3aed', bgLight: '#ffffff', bgDark: '#000000',
          borderLight: '#cccccc', borderDark: '#333333',
        },
        time: 1, salesCount: 2,
      });
    });

    const buyerDb = testEnv.authenticatedContext('buyer_uid').firestore();
    const buyerRef = buyerDb.doc(`${rootPath}/users/buyer_1`);

    // price = 0: zero coin deduction plus a newly unlocked item succeeds.
    const freeBatch = buyerDb.batch();
    freeBatch.update(buyerRef, {
      unlockedStickers: { pack_free: true }, coins: 200,
    });
    freeBatch.update(buyerDb.doc(`${rootPath}/shop_stickers/pack_free`), {
      salesCount: 4, lastBuyerId: 'buyer_1',
    });
    await assertSucceeds(freeBatch.commit());

    // Paid frame purchase, including the applied-frame field the client
    // writes in the same users update.
    const frameBatch = buyerDb.batch();
    frameBatch.update(buyerRef, {
      unlockedFrames: { frame_paid: true }, coins: 170,
      appliedTweetFrameId: 'frame_paid',
    });
    frameBatch.update(buyerDb.doc(`${rootPath}/shop_frames/frame_paid`), {
      salesCount: 3, lastBuyerId: 'buyer_1',
    });
    await assertSucceeds(frameBatch.commit());
  });

});
