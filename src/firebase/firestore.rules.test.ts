
import { assertFails, assertSucceeds, initializeTestEnvironment, RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { increment, serverTimestamp } from 'firebase/firestore';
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

  it('Payload [1] - Should deny creating a user profile for a different authUid', async () => {
    const context = testEnv.authenticatedContext('attacker_uid');
    const db = context.firestore();
    const badPayload = { 
      id: 'victim_user', 
      authUid: 'victim_uid',
      time: Date.now() 
    };
    await assertFails(db.doc(`${rootPath}/users/victim_user`).set(badPayload));
  });

  it('Payload [2] - Should deny self-assigning isAdmin: true', async () => {
    const context = testEnv.authenticatedContext('new_user_uid');
    const db = context.firestore();
    const shadowPayload = { 
      id: 'new_user', 
      authUid: 'new_user_uid', 
      time: Date.now(),
      isAdmin: true
    };
    await assertFails(db.doc(`${rootPath}/users/new_user`).set(shadowPayload));
  });

  it('Payload [3] - Should deny sending messages as another user', async () => {
    const context = testEnv.authenticatedContext('attacker_uid');
    const db = context.firestore();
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

  it('Payload [5] - Should deny updating immutable field "u" in timeline', async () => {
    const context = testEnv.authenticatedContext('owner_uid');
    const db = context.firestore();
    
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const adminDb = context.firestore();
      await adminDb.doc(`${rootPath}/users/owner_user`).set({ id: 'owner_user', authUid: 'owner_uid', time: 0 });
      await adminDb.doc(`${rootPath}/timeline/tweet_1`).set({ id: 'tweet_1', u: 'owner_user', t: 'Original', time: 0 });
    });

    const docRef = db.doc(`${rootPath}/timeline/tweet_1`);
    await assertFails(docRef.update({ u: 'hacker_user' }));
  });

  it('Payload [8] - Should deny non-admins from modifying bans', async () => {
    const context = testEnv.authenticatedContext('banned_uid');
    const db = context.firestore();
    
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const adminDb = context.firestore();
      await adminDb.doc(`${rootPath}/bans/banned_uid`).set({ banned: true, adminId: 'admin_1', time: 0 });
    });

    await assertFails(db.doc(`${rootPath}/bans/banned_uid`).update({ banned: false }));
  });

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

    await assertFails(db.doc(`${rootPath}/stamp_applications/${appIdDoc}`).update({ status: 'approved' }));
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

    await assertSucceeds(adminDb.doc(`${rootPath}/stamp_applications/legacy_theme_1`).update({ status: 'rejected' }));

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

  it('Payload [14] - Should deny direct client coins and bonus updates (server-authoritative economy)', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc(`${rootPath}/users/coin_user`).set({
        id: 'coin_user',
        authUid: 'coin_uid',
        coins: 50,
        time: 1700000000000
      });
    });

    const userCtx = testEnv.authenticatedContext('coin_uid');
    await assertFails(userCtx.firestore().doc(`${rootPath}/users/coin_user`).update({ coins: 99999 }));
    await assertFails(userCtx.firestore().doc(`${rootPath}/users/coin_user`).update({
      coins: 150,
      lastShareBonusTime: '2026-12-08',
      lastShareBonusAt: serverTimestamp(),
    }));
    await assertFails(userCtx.firestore().doc(`${rootPath}/users/coin_user`).update({
      unlockedFrames: { frame_gold: true },
    }));
    await assertSucceeds(userCtx.firestore().doc(`${rootPath}/users/coin_user`).update({
      appliedTweetFrameId: 'frame_neon',
    }));
  });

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
    await assertFails(attackerCtx.firestore().doc(`${rootPath}/users_secrets/migrated_u`).get());
    await assertFails(attackerCtx.firestore().doc(`${rootPath}/users_secrets/legacy_u`).update({
      pass: 'e'.repeat(128),
      masterKey: 'hacked'
    }));
  });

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
    await assertFails(joinerCtx.firestore().doc(`${rootPath}/rooms/pri_1`).update({
      members: ['joiner_u'],
      memberUids: ['joiner_uid']
    }));
    await assertFails(joinerCtx.firestore().doc(`${rootPath}/rooms/pri_1`).update({
      members: ['creator_u', 'joiner_u'],
      memberUids: ['creator_uid', 'joiner_uid']
    }));
    await assertSucceeds(creatorCtx.firestore().doc(`${rootPath}/rooms/pri_1`).update({
      members: ['creator_u', 'joiner_u'],
      memberUids: ['creator_uid', 'joiner_uid']
    }));
    await assertSucceeds(joinerCtx.firestore().doc(`${rootPath}/rooms/pri_1`).update({
      members: ['creator_u'],
      memberUids: ['creator_uid']
    }));
    await assertFails(joinerCtx.firestore().doc(`${rootPath}/replies/r1`).set({
      id: 'r1',
      tweetId: 't1',
      u: 'joiner_u',
      t: '',
      time: Date.now()
    }));
  });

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

    await assertSucceeds(aliceCtx.firestore().doc(`${rootPath}/friend_qr_tokens/${tokenId}`).set({
      token: tokenId,
      ownerId: 'alice',
      ownerUid: 'alice_uid',
      status: 'active',
      createdAt: now,
      expiresAt: now + 900000
    }));

    await assertFails(eveCtx.firestore().collection(`${rootPath}/friend_qr_tokens`).get());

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
    await assertFails(eveCtx.firestore().doc(`${rootPath}/messages/msg_forged_1`).set({
      id: 'msg_forged_1',
      u: 'eve',
      t: 'Injected',
      time: Date.now(),
      roomId: 'dm_alice_bob',
      participants: ['alice', 'bob']
    }));
    await assertFails(eveCtx.firestore().doc(`${rootPath}/messages/msg_secret_1`).get());
  });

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

    await assertSucceeds(bobCtx.firestore().doc(`${rootPath}/polls/${pollId}`).update({
      votes: { bob_uid: 1 }
    }));

    await assertFails(eveCtx.firestore().doc(`${rootPath}/polls/${pollId}`).get());
    await assertFails(eveCtx.firestore().doc(`${rootPath}/polls/${pollId}`).update({
      votes: { bob_uid: 1, eve_uid: 0 }
    }));

    await assertFails(bobCtx.firestore().doc(`${rootPath}/polls/${pollId}`).update({
      votes: { bob_uid: 1, alice_uid: 0 }
    }));
    await assertFails(bobCtx.firestore().doc(`${rootPath}/polls/${pollId}`).update({
      votes: { bob_uid: 5 }
    }));
  });

  it('Payload [20] - Should deny public room gifts, unbacked gifts, or inflating balance without valid gift tx', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.doc(`${rootPath}/users/alice`).set({ id: 'alice', authUid: 'alice_uid', coins: 300, time: 0 });
      await db.doc(`${rootPath}/users/bob`).set({ id: 'bob', authUid: 'bob_uid', coins: 50, time: 0 });
    });

    const aliceCtx = testEnv.authenticatedContext('alice_uid');
    const bobCtx = testEnv.authenticatedContext('bob_uid');
    const giftId = 'gift_1700000000000_XyZ9876';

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

    await assertFails(bobCtx.firestore().doc(`${rootPath}/users/bob`).update({
      coins: 5000,
      lastGiftTxId: 'gift_fake_999'
    }));
  });

  it('Payload [21] - Should allow admin to set isOfficial, reset avatar with reason, and ban users while denying non-admins', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.doc(`${rootPath}/admins/admin_uid`).set({ role: 'admin', userId: 'admin_user', time: 0 });
      await db.doc(`${rootPath}/users/alice`).set({ id: 'alice', authUid: 'alice_uid', avatarUrl: 'https://example.com/a.png', time: 0 });
    });

    const adminCtx = testEnv.authenticatedContext('admin_uid');
    const aliceCtx = testEnv.authenticatedContext('alice_uid');

    await assertFails(aliceCtx.firestore().doc(`${rootPath}/users/alice`).update({ isOfficial: true }));
    await assertFails(aliceCtx.firestore().doc(`${rootPath}/users/alice`).update({ avatarResetReason: 'fake' }));

    await assertSucceeds(adminCtx.firestore().doc(`${rootPath}/users/alice`).update({ isOfficial: true }));
    await assertSucceeds(adminCtx.firestore().doc(`${rootPath}/users/alice`).update({
      avatarUrl: '',
      avatarResetReason: 'ガイドライン違反のため初期画像に戻しました',
      avatarResetAt: Date.now(),
      avatarResetBy: 'admin_user'
    }));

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

    const mutsuCtx = testEnv.authenticatedContext('mutsu_uid', {
      email: 'aimutsu0120@gmail.com',
      email_verified: true
    });
    await assertFails(mutsuCtx.firestore().doc(`${rootPath}/users/Everychat`).update({ isOfficial: false }));
    await assertFails(mutsuCtx.firestore().doc(`${rootPath}/stamp_applications/legacy_app_null`).update({ status: 'rejected' }));

    await assertSucceeds(adminCtx.firestore().doc(`${rootPath}/admins/mutsu_uid`).set({
      role: 'admin',
      userId: 'Mutsu_0120',
      active: true,
      grantedByUid: 'admin_uid',
      time: Date.now()
    }));
    await assertSucceeds(mutsuCtx.firestore().doc(`${rootPath}/users/Everychat`).update({ isOfficial: false }));
    await assertSucceeds(mutsuCtx.firestore().doc(`${rootPath}/stamp_applications/legacy_app_null`).update({ status: 'rejected' }));

    await assertFails(aliceCtx.firestore().doc(`${rootPath}/users/Mutsu_0120`).update({
      authUid: 'alice_uid',
      authUids: ['mutsu_uid', 'alice_uid']
    }));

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

    await assertSucceeds(googleCtx.firestore().doc(`${rootPath}/users_secrets/google_u`).set({
      secretQuestion: '子どもの頃に一番大好きだった思い出の場所と食べ物の組み合わせは何ですか？',
      secretAnswer: 'f'.repeat(128)
    }, { merge: true }));

    await assertFails(otherCtx.firestore().doc(`${rootPath}/users_secrets/google_u`).set({
      secretQuestion: '乗っ取り質問',
      secretAnswer: '0'.repeat(128)
    }, { merge: true }));
  });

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

    await assertFails(bobCtx.firestore().doc(`${rootPath}/bookmark_lists/bmlist_spoof`).set({
      ...listPayload,
      id: 'bmlist_spoof',
      ownerUid: 'alice_uid'
    }));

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

    await assertFails(bobCtx.firestore().doc(`${rootPath}/bookmarks/bm_1234567890abcdef`).get());
    await assertFails(bobCtx.firestore().doc(`${rootPath}/bookmark_lists/bmlist_test123`).get());

    await assertFails(bobCtx.firestore().collection(`${rootPath}/bookmarks`).get());
    await assertSucceeds(
      aliceCtx.firestore().collection(`${rootPath}/bookmarks`).where('ownerUid', '==', 'alice_uid').get()
    );

    await assertSucceeds(aliceCtx.firestore().doc(`${rootPath}/bookmarks/bm_1234567890abcdef`).update({
      listIds: ['bmlist_test123'],
      note: '週末に確認する',
      updatedAt: now + 1000
    }));
    await assertFails(aliceCtx.firestore().doc(`${rootPath}/bookmarks/bm_1234567890abcdef`).update({
      targetId: 'tweet_tampered',
      updatedAt: now + 2000
    }));

    await assertFails(bobCtx.firestore().doc(`${rootPath}/bookmarks/bm_1234567890abcdef`).delete());
  });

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

    await assertFails(carolCtx.firestore().doc(`${rootPath}/inbox_notifications/notif_spoof_1`).set({
      ...validNotif,
      id: 'notif_spoof_1',
      senderUid: 'carol_uid'
    }));

    await assertFails(aliceCtx.firestore().doc(`${rootPath}/inbox_notifications/notif_mismatch`).set({
      ...validNotif,
      id: 'notif_mismatch',
      recipientUid: 'carol_uid'
    }));

    await assertFails(aliceCtx.firestore().doc(`${rootPath}/inbox_notifications/notif_preread`).set({
      ...validNotif,
      id: 'notif_preread',
      isRead: true
    }));

    await assertFails(carolCtx.firestore().doc(`${rootPath}/inbox_notifications/notif_mention_bob_1`).get());
    await assertFails(carolCtx.firestore().collection(`${rootPath}/inbox_notifications`).get());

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

    await assertFails(newUserCtx.firestore().doc(`${rootPath}/users/self_verified`).set({
      id: 'self_verified',
      authUid: 'new_user_uid',
      isOfficialVerified: true,
      time: Date.now()
    }));

    await assertFails(officialCtx.firestore().doc(`${rootPath}/users/official_u`).update({
      isOfficialVerified: true
    }));

    await assertSucceeds(adminCtx.firestore().doc(`${rootPath}/users/official_u`).update({
      isOfficialVerified: true
    }));
    await assertSucceeds(adminCtx.firestore().doc(`${rootPath}/users/official_u`).update({
      isOfficialVerified: false
    }));
  });

  it('Payload [26] - Should allow users to update own timelineVisibility and following while denying cross-user tampering and invalid visibility values', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.doc(`${rootPath}/users/alice`).set({ id: 'alice', authUid: 'alice_uid', time: 0 });
      await db.doc(`${rootPath}/users/bob`).set({ id: 'bob', authUid: 'bob_uid', time: 0 });
    });

    const aliceCtx = testEnv.authenticatedContext('alice_uid');
    const bobCtx = testEnv.authenticatedContext('bob_uid');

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

    await assertFails(aliceCtx.firestore().doc(`${rootPath}/users/alice`).update({
      timelineVisibility: 'invalid_scope'
    }));

    await assertFails(bobCtx.firestore().doc(`${rootPath}/users/alice`).update({
      timelineVisibility: 'public'
    }));
    await assertFails(bobCtx.firestore().doc(`${rootPath}/users/alice`).update({
      following: { bob: 1 }
    }));
  });

  it('Payload [27] - Should allow author to set and update per-tweet visibility while blocking others and invalid values', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.doc(`${rootPath}/users/alice`).set({ id: 'alice', authUid: 'alice_uid', time: 0 });
      await db.doc(`${rootPath}/users/bob`).set({ id: 'bob', authUid: 'bob_uid', time: 0 });
    });

    const aliceCtx = testEnv.authenticatedContext('alice_uid');
    const bobCtx = testEnv.authenticatedContext('bob_uid');

    await assertSucceeds(aliceCtx.firestore().doc(`${rootPath}/timeline/tweet_priv_1`).set({
      id: 'tweet_priv_1',
      u: 'alice',
      t: '相互フォロー向けの投稿',
      visibility: 'mutual',
      time: Date.now()
    }));

    await assertSucceeds(aliceCtx.firestore().doc(`${rootPath}/timeline/tweet_priv_1`).update({
      visibility: 'followers'
    }));
    await assertSucceeds(aliceCtx.firestore().doc(`${rootPath}/timeline/tweet_priv_1`).update({
      visibility: 'public'
    }));

    await assertFails(aliceCtx.firestore().doc(`${rootPath}/timeline/tweet_priv_1`).update({
      visibility: 'secret_only'
    }));

    await assertFails(bobCtx.firestore().doc(`${rootPath}/timeline/tweet_priv_1`).update({
      visibility: 'public'
    }));
  });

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
    await assertFails(attackerCtx.firestore().doc(`${rootPath}/users_secrets/legacy_target`).get());
    await assertFails(attackerCtx.firestore().doc(`${rootPath}/users/legacy_target`).update({
      authUid: 'attacker_uid',
      authUids: ['attacker_uid'],
      isMigrated: true
    }));
  });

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

    await assertSucceeds(bobCtx.firestore().doc(`${rootPath}/timeline/tweet_public`).get());
    const publicPosts = await assertSucceeds(bobCtx.firestore().collection(`${rootPath}/timeline`)
      .where('visibility', '==', 'public').get());
    expect(publicPosts.docs.map((doc) => doc.id)).toEqual(['tweet_public']);

    await assertFails(bobCtx.firestore().doc(`${rootPath}/timeline/tweet_mutual`).get());
    await assertFails(bobCtx.firestore().collection(`${rootPath}/timeline`).get());

    await assertSucceeds(aliceCtx.firestore().doc(`${rootPath}/timeline/tweet_mutual`).get());
    const ownPosts = await assertSucceeds(aliceCtx.firestore().collection(`${rootPath}/timeline`)
      .where('u', '==', 'alice').get());
    expect(ownPosts.docs.map((doc) => doc.id).sort()).toEqual(['tweet_mutual', 'tweet_public']);
    await assertSucceeds(adminCtx.firestore().doc(`${rootPath}/timeline/tweet_mutual`).get());
  });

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

    await assertFails(eveCtx.firestore().doc(`${rootPath}/rooms/pri_secret`).get());
    await assertFails(eveCtx.firestore().collection(`${rootPath}/rooms`).get());
    const publicRooms = await assertSucceeds(eveCtx.firestore().collection(`${rootPath}/rooms`)
      .where('isPrivate', '==', false).get());
    expect(publicRooms.docs.map((doc) => doc.id)).toEqual(['public_room_1']);
    await assertSucceeds(bobCtx.firestore().doc(`${rootPath}/rooms/pri_secret`).get());
    const joinedRooms = await assertSucceeds(bobCtx.firestore().collection(`${rootPath}/rooms`)
      .where('memberUids', 'array-contains', 'bob_uid').get());
    expect(joinedRooms.docs.map((doc) => doc.id)).toEqual(['pri_secret']);
    const createdRooms = await assertSucceeds(aliceCtx.firestore().collection(`${rootPath}/rooms`)
      .where('creator', '==', 'alice').get());
    expect(createdRooms.docs.map((doc) => doc.id).sort()).toEqual(['pri_secret', 'public_room_1']);

    await assertFails(aliceCtx.firestore().doc(`${rootPath}/messages/msg_dm_no_uids`).set({
      id: 'msg_dm_no_uids',
      u: 'alice',
      t: 'Missing UIDs',
      time: Date.now(),
      roomId: 'dm_alice_bob',
      participants: ['alice', 'bob']
    }));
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

  it('Payload [31] - Should block users from setting or modifying roles, roleName, or roleColor while allowing admins', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.doc(`${rootPath}/admins/admin_uid`).set({ role: 'admin', userId: 'admin_u', time: 0 });
      await db.doc(`${rootPath}/users/alice`).set({ id: 'alice', authUid: 'alice_uid', time: 0 });
    });

    const aliceCtx = testEnv.authenticatedContext('alice_uid');
    const bobCtx = testEnv.authenticatedContext('bob_uid');
    const adminCtx = testEnv.authenticatedContext('admin_uid');

    await assertFails(bobCtx.firestore().doc(`${rootPath}/users/bob`).set({
      id: 'bob',
      authUid: 'bob_uid',
      roles: [{ name: '運営スタッフ', color: '#ef4444' }],
      time: Date.now()
    }));

    await assertFails(aliceCtx.firestore().doc(`${rootPath}/users/alice`).update({
      roleName: '公式運営',
      roleColor: '#ef4444'
    }));
    await assertFails(aliceCtx.firestore().doc(`${rootPath}/users/alice`).update({
      roles: [{ name: 'モデレーター', color: '#8b5cf6' }]
    }));

    await assertSucceeds(adminCtx.firestore().doc(`${rootPath}/users/alice`).update({
      roles: [{ name: 'コミュニティサポーター', color: '#10b981' }],
      roleName: 'コミュニティサポーター',
      roleColor: '#10b981'
    }));
  });

  it('Payload [32] - Should restrict /admins/{uid} reads/writes and block self-deletion', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.doc(`${rootPath}/admins/admin_1`).set({ role: 'admin', userId: 'admin1', active: true, time: 0 });
      await db.doc(`${rootPath}/admins/admin_2`).set({ role: 'admin', userId: 'admin2', active: true, time: 0 });
    });

    const userCtx = testEnv.authenticatedContext('regular_uid');
    const admin1Ctx = testEnv.authenticatedContext('admin_1');

    await assertFails(userCtx.firestore().doc(`${rootPath}/admins/admin_1`).get());
    await assertFails(userCtx.firestore().collection(`${rootPath}/admins`).get());
    await assertFails(userCtx.firestore().doc(`${rootPath}/admins/regular_uid`).set({ role: 'admin', time: Date.now() }));

    await assertSucceeds(userCtx.firestore().doc(`${rootPath}/admins/regular_uid`).get());

    await assertSucceeds(admin1Ctx.firestore().collection(`${rootPath}/admins`).get());
    await assertFails(admin1Ctx.firestore().doc(`${rootPath}/admins/admin_1`).delete());
    await assertSucceeds(admin1Ctx.firestore().doc(`${rootPath}/admins/admin_2`).delete());
  });

  it('Payload [32b] - Should prevent revoking, deleting, or banning named absolute admins', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.doc(`${rootPath}/admins/other_admin_uid`).set({ role: 'admin', userId: 'other_admin', active: true, time: 0 });
      await db.doc(`${rootPath}/admins/mutsu_uid`).set({ role: 'admin', userId: 'Mutsu_0120', active: true, time: 0 });
      await db.doc(`${rootPath}/users/Mutsu_0120`).set({ id: 'Mutsu_0120', authUid: 'mutsu_uid', isAdmin: true, role: 'admin', time: 0 });
      await db.doc(`${rootPath}/users/wasechat_develop`).set({ id: 'wasechat_develop', authUid: 'dev_uid', isAdmin: true, role: 'admin', time: 0 });
    });

    const otherAdminDb = testEnv.authenticatedContext('other_admin_uid').firestore();

    await assertFails(otherAdminDb.doc(`${rootPath}/users/Mutsu_0120`).update({ isAdmin: false, role: 'user' }));
    await assertFails(otherAdminDb.doc(`${rootPath}/users/Mutsu_0120`).delete());
    await assertFails(otherAdminDb.doc(`${rootPath}/admins/mutsu_uid`).delete());
    await assertFails(otherAdminDb.doc(`${rootPath}/admins/mutsu_uid`).update({ active: false }));
    await assertFails(otherAdminDb.doc(`${rootPath}/admins/mutsu_uid`).update({ userId: 'someone_else' }));
    await assertFails(otherAdminDb.doc(`${rootPath}/bans/Mutsu_0120`).set({ banned: true, time: Date.now(), adminId: 'other_admin' }));
    await assertFails(otherAdminDb.doc(`${rootPath}/bans/wasechat_develop`).set({ banned: true, time: Date.now(), adminId: 'other_admin' }));
    await assertFails(otherAdminDb.doc(`${rootPath}/bans_uid/mutsu_uid`).set({ banned: true, time: Date.now(), adminId: 'other_admin' }));
    await assertFails(otherAdminDb.doc(`${rootPath}/bans_uid/dev_uid`).set({ banned: true, time: Date.now(), adminId: 'other_admin' }));

    await assertSucceeds(otherAdminDb.doc(`${rootPath}/admins/mutsu_uid`).update({ active: true, role: 'admin', userId: 'Mutsu_0120', time: Date.now() }));
  });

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

    await assertFails(bobCtx.firestore().doc(`${rootPath}/replies/rep_spoof`).set({
      id: 'rep_spoof',
      tweetId: 'tweet_mut',
      u: 'bob',
      t: 'Spoofed visibility',
      time: Date.now(),
      tweetVisibility: 'public',
      tweetAuthor: 'alice'
    }));

    await assertSucceeds(aliceCtx.firestore().doc(`${rootPath}/replies/rep_mut_1`).set({
      id: 'rep_mut_1',
      tweetId: 'tweet_mut',
      u: 'alice',
      t: 'Private reply note',
      time: Date.now(),
      tweetVisibility: 'mutual',
      tweetAuthor: 'alice'
    }));

    await assertSucceeds(bobCtx.firestore().doc(`${rootPath}/replies/rep_pub_1`).set({
      id: 'rep_pub_1',
      tweetId: 'tweet_pub',
      u: 'bob',
      t: 'Public reply',
      time: Date.now(),
      tweetVisibility: 'public',
      tweetAuthor: 'alice'
    }));

    await assertFails(eveCtx.firestore().doc(`${rootPath}/replies/rep_mut_1`).get());
    await assertFails(eveCtx.firestore().collection(`${rootPath}/replies`).get());

    await assertSucceeds(eveCtx.firestore().doc(`${rootPath}/replies/rep_pub_1`).get());
    const pubReplies = await assertSucceeds(
      eveCtx.firestore().collection(`${rootPath}/replies`).where('tweetVisibility', '==', 'public').get()
    );
    expect(pubReplies.docs.map((d) => d.id)).toEqual(['rep_pub_1']);

    await assertSucceeds(aliceCtx.firestore().doc(`${rootPath}/timeline/tweet_mut`).update({ visibility: 'public' }));
    await assertSucceeds(aliceCtx.firestore().doc(`${rootPath}/replies/rep_mut_1`).update({ tweetVisibility: 'public' }));
  });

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

    await assertFails(bobCtx.firestore().doc(`${rootPath}/users_private/alice`).get());
    await assertFails(bobCtx.firestore().collection(`${rootPath}/users_private`).get());

    await assertSucceeds(aliceCtx.firestore().doc(`${rootPath}/users_private/alice`).get());
    await assertFails(aliceCtx.firestore().collection(`${rootPath}/users_private`).get());
    await assertSucceeds(adminCtx.firestore().doc(`${rootPath}/users_private/alice`).get());

    await assertFails(aliceCtx.firestore().doc(`${rootPath}/users_private/alice`).update({
      email: 'spoofed@example.com'
    }));

    await assertSucceeds(aliceCtx.firestore().doc(`${rootPath}/users_private/alice`).update({
      lastReadTimes: { dm_alice_bob: 3000 },
      mutedRooms: { dm_alice_bob: false },
      updatedAt: Date.now()
    }));

    await assertFails(bobCtx.firestore().doc(`${rootPath}/users/charlie`).set({
      id: 'charlie',
      authUid: 'bob_uid',
      email: 'bob@example.com',
      time: Date.now()
    }));

    await assertFails(bobCtx.firestore().doc(`${rootPath}/users/bob`).update({ email: 'bob@example.com' }));
    await assertFails(bobCtx.firestore().doc(`${rootPath}/users/bob`).update({ mutedRooms: { public: true } }));

    await assertSucceeds(bobCtx.firestore().doc(`${rootPath}/users/bob`).update({
      e2eePubKey: 'jwk_pub_bob',
      e2eePubHistory: ['jwk_pub_bob'],
      e2eeUpdatedAt: Date.now()
    }));
  });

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

    await assertSucceeds(aliceCtx.firestore().doc(`${rootPath}/bugs/qa_alice_1`).set({
      u: 'alice',
      t: '[質問フォーム]\nメール: alice@example.com\nカテゴリ: 安全機能・セキュリティ\n\nE2EEについて質問です',
      status: 'Open',
      time: 2000,
    }));

    await assertFails(aliceCtx.firestore().doc(`${rootPath}/bugs/qa_alice_forged`).set({
      u: 'alice',
      t: 'forged',
      status: 'Resolved',
      adminReply: 'fake reply',
      time: 2001,
    }));

    await assertSucceeds(aliceCtx.firestore().doc(`${rootPath}/bugs/qa_alice_1`).get());
    await assertSucceeds(aliceCtx.firestore().collection(`${rootPath}/bugs`).where('u', '==', 'alice').get());
    await assertFails(bobCtx.firestore().doc(`${rootPath}/bugs/qa_alice_1`).get());
    await assertFails(bobCtx.firestore().doc(`${rootPath}/bugs/qa_anon_1`).get());
    await assertFails(bobCtx.firestore().collection(`${rootPath}/bugs`).where('u', '==', 'anon').get());
    await assertFails(bobCtx.firestore().collection(`${rootPath}/bugs`).get());

    await assertFails(bobCtx.firestore().doc(`${rootPath}/bugs/qa_alice_1`).update({
      adminReply: 'fake',
      status: 'Resolved',
    }));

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

  it('Payload [35] - Should allow static-evaluable message list queries for authorized users and block outsider/blanket queries', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.doc(`${rootPath}/users/alice`).set({ id: 'alice', authUid: 'alice_uid', time: 0 });
      await db.doc(`${rootPath}/users/bob`).set({ id: 'bob', authUid: 'bob_uid', time: 0 });
      await db.doc(`${rootPath}/users/eve`).set({ id: 'eve', authUid: 'eve_uid', time: 0 });
      await db.doc(`${rootPath}/rooms/room_general_1`).set({
        id: 'room_general_1',
        name: 'General Talk',
        isPrivate: false,
        creator: 'alice',
        time: 1000,
      });
      await db.doc(`${rootPath}/rooms/pri_team_1`).set({
        id: 'pri_team_1',
        name: 'Secret Team',
        isPrivate: true,
        creator: 'alice',
        members: ['alice', 'bob'],
        memberUids: ['alice_uid', 'bob_uid'],
        time: 1000,
      });
      await db.doc(`${rootPath}/messages/msg_pub_1`).set({
        id: 'msg_pub_1',
        roomId: 'public',
        u: 'alice',
        t: 'Hello public',
        time: 1001,
      });
      await db.doc(`${rootPath}/messages/msg_thr_1`).set({
        id: 'msg_thr_1',
        roomId: 'public_24h',
        u: 'alice',
        t: 'Hello thread',
        time: 1002,
      });
      await db.doc(`${rootPath}/messages/msg_custom_1`).set({
        id: 'msg_custom_1',
        roomId: 'room_general_1',
        u: 'alice',
        t: 'Hello custom room',
        time: 1003,
      });
      await db.doc(`${rootPath}/messages/msg_pri_1`).set({
        id: 'msg_pri_1',
        roomId: 'pri_team_1',
        u: 'alice',
        t: 'Secret room msg',
        participantUids: ['alice_uid', 'bob_uid'],
        time: 1004,
      });
      await db.doc(`${rootPath}/messages/msg_dm_1`).set({
        id: 'msg_dm_1',
        roomId: 'dm_alice_bob',
        u: 'alice',
        t: 'Private DM',
        participants: ['alice', 'bob'],
        participantUids: ['alice_uid', 'bob_uid'],
        time: 1005,
      });
    });

    const bobCtx = testEnv.authenticatedContext('bob_uid');
    const eveCtx = testEnv.authenticatedContext('eve_uid');

    const pubSnap = await assertSucceeds(
      eveCtx.firestore().collection(`${rootPath}/messages`).where('roomId', '==', 'public').get()
    );
    expect(pubSnap.docs.map((d) => d.id)).toEqual(['msg_pub_1']);

    const thrSnap = await assertSucceeds(
      eveCtx.firestore().collection(`${rootPath}/messages`).where('roomId', '==', 'public_24h').get()
    );
    expect(thrSnap.docs.map((d) => d.id)).toEqual(['msg_thr_1']);

    const customSnap = await assertSucceeds(
      eveCtx.firestore().collection(`${rootPath}/messages`).where('roomId', '==', 'room_general_1').get()
    );
    expect(customSnap.docs.map((d) => d.id)).toEqual(['msg_custom_1']);

    const priSnap = await assertSucceeds(
      bobCtx.firestore().collection(`${rootPath}/messages`).where('roomId', '==', 'pri_team_1').get()
    );
    expect(priSnap.docs.map((d) => d.id)).toEqual(['msg_pri_1']);

    const dmSnap = await assertSucceeds(
      bobCtx.firestore().collection(`${rootPath}/messages`).where('participantUids', 'array-contains', 'bob_uid').get()
    );
    expect(dmSnap.docs.map((d) => d.id).sort()).toEqual(['msg_dm_1', 'msg_pri_1']);

    await assertFails(
      eveCtx.firestore().collection(`${rootPath}/messages`).where('roomId', '==', 'pri_team_1').get()
    );
    await assertFails(
      eveCtx.firestore().collection(`${rootPath}/messages`).where('roomId', '==', 'dm_alice_bob').get()
    );
    await assertFails(
      eveCtx.firestore().collection(`${rootPath}/messages`).where('participantUids', 'array-contains', 'alice_uid').get()
    );
    await assertFails(eveCtx.firestore().collection(`${rootPath}/messages`).get());
  });

  it('Payload [36] - Should block revoked admins (active: false) and restrict bans read access to owner/admin', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.doc(`${rootPath}/admins/active_admin_uid`).set({ role: 'admin', active: true, userId: 'active_admin', time: 0 });
      await db.doc(`${rootPath}/admins/revoked_admin_uid`).set({ role: 'admin', active: false, userId: 'revoked_admin', time: 0 });
      await db.doc(`${rootPath}/users/alice`).set({ id: 'alice', authUid: 'alice_uid', time: 0 });
      await db.doc(`${rootPath}/users/bob`).set({ id: 'bob', authUid: 'bob_uid', time: 0 });
      await db.doc(`${rootPath}/bans/alice`).set({ banned: true, adminId: 'active_admin', reason: 'spam', time: 1000 });
    });

    const activeAdminDb = testEnv.authenticatedContext('active_admin_uid').firestore();
    const revokedAdminDb = testEnv.authenticatedContext('revoked_admin_uid').firestore();
    const aliceDb = testEnv.authenticatedContext('alice_uid').firestore();
    const bobDb = testEnv.authenticatedContext('bob_uid').firestore();

    await assertFails(revokedAdminDb.doc(`${rootPath}/news/n1`).set({ id: 'n1', title: 'hi', time: 1 }));
    await assertFails(revokedAdminDb.collection(`${rootPath}/bans`).get());

    await assertSucceeds(aliceDb.doc(`${rootPath}/bans/alice`).get());
    await assertFails(bobDb.doc(`${rootPath}/bans/alice`).get());
    await assertFails(bobDb.collection(`${rootPath}/bans`).get());

    await assertSucceeds(activeAdminDb.collection(`${rootPath}/bans`).get());
    await assertSucceeds(activeAdminDb.doc(`${rootPath}/bans/alice`).get());
  });

  it('Payload [37] - Should block direct client shop purchases, cheers, spotlight boosts, frame creation, and cheerTotal updates', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.doc(`${rootPath}/users/buyer`).set({ id: 'buyer', authUid: 'buyer_uid', coins: 200, time: 0 });
      await db.doc(`${rootPath}/users/other`).set({ id: 'other', authUid: 'other_uid', coins: 200, time: 0 });
      await db.doc(`${rootPath}/shop_themes/theme_paid`).set({
        id: 'theme_paid',
        name: 'Paid Theme',
        price: 80,
        creator: 'other',
        themeConfig: {
          primary: '#7c3aed',
          bgLight: '#ffffff',
          textLight: '#000000',
          headerLight: '#ffffff',
          bgDark: '#000000',
          textDark: '#ffffff',
          headerDark: '#111111',
        },
        salesCount: 0,
        time: 1000,
      });
      await db.doc(`${rootPath}/timeline/tweet_cheer_target`).set({
        id: 'tweet_cheer_target',
        u: 'other',
        t: 'Hello world',
        visibility: 'public',
        cheerTotal: 0,
        time: 1000,
      });
      await db.doc(`${rootPath}/blogs/blog_cheer_target`).set({
        title: 'Title',
        content: 'Body',
        u: 'other',
        cheerTotal: 0,
        time: 1000,
      });
    });

    const buyerDb = testEnv.authenticatedContext('buyer_uid').firestore();

    await assertFails(buyerDb.doc(`${rootPath}/shop_themes/theme_paid`).update({ salesCount: increment(1) }));

    const spoofBatch = buyerDb.batch();
    spoofBatch.update(buyerDb.doc(`${rootPath}/shop_themes/theme_paid`), {
      salesCount: increment(1),
      lastBuyerId: 'other',
    });
    await assertFails(spoofBatch.commit());

    const directBatch = buyerDb.batch();
    directBatch.update(buyerDb.doc(`${rootPath}/users/buyer`), {
      coins: 120,
      unlockedThemes: { theme_paid: true },
    });
    directBatch.update(buyerDb.doc(`${rootPath}/shop_themes/theme_paid`), {
      salesCount: increment(1),
      lastBuyerId: 'buyer',
    });
    await assertFails(directBatch.commit());
    await assertFails(buyerDb.doc(`${rootPath}/users/buyer`).update({
      unlockedThemes: { theme_paid: true },
    }));

    await assertFails(buyerDb.doc(`${rootPath}/public_cheers/cheer_12345678`).set({
      id: 'cheer_12345678',
      fromUser: 'buyer',
      fromUid: 'buyer_uid',
      toUser: 'other',
      targetType: 'tweet',
      targetId: 'tweet_cheer_target',
      amount: 10,
      message: 'Nice!',
      status: 'pending',
      createdAt: 2000,
    }));

    await assertFails(buyerDb.doc(`${rootPath}/spotlight_boosts/spot_12345678`).set({
      id: 'spot_12345678',
      targetType: 'tweet',
      targetId: 'tweet_cheer_target',
      authorId: 'other',
      sponsorId: 'buyer',
      sponsorUid: 'buyer_uid',
      amount: 50,
      createdAt: 2000,
      expiresAt: 88400000,
    }));

    await assertFails(buyerDb.doc(`${rootPath}/shop_frames/frame_custom_1`).set({
      id: 'frame_custom_1',
      name: 'Custom Frame',
      price: 50,
      creator: 'buyer',
      frameConfig: {
        accent: '#7c3aed',
        bgLight: 'linear-gradient(135deg, #ffffff, #ede9fe)',
        bgDark: 'linear-gradient(135deg, #0f172a, #1e1b4b)',
        borderLight: '#c4b5fd',
        borderDark: '#6d28d9',
      },
      time: 2000,
    }));

    await assertFails(buyerDb.doc(`${rootPath}/timeline/tweet_cheer_target`).update({
      cheerTotal: 100,
      lastCheerTxId: 'cheer_fake_1',
    }));
    await assertFails(buyerDb.doc(`${rootPath}/blogs/blog_cheer_target`).update({
      cheerTotal: 100,
      lastCheerTxId: 'cheer_fake_2',
    }));
  });

  it('Payload [38] - Should require backing source events for like/reply/cheer notifications and validate my_stickers schema', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.doc(`${rootPath}/users/alice`).set({ id: 'alice', authUid: 'alice_uid', time: 0 });
      await db.doc(`${rootPath}/users/bob`).set({ id: 'bob', authUid: 'bob_uid', time: 0 });
      await db.doc(`${rootPath}/timeline/tweet_real`).set({
        id: 'tweet_real',
        u: 'bob',
        t: 'Hello',
        likes: { alice: 12345 },
        time: 1000,
      });
    });

    const aliceDb = testEnv.authenticatedContext('alice_uid').firestore();

    await assertFails(aliceDb.doc(`${rootPath}/inbox_notifications/notif_fake_like`).set({
      id: 'notif_fake_like',
      recipientId: 'bob',
      recipientUid: 'bob_uid',
      senderId: 'alice',
      senderUid: 'alice_uid',
      type: 'like_tweet',
      sourceId: 'tweet_nonexistent',
      excerpt: 'liked',
      isRead: false,
      createdAt: 2000,
    }));

    await assertSucceeds(aliceDb.doc(`${rootPath}/inbox_notifications/notif_real_like`).set({
      id: 'notif_real_like',
      recipientId: 'bob',
      recipientUid: 'bob_uid',
      senderId: 'alice',
      senderUid: 'alice_uid',
      type: 'like_tweet',
      sourceId: 'tweet_real',
      excerpt: 'liked',
      isRead: false,
      createdAt: 2001,
    }));

    await assertFails(aliceDb.doc(`${rootPath}/my_stickers_alice_uid/sticker_1`).set({
      id: 'wrong_id',
      imageUrl: 'data:image/png;base64,AA==',
      time: 1000,
    }));
    await assertSucceeds(aliceDb.doc(`${rootPath}/my_stickers_alice_uid/sticker_1`).set({
      id: 'sticker_1',
      imageUrl: 'data:image/png;base64,AA==',
      time: 1000,
      isCustomEmoji: false,
    }));
  });

  it('Payload [39] - Should enforce owner-only real-time session management and terminal revocation rules', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.doc(`${rootPath}/users/alice`).set({
        id: 'alice',
        authUid: 'alice_uid_1',
        authUids: ['alice_uid_1', 'alice_uid_2'],
        time: 0,
      });
      await db.doc(`${rootPath}/users/bob`).set({
        id: 'bob',
        authUid: 'bob_uid',
        time: 0,
      });
    });

    const aliceDevice1 = testEnv.authenticatedContext('alice_uid_1').firestore();
    const aliceDevice2 = testEnv.authenticatedContext('alice_uid_2').firestore();
    const bobDb = testEnv.authenticatedContext('bob_uid').firestore();

    const sess1Ref = `${rootPath}/users_private/alice/sessions/sess_device_one_01`;
    const sess2Ref = `${rootPath}/users_private/alice/sessions/sess_device_two_02`;

    const baseSess1 = {
      id: 'sess_device_one_01',
      userId: 'alice',
      authUid: 'alice_uid_1',
      deviceLabel: 'Chrome · macOS',
      deviceType: 'desktop',
      browser: 'Chrome',
      os: 'macOS',
      channel: 'beta',
      appVersion: 'v1.0.3.10',
      createdAt: 1000,
      lastActiveAt: 1000,
      revoked: false,
    };
    const baseSess2 = {
      id: 'sess_device_two_02',
      userId: 'alice',
      authUid: 'alice_uid_2',
      deviceLabel: 'Safari · iOS',
      deviceType: 'mobile',
      browser: 'Safari',
      os: 'iOS',
      channel: 'beta',
      appVersion: 'v1.0.3.10',
      createdAt: 1100,
      lastActiveAt: 1100,
      revoked: false,
    };

    // Bob cannot create, read, or list Alice's sessions
    await assertFails(bobDb.doc(`${rootPath}/users_private/alice/sessions/sess_bob_hack_01`).set({
      ...baseSess1,
      id: 'sess_bob_hack_01',
      authUid: 'bob_uid',
    }));
    await assertFails(aliceDevice1.doc(sess1Ref).set({ ...baseSess1, revoked: true }));
    await assertFails(aliceDevice1.doc(sess1Ref).set({ ...baseSess1, authUid: 'alice_uid_2' }));
    await assertFails(aliceDevice1.doc(sess1Ref).set({ ...baseSess1, extraShadow: true }));

    // Alice can create both device sessions
    await assertSucceeds(aliceDevice1.doc(sess1Ref).set(baseSess1));
    await assertSucceeds(aliceDevice2.doc(sess2Ref).set(baseSess2));

    // Bob cannot read or list Alice's sessions
    await assertFails(bobDb.doc(sess1Ref).get());
    await assertFails(
      bobDb.collection(`${rootPath}/users_private/alice/sessions`).where('userId', '==', 'alice').get()
    );

    // Alice can list her own sessions with userId filter
    await assertSucceeds(
      aliceDevice1.collection(`${rootPath}/users_private/alice/sessions`).where('userId', '==', 'alice').get()
    );

    // Device 1 can update its own heartbeat, cannot spoof immutable fields
    await assertSucceeds(aliceDevice1.doc(sess1Ref).update({ lastActiveAt: 2000 }));
    await assertFails(aliceDevice1.doc(sess1Ref).update({ createdAt: 500, lastActiveAt: 2100 }));
    await assertFails(aliceDevice1.doc(sess1Ref).update({ authUid: 'alice_uid_2', lastActiveAt: 2100 }));

    // Device 1 can remotely revoke Device 2 (even with a different authUid in Alice's authUids)
    await assertSucceeds(
      aliceDevice1.doc(sess2Ref).update({
        revoked: true,
        revokedAt: 3000,
        revokedBy: 'sess_device_one_01',
      })
    );

    // Once revoked, Device 2 cannot un-revoke or overwrite heartbeat
    await assertFails(aliceDevice2.doc(sess2Ref).update({ revoked: false, lastActiveAt: 4000 }));
    await assertFails(aliceDevice2.doc(sess2Ref).update({ lastActiveAt: 4000 }));

    // Bob cannot delete Alice's session, Alice can delete it
    await assertFails(bobDb.doc(sess2Ref).delete());
    await assertSucceeds(aliceDevice2.doc(sess2Ref).delete());
  });

  it('Payload [40] - Should allow collaborative blog co-authors to edit content only while blocking membership escalation or deletion', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.doc(`${rootPath}/users/alice`).set({ id: 'alice', authUid: 'alice_uid', time: 0 });
      await db.doc(`${rootPath}/users/bob`).set({ id: 'bob', authUid: 'bob_uid', time: 0 });
      await db.doc(`${rootPath}/users/eve`).set({ id: 'eve', authUid: 'eve_uid', time: 0 });
    });

    const aliceDb = testEnv.authenticatedContext('alice_uid').firestore();
    const bobDb = testEnv.authenticatedContext('bob_uid').firestore();
    const eveDb = testEnv.authenticatedContext('eve_uid').firestore();

    const blogRef = `${rootPath}/blogs/blog_collab_1`;
    await assertSucceeds(
      aliceDb.doc(blogRef).set({
        title: 'Collab Intro',
        content: 'Initial draft',
        listName: 'Team',
        u: 'alice',
        time: 1000,
        isCollaborative: true,
        collaborators: ['bob'],
        collaboratorUids: ['bob_uid'],
      })
    );

    // Co-author Bob can update title, content, listName, editedAt, lastEditedBy
    await assertSucceeds(
      bobDb.doc(blogRef).update({
        title: 'Collab Intro (Updated)',
        content: 'Updated by Bob',
        editedAt: 2000,
        lastEditedBy: 'bob',
      })
    );

    // Co-author Bob cannot spoof lastEditedBy as Alice
    await assertFails(
      bobDb.doc(blogRef).update({
        content: 'Spoofed editor',
        editedAt: 2100,
        lastEditedBy: 'alice',
      })
    );

    // Co-author Bob cannot change collaborators or delete the blog
    await assertFails(
      bobDb.doc(blogRef).update({
        collaborators: ['bob', 'eve'],
        collaboratorUids: ['bob_uid', 'eve_uid'],
      })
    );
    await assertFails(bobDb.doc(blogRef).delete());

    // Outsider Eve cannot edit content
    await assertFails(
      eveDb.doc(blogRef).update({
        content: 'Unauthorized edit',
        editedAt: 2200,
        lastEditedBy: 'eve',
      })
    );

    // Owner Alice can remove Bob and disable collaboration
    await assertSucceeds(
      aliceDb.doc(blogRef).update({
        isCollaborative: false,
        collaborators: [],
        collaboratorUids: [],
        editedAt: 2300,
        lastEditedBy: 'alice',
      })
    );

    // Once removed, Bob can no longer edit
    await assertFails(
      bobDb.doc(blogRef).update({
        content: 'Stale edit',
        editedAt: 2400,
        lastEditedBy: 'bob',
      })
    );
  });

  it('Payload [41] - Should allow bounded coCreators on collaborative shop applications and items while keeping deletion creator-only', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.doc(`${rootPath}/users/alice`).set({ id: 'alice', authUid: 'alice_uid', time: 0 });
      await db.doc(`${rootPath}/users/bob`).set({ id: 'bob', authUid: 'bob_uid', time: 0 });
      await db.doc(`${rootPath}/users/Mutsu_0120`).set({ id: 'Mutsu_0120', authUid: 'admin_uid', time: 0 });
    });

    const aliceDb = testEnv.authenticatedContext('alice_uid').firestore();
    const bobDb = testEnv.authenticatedContext('bob_uid').firestore();
    const adminDb = testEnv.authenticatedContext('admin_uid').firestore();

    await assertSucceeds(
      aliceDb.doc(`${rootPath}/stamp_applications/app_collab_pack_1`).set({
        id: 'app_collab_pack_1',
        u: 'alice',
        applicantId: 'alice',
        authUid: 'alice_uid',
        title: 'Co-op Pack',
        price: 120,
        imageUrl: 'data:image/png;base64,AAA',
        items: ['data:image/png;base64,AAA'],
        isPack: true,
        coCreators: ['bob'],
        status: 'pending',
        time: 1000,
      })
    );

    await assertFails(
      aliceDb.doc(`${rootPath}/stamp_applications/app_collab_pack_bad`).set({
        id: 'app_collab_pack_bad',
        u: 'alice',
        applicantId: 'alice',
        authUid: 'alice_uid',
        title: 'Too Many CoCreators',
        price: 120,
        imageUrl: 'data:image/png;base64,AAA',
        items: ['data:image/png;base64,AAA'],
        isPack: true,
        coCreators: ['bob', 'c', 'd', 'e', 'f', 'g'],
        status: 'pending',
        time: 1000,
      })
    );

    await assertSucceeds(
      adminDb.doc(`${rootPath}/shop_stickers/pack_app_collab_pack_1`).set({
        id: 'pack_app_collab_pack_1',
        name: 'Co-op Pack',
        price: 120,
        icon: '🎨',
        creator: 'alice',
        coCreators: ['bob'],
        items: ['data:image/png;base64,AAA'],
        imageUrl: 'data:image/png;base64,AAA',
        time: 2000,
      })
    );

    await assertSucceeds(
      adminDb.doc(`${rootPath}/shop_frames/frame_collab_1`).set({
        id: 'frame_collab_1',
        name: 'Co-op Frame',
        price: 50,
        icon: '✨',
        creator: 'alice',
        coCreators: ['bob'],
        frameConfig: {
          accent: '#7c3aed',
          bgLight: 'linear-gradient(135deg, #ffffff, #ede9fe)',
          bgDark: 'linear-gradient(135deg, #0f172a, #1e1b4b)',
          borderLight: '#c4b5fd',
          borderDark: '#6d28d9',
        },
        time: 2000,
      })
    );

    // Co-creator Bob cannot unilaterally delete lead creator Alice's listing
    await assertFails(bobDb.doc(`${rootPath}/shop_stickers/pack_app_collab_pack_1`).delete());
    await assertFails(bobDb.doc(`${rootPath}/shop_frames/frame_collab_1`).delete());

    // Lead creator Alice can delete her listing
    await assertSucceeds(aliceDb.doc(`${rootPath}/shop_stickers/pack_app_collab_pack_1`).delete());
    await assertSucceeds(aliceDb.doc(`${rootPath}/shop_frames/frame_collab_1`).delete());
  });

  it('Payload [42] - Should allow view-once DM messages to be permanently consumed by recipient while blocking unauthorized edits or removals', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.doc(`${rootPath}/users/alice`).set({ id: 'alice', authUid: 'alice_uid', time: 0 });
      await db.doc(`${rootPath}/users/bob`).set({ id: 'bob', authUid: 'bob_uid', time: 0 });
      await db.doc(`${rootPath}/users/eve`).set({ id: 'eve', authUid: 'eve_uid', time: 0 });
    });

    const aliceDb = testEnv.authenticatedContext('alice_uid').firestore();
    const bobDb = testEnv.authenticatedContext('bob_uid').firestore();
    const eveDb = testEnv.authenticatedContext('eve_uid').firestore();

    const dmMsgRef = `${rootPath}/messages/msg_view_once_dm_1`;
    await assertSucceeds(
      aliceDb.doc(dmMsgRef).set({
        id: 'msg_view_once_dm_1',
        roomId: 'dm_alice_bob',
        u: 'alice',
        t: 'top secret once',
        time: 1000,
        viewOnce: true,
        viewOnceOpenedBy: {},
        participants: ['alice', 'bob'],
        participantUids: ['alice_uid', 'bob_uid'],
      })
    );

    // Sender cannot edit a view-once message
    await assertFails(
      aliceDb.doc(dmMsgRef).update({
        t: 'edited secret',
        editedAt: 1200,
      })
    );

    // Outsider Eve cannot consume or delete Bob's DM view-once message
    await assertFails(
      eveDb.doc(dmMsgRef).update({
        viewOnceOpenedBy: { eve: 1500 },
        viewOnceConsumed: true,
        t: '__view_once_consumed__',
        img: '',
      })
    );
    await assertFails(eveDb.doc(dmMsgRef).delete());

    // Recipient Bob can permanently delete the DM view-once message upon opening
    await assertSucceeds(bobDb.doc(dmMsgRef).delete());

    // View-once messages are restricted to DM rooms only (public & private rooms rejected)
    const pubMsgRef = `${rootPath}/messages/msg_view_once_pub_1`;
    await assertFails(
      aliceDb.doc(pubMsgRef).set({
        id: 'msg_view_once_pub_1',
        roomId: 'public',
        u: 'alice',
        t: 'secret for group',
        time: 3000,
        viewOnce: true,
        viewOnceOpenedBy: {},
      })
    );

    const priMsgRef = `${rootPath}/messages/msg_view_once_pri_1`;
    await assertFails(
      aliceDb.doc(priMsgRef).set({
        id: 'msg_view_once_pri_1',
        roomId: 'pri_group_1',
        u: 'alice',
        t: 'secret for private group',
        time: 3100,
        viewOnce: true,
        viewOnceOpenedBy: {},
        participantUids: ['alice_uid', 'bob_uid'],
      })
    );
  });

  test('[43] sealed_inbox blocks client create/update and restricts get/delete to recipientUid only', async () => {
    const sealedRef = `${rootPath}/sealed_inbox/seal_abc123456789`;
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await ctx.firestore().doc(sealedRef).set({
        id: 'seal_abc123456789',
        recipientUid: 'bob_uid',
        envelope: 'sealed:v1:eph:iv:ct',
        createdBucket: 1700000100000,
      });
    });

    const aliceDb = testEnv.authenticatedContext('alice_uid').firestore();
    const bobDb = testEnv.authenticatedContext('bob_uid').firestore();
    const eveDb = testEnv.authenticatedContext('eve_uid').firestore();

    // Direct client create/update must always fail (must go through relay service account)
    await assertFails(
      aliceDb.doc(`${rootPath}/sealed_inbox/seal_direct_1`).set({
        id: 'seal_direct_1',
        recipientUid: 'bob_uid',
        envelope: 'sealed:v1:eph:iv:ct',
        createdBucket: 1700000100000,
      })
    );
    await assertFails(
      bobDb.doc(sealedRef).update({
        envelope: 'sealed:v1:tampered:iv:ct',
      })
    );

    // Non-recipient cannot read or delete Bob's sealed envelope
    await assertFails(aliceDb.doc(sealedRef).get());
    await assertFails(eveDb.doc(sealedRef).delete());

    // Recipient Bob can read and delete after unsealing
    await assertSucceeds(bobDb.doc(sealedRef).get());
    await assertSucceeds(bobDb.doc(sealedRef).delete());
  });

  test('[44] custom_bots enforces owner-only access and size/schema validation', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.doc(`${rootPath}/users/alice`).set({ id: 'alice', authUid: 'alice_uid', time: 0 });
      await db.doc(`${rootPath}/users/bob`).set({ id: 'bob', authUid: 'bob_uid', time: 0 });
    });

    const aliceDb = testEnv.authenticatedContext('alice_uid').firestore();
    const bobDb = testEnv.authenticatedContext('bob_uid').firestore();
    const botRef = `${rootPath}/custom_bots/bot_alice_001`;

    const validBot = {
      id: 'bot_alice_001',
      ownerId: 'alice',
      ownerUid: 'alice_uid',
      kind: 'self',
      name: 'Alice Bot',
      icon: '🤖',
      description: 'My private self-bot',
      enabled: true,
      roomScope: 'all_private',
      roomIds: [],
      shareReply: false,
      prefix: '!',
      rules: [],
      code: 'ctx.reply("hello");',
      stateJson: '{}',
      createdAt: 1000,
      updatedAt: 1000,
    };

    // Owner Alice can create, read, update
    await assertSucceeds(aliceDb.doc(botRef).set(validBot));
    await assertSucceeds(aliceDb.doc(botRef).get());
    await assertSucceeds(
      aliceDb.doc(botRef).update({
        enabled: false,
        updatedAt: 2000,
      })
    );

    // Outsider Bob cannot read, update, or delete Alice's bot
    await assertFails(bobDb.doc(botRef).get());
    await assertFails(bobDb.doc(botRef).update({ enabled: true, updatedAt: 3000 }));
    await assertFails(bobDb.doc(botRef).delete());

    // Oversized self-bot code is rejected
    await assertFails(
      aliceDb.doc(`${rootPath}/custom_bots/bot_alice_big`).set({
        ...validBot,
        id: 'bot_alice_big',
        code: 'a'.repeat(8001),
      })
    );

    // Invalid bot ID prefix is rejected
    await assertFails(
      aliceDb.doc(`${rootPath}/custom_bots/invalid_prefix_1`).set({
        ...validBot,
        id: 'invalid_prefix_1',
      })
    );

    // Owner Alice can delete her bot
    await assertSucceeds(aliceDb.doc(botRef).delete());
  });

  it('Payload [43] - Should deny reactions on non-public tweets and expired QR token claims', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await db.doc(`${rootPath}/users/alice`).set({ id: 'alice', authUid: 'alice_uid', time: 0 });
      await db.doc(`${rootPath}/users/bob`).set({ id: 'bob', authUid: 'bob_uid', time: 0 });
      await db.doc(`${rootPath}/timeline/tw_private_1`).set({
        id: 'tw_private_1',
        u: 'alice',
        t: 'Followers only',
        visibility: 'followers',
        time: Date.now(),
        likes: {},
        stickerReactions: {},
      });
      await db.doc(`${rootPath}/friend_qr_tokens/fqr_expired_1`).set({
        token: 'fqr_expired_1',
        ownerId: 'alice',
        ownerUid: 'alice_uid',
        status: 'active',
        createdAt: 1000,
        expiresAt: 2000,
      });
    });

    const bobDb = testEnv.authenticatedContext('bob_uid').firestore();

    // Non-follower Bob cannot toggle likes or stickerReactions on Alice's followers-only tweet
    await assertFails(
      bobDb.doc(`${rootPath}/timeline/tw_private_1`).update({
        'likes.bob': true,
      })
    );
    await assertFails(
      bobDb.doc(`${rootPath}/timeline/tw_private_1`).update({
        'stickerReactions.bob': { emoji: '👍' },
      })
    );

    // Bob cannot claim an expired friend QR token
    await assertFails(
      bobDb.doc(`${rootPath}/friend_qr_tokens/fqr_expired_1`).update({
        status: 'used',
        usedBy: 'bob',
        usedByUid: 'bob_uid',
        usedAt: Date.now(),
      })
    );
  });
});

