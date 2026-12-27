import { useRef, useState } from 'react';
import { fb } from '../firebase/firebase';
import { getDocRef } from '../lib/firebase/refs';
import { safeStorage } from '../lib/storage/storage';
import { generateSecureId, sanitizeMessageText } from '../lib/security/quantumCrypto';
import {
  resolveStickerReactionDisplay,
  getMissionCooldownRemainingMs,
  normalizeShopCoCreators,
  SPOTLIGHT_TIERS,
  type ShopFrameItem,
  type MissionDefinition,
} from '../lib/social/creatorEconomy';
import type { PublicCheerTarget } from '../components/social/modals/EcosystemModals';
import { callEconomyApi } from '../lib/social/economyApi';
import { isBetaFeatureEnabled } from '../lib/constants/appVersion';

export interface UseCreatorEconomyParams {
  loginUser: any;
  setLoginUser: React.Dispatch<React.SetStateAction<any>>;
  currentUser: any;
  dbUsers: Record<string, any>;
  shopStickerPacks: any[];
  setShopFrames: React.Dispatch<React.SetStateAction<ShopFrameItem[]>>;
  setActiveCustomTheme: (t: any) => void;
  setActiveTweetFrameId: React.Dispatch<React.SetStateAction<string | null>>;
  setActiveBlogFrameId: React.Dispatch<React.SetStateAction<string | null>>;
  setTweets: React.Dispatch<React.SetStateAction<any[]>>;
  setBlogs: React.Dispatch<React.SetStateAction<any[]>>;
  selectedBlog: any;
  setSelectedBlog: React.Dispatch<React.SetStateAction<any>>;
  setPublicCheers: React.Dispatch<React.SetStateAction<any[]>>;
  setSpotlightBoosts: React.Dispatch<React.SetStateAction<any[]>>;
  setCheerSheetTarget: React.Dispatch<React.SetStateAction<PublicCheerTarget | null>>;
  setSessionMissionProgress: React.Dispatch<
    React.SetStateAction<{ tweeted: boolean; blogged: boolean; reacted: boolean }>
  >;
  checkNeedsLinkGuard: () => boolean;
  dispatchInboxNotifications: (params: any) => void;
  showToast: (msg: string) => void;
}

export function useCreatorEconomy({
  loginUser,
  setLoginUser,
  currentUser,
  dbUsers: _dbUsers,
  shopStickerPacks,
  setShopFrames,
  setActiveCustomTheme,
  setActiveTweetFrameId,
  setActiveBlogFrameId,
  setTweets,
  setBlogs,
  selectedBlog,
  setSelectedBlog,
  setPublicCheers,
  setSpotlightBoosts,
  setCheerSheetTarget,
  setSessionMissionProgress,
  checkNeedsLinkGuard,
  dispatchInboxNotifications,
  showToast,
}: UseCreatorEconomyParams) {
  const [isEconomyBusy, setIsEconomyBusy] = useState(false);
  const economyBusyRef = useRef(false);

  const tryBeginEconomyOp = (): boolean => {
    if (economyBusyRef.current) return false;
    economyBusyRef.current = true;
    setIsEconomyBusy(true);
    return true;
  };

  const endEconomyOp = () => {
    economyBusyRef.current = false;
    setIsEconomyBusy(false);
  };

  const handleBuySticker = async (packId: string, price: number) => {
    if (!loginUser?.id) return;
    const cur = loginUser.unlockedStickers || {};
    if (cur[packId]) return showToast('購入済みです');
    if (price > 0 && (loginUser.coins || 0) < price) return showToast('コインが足りません');
    if (!tryBeginEconomyOp()) return;

    try {
      const res = await callEconomyApi('shop/buy', {
        userId: loginUser.id,
        type: 'sticker',
        itemId: packId,
      });
      if (typeof res?.coins !== 'number' || !Number.isFinite(res.coins) || !res?.unlocked || typeof res.unlocked !== 'object') {
        throw new Error('購入応答が不正です');
      }
      setLoginUser((prev: any) =>
        prev ? { ...prev, unlockedStickers: res.unlocked, coins: res.coins } : prev
      );
      showToast(res.alreadyOwned ? '購入済みです' : '獲得しました！');
    } catch (e: any) {
      console.warn('Buy sticker error:', e);
      showToast(e?.message || 'エラーが発生しました');
    } finally {
      endEconomyOp();
    }
  };

  const handleBuyTheme = async (themeId: string, price: number, themeObj: any) => {
    if (!loginUser?.id) return;
    const cur = loginUser.unlockedThemes || {};
    if (cur[themeId]) {
      setActiveCustomTheme(themeObj);
      safeStorage.setItem('wasechat_custom_theme', JSON.stringify(themeObj));
      return showToast('テーマ適用！');
    }
    if (price > 0 && (loginUser.coins || 0) < price) return showToast('コインが足りません');
    if (!tryBeginEconomyOp()) return;

    try {
      const res = await callEconomyApi('shop/buy', {
        userId: loginUser.id,
        type: 'theme',
        itemId: themeId,
      });
      if (typeof res?.coins !== 'number' || !Number.isFinite(res.coins) || !res?.unlocked || typeof res.unlocked !== 'object') {
        throw new Error('購入応答が不正です');
      }
      setLoginUser((prev: any) =>
        prev ? { ...prev, unlockedThemes: res.unlocked, coins: res.coins } : prev
      );
      setActiveCustomTheme(themeObj);
      safeStorage.setItem('wasechat_custom_theme', JSON.stringify(themeObj));
      showToast(res.alreadyOwned ? 'テーマ適用！' : '獲得＆適用！');
    } catch (e: any) {
      console.warn('Buy theme error:', e);
      showToast(e?.message || 'エラーが発生しました');
    } finally {
      endEconomyOp();
    }
  };

  const handleToggleStickerReaction = async (targetType: 'tweet' | 'blog', targetDoc: any, reactionKey: string) => {
    if (!loginUser?.id || !targetDoc?.id || !reactionKey) return;
    if (checkNeedsLinkGuard()) return;
    const colName = targetType === 'tweet' ? 'timeline' : 'blogs';
    try {
      const ref = getDocRef(colName, targetDoc.id);
      const outcome = await fb.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) return { missing: true as const };
        const live: any = snap.data();
        const prevMap = live.stickerReactions && typeof live.stickerReactions === 'object' ? live.stickerReactions : {};
        const nextMap: Record<string, Record<string, number>> = { ...prevMap };
        const prevKeyUsers =
          nextMap[reactionKey] && typeof nextMap[reactionKey] === 'object' ? { ...nextMap[reactionKey] } : {};
        const wasReacted = Boolean(prevKeyUsers[loginUser.id]);
        if (wasReacted) {
          delete prevKeyUsers[loginUser.id];
          if (Object.keys(prevKeyUsers).length === 0) {
            delete nextMap[reactionKey];
          } else {
            nextMap[reactionKey] = prevKeyUsers;
          }
        } else {
          if (!nextMap[reactionKey] && Object.keys(nextMap).length >= 30) {
            return { limitExceeded: true as const };
          }
          prevKeyUsers[loginUser.id] = Date.now();
          nextMap[reactionKey] = prevKeyUsers;
        }
        tx.update(ref, { stickerReactions: nextMap });
        return { missing: false as const, limitExceeded: false as const, nextMap, wasReacted };
      });

      if (outcome.missing) return showToast('投稿が見つかりませんでした');
      if (outcome.limitExceeded) return showToast('スタンプリアクションは1投稿あたり30種類までです');

      if (targetType === 'tweet') {
        setTweets((prev) => prev.map((it) => (it.id === targetDoc.id ? { ...it, stickerReactions: outcome.nextMap } : it)));
      } else {
        setBlogs((prev) => prev.map((it) => (it.id === targetDoc.id ? { ...it, stickerReactions: outcome.nextMap } : it)));
        if (selectedBlog?.id === targetDoc.id) {
          setSelectedBlog((prev: any) => (prev ? { ...prev, stickerReactions: outcome.nextMap } : prev));
        }
      }

      if (!outcome.wasReacted) {
        setSessionMissionProgress((p) => ({ ...p, reacted: true }));
        if (targetDoc.u && targetDoc.u !== loginUser.id) {
          const disp = resolveStickerReactionDisplay(reactionKey, shopStickerPacks);
          dispatchInboxNotifications({
            recipientIds: [targetDoc.u],
            type: 'sticker_react',
            sourceId: targetDoc.id,
            roomName: targetType,
            excerpt: `${disp.textLabel} でリアクションしました`,
            isAnonymous: false,
            deterministicKeyParts: ['sreact', targetType, targetDoc.id, reactionKey, loginUser.id],
          });
        }
      }
    } catch (e: any) {
      console.warn('Sticker reaction update error:', e);
      showToast('リアクションの更新に失敗しました');
    }
  };

  const handleSendPublicCheer = async (target: PublicCheerTarget, amount: number, message: string) => {
    if (!loginUser?.id || !currentUser?.uid) return showToast('ログインが必要です');
    if (checkNeedsLinkGuard()) return;
    const intAmount = Math.floor(Number(amount));
    if (!Number.isFinite(intAmount) || intAmount < 1 || intAmount > 5000) {
      return showToast('応援コインは1〜5,000の範囲で指定してください');
    }
    if (target.authorId === loginUser.id) {
      return showToast('自分の投稿にはエールを送れません');
    }
    if (!tryBeginEconomyOp()) return;

    try {
      const cleanMsg = sanitizeMessageText(message || '').trim().slice(0, 140);
      const res = await callEconomyApi('cheer/send', {
        userId: loginUser.id,
        targetType: target.targetType,
        targetId: target.targetId,
        amount: intAmount,
        message: cleanMsg,
      });
      if (typeof res?.coins !== 'number' || !Number.isFinite(res.coins) || !res?.cheer) {
        throw new Error('応援応答が不正です');
      }
      setLoginUser((prev: any) => (prev ? { ...prev, coins: res.coins } : prev));
      setPublicCheers((prev) => [res.cheer, ...prev]);
      if (target.targetType === 'tweet') {
        setTweets((prev) =>
          prev.map((t) => (t.id === target.targetId ? { ...t, cheerTotal: res.cheerTotal } : t))
        );
      } else {
        setBlogs((prev) =>
          prev.map((b) => (b.id === target.targetId ? { ...b, cheerTotal: res.cheerTotal } : b))
        );
        if (selectedBlog?.id === target.targetId) {
          setSelectedBlog((prev: any) => (prev ? { ...prev, cheerTotal: res.cheerTotal } : prev));
        }
      }
      dispatchInboxNotifications({
        recipientIds: [res.cheer?.toUser || target.authorId],
        type: target.targetType === 'blog' ? 'cheer_blog' : 'cheer_tweet',
        sourceId: target.targetId,
        excerpt: `${intAmount}コインのエール${cleanMsg ? `「${cleanMsg}」` : ''}`,
        isAnonymous: false,
        deterministicKeyParts: ['cheer', res.cheer?.id || generateSecureId('cheer')],
      });
      showToast(`🪙 @${res.cheer?.toUser || target.authorId} に ${intAmount}コインのエールを送りました！`);
      setCheerSheetTarget(null);
    } catch (e: any) {
      console.warn('Public cheer error:', e);
      showToast('コインエールの送信に失敗しました: ' + (e?.message || '権限エラー'));
    } finally {
      endEconomyOp();
    }
  };

  const handleClaimPublicCheer = async (cheer: any) => {
    if (!loginUser?.id || !currentUser?.uid || !cheer?.id) return;
    if (cheer.toUser !== loginUser.id || cheer.status !== 'pending') return;
    if (!tryBeginEconomyOp()) return;

    try {
      const res = await callEconomyApi('cheer/claim', {
        userId: loginUser.id,
        cheerId: cheer.id,
      });
      if (typeof res?.coins !== 'number' || !Number.isFinite(res.coins)) {
        throw new Error('受取応答が不正です');
      }
      setLoginUser((prev: any) => (prev ? { ...prev, coins: res.coins } : prev));
      setPublicCheers((prev) =>
        prev.map((c) => (c.id === cheer.id ? { ...c, status: 'claimed', claimedAt: res.claimedAt || Date.now() } : c))
      );
      showToast(`🎉 ${res.amount}コインのエールを受け取りました！`);
    } catch (e: any) {
      console.warn('Claim cheer error:', e);
      showToast('受け取りに失敗しました: ' + (e?.message || '権限エラー'));
    } finally {
      endEconomyOp();
    }
  };

  const handleCancelPublicCheer = async (cheer: any) => {
    if (!loginUser?.id || !currentUser?.uid || !cheer?.id) return;
    if (cheer.fromUser !== loginUser.id || cheer.status !== 'pending') return;
    if (!tryBeginEconomyOp()) return;

    try {
      const res = await callEconomyApi('cheer/cancel', {
        userId: loginUser.id,
        cheerId: cheer.id,
      });
      if (typeof res?.coins !== 'number' || !Number.isFinite(res.coins)) {
        throw new Error('取消応答が不正です');
      }
      setLoginUser((prev: any) => (prev ? { ...prev, coins: res.coins } : prev));
      setPublicCheers((prev) =>
        prev.map((c) => (c.id === cheer.id ? { ...c, status: 'cancelled', claimedAt: res.claimedAt || Date.now() } : c))
      );
      showToast(`↩️ ${res.amount}コインを取り消し返金しました`);
    } catch (e: any) {
      console.warn('Cancel cheer error:', e);
      showToast(e?.message || '取消返金に失敗しました');
    } finally {
      endEconomyOp();
    }
  };

  const handleBoostSpotlight = async (target: PublicCheerTarget, tierId: 'short' | 'standard' | 'featured') => {
    if (!loginUser?.id || !currentUser?.uid) return showToast('ログインが必要です');
    if (checkNeedsLinkGuard()) return;
    const tier = SPOTLIGHT_TIERS.find((t) => t.id === tierId) || SPOTLIGHT_TIERS[0];
    if (!tryBeginEconomyOp()) return;

    try {
      const res = await callEconomyApi('spotlight/boost', {
        userId: loginUser.id,
        targetType: target.targetType,
        targetId: target.targetId,
        authorId: target.authorId,
        tier: tier.id,
      });
      if (typeof res?.coins !== 'number' || !Number.isFinite(res.coins) || !res?.boost) {
        throw new Error('ブースト応答が不正です');
      }
      setLoginUser((prev: any) => (prev ? { ...prev, coins: res.coins } : prev));
      setSpotlightBoosts((prev) => [res.boost, ...prev]);
      showToast(`✨ ${tier.label}のスポットライト掲載を開始しました！`);
      setCheerSheetTarget(null);
    } catch (e: any) {
      console.warn('Spotlight boost error:', e);
      showToast('スポットライト掲載に失敗しました: ' + (e?.message || '権限エラー'));
    } finally {
      endEconomyOp();
    }
  };

  const handleApplyFrame = async (scope: 'tweet' | 'blog', frameId: string | null) => {
    if (!loginUser?.id) return;
    const storageKey = scope === 'tweet' ? 'wase_tweet_frame' : 'wase_blog_frame';
    if (frameId) safeStorage.setItem(storageKey, frameId);
    else safeStorage.removeItem(storageKey);

    if (scope === 'tweet') setActiveTweetFrameId(frameId);
    else setActiveBlogFrameId(frameId);

    const patch = scope === 'tweet' ? { appliedTweetFrameId: frameId } : { appliedBlogFrameId: frameId };
    setLoginUser((prev: any) => (prev ? { ...prev, ...patch } : prev));
    fb.upd(getDocRef('users', loginUser.id), patch).catch((err) => {
      console.warn('Frame apply sync warning:', err);
    });
    showToast(
      frameId
        ? `${scope === 'tweet' ? 'つぶやき' : 'ブログ'}の既定フレームを設定しました`
        : `${scope === 'tweet' ? 'つぶやき' : 'ブログ'}のフレームを標準に戻しました`
    );
  };

  const handleBuyFrame = async (frame: ShopFrameItem) => {
    if (!loginUser?.id) return;
    const cur = loginUser.unlockedFrames || {};
    if (cur[frame.id] || frame.price === 0) {
      await handleApplyFrame('tweet', frame.id);
      return;
    }
    if (Number(loginUser.coins || 0) < frame.price) return showToast('コインが足りません');
    if (!tryBeginEconomyOp()) return;

    try {
      const res = await callEconomyApi('shop/buy', {
        userId: loginUser.id,
        type: 'frame',
        itemId: frame.id,
      });
      if (typeof res?.coins !== 'number' || !Number.isFinite(res.coins) || !res?.unlocked || typeof res.unlocked !== 'object') {
        throw new Error('購入応答が不正です');
      }
      setLoginUser((prev: any) =>
        prev
          ? {
              ...prev,
              unlockedFrames: res.unlocked,
              coins: res.coins,
              appliedTweetFrameId: frame.id,
            }
          : prev
      );
      setActiveTweetFrameId(frame.id);
      safeStorage.setItem('wase_tweet_frame', frame.id);
      showToast(
        res.alreadyOwned
          ? `${frame.icon} 「${frame.name}」を投稿既定に設定しました！`
          : `${frame.icon} 「${frame.name}」を獲得＆投稿既定に設定しました！`
      );
    } catch (e: any) {
      console.warn('Buy frame error:', e);
      showToast(e?.message || 'フレームの獲得に失敗しました');
    } finally {
      endEconomyOp();
    }
  };

  const handleCreateFrame = async (frameInput: Omit<ShopFrameItem, 'id' | 'time' | 'salesCount'>) => {
    if (!loginUser?.id) return;
    if (checkNeedsLinkGuard()) return;
    if (!tryBeginEconomyOp()) return;

    try {
      const normalizedCoCreators = isBetaFeatureEnabled('collaborative_shop')
        ? normalizeShopCoCreators(frameInput.coCreators, loginUser.id)
        : [];
      const res = await callEconomyApi('frame/create', {
        userId: loginUser.id,
        name: sanitizeMessageText(frameInput.name).trim().slice(0, 48),
        icon: sanitizeMessageText(frameInput.icon || '🎨').trim().slice(0, 8),
        price: Math.max(0, Math.min(1000, Math.floor(Number(frameInput.price) || 0))),
        frameConfig: frameInput.frameConfig,
        ...(normalizedCoCreators.length > 0 ? { coCreators: normalizedCoCreators } : {}),
      });
      if (!res?.frame || !res?.unlocked || typeof res.unlocked !== 'object') {
        throw new Error('フレーム出品応答が不正です');
      }
      setLoginUser((prev: any) => (prev ? { ...prev, unlockedFrames: res.unlocked } : prev));
      setShopFrames((prev) => [res.frame, ...prev]);
      showToast(`✨ フレーム「${res.frame.name}」をショップに出品しました！`);
    } catch (e: any) {
      console.warn('Create frame error:', e);
      showToast('フレームの出品に失敗しました: ' + (e?.message || '権限エラー'));
    } finally {
      endEconomyOp();
    }
  };

  const handleClaimMissionReward = async (mission: MissionDefinition) => {
    if (!loginUser?.id) return;
    if (getMissionCooldownRemainingMs(loginUser, mission.timestampField) > 0) {
      return showToast('このミッションはクールダウン中です');
    }
    if (!tryBeginEconomyOp()) return;

    try {
      const res = await callEconomyApi('mission/claim', {
        userId: loginUser.id,
        missionKey: mission.key,
      });
      if (typeof res?.coins !== 'number' || !Number.isFinite(res.coins)) {
        throw new Error('報酬情報の取得に失敗しました');
      }
      const rewardAmount =
        typeof res?.reward === 'number' && Number.isFinite(res.reward) ? res.reward : mission.reward;
      const approxTs = { toMillis: () => Number(res.timestampMs || Date.now()) };
      setLoginUser((prev: any) =>
        prev
          ? {
              ...prev,
              coins: res.coins,
              lastMissionKey: mission.key,
              [mission.timestampField]: approxTs,
            }
          : prev
      );
      showToast(`🪙 ミッション達成！ +${rewardAmount}コインを獲得しました`);
    } catch (e: any) {
      console.warn('Mission claim error:', e);
      showToast('ミッション報酬の受け取りに失敗しました: ' + (e?.message || 'クールダウン確認中'));
    } finally {
      endEconomyOp();
    }
  };

  return {
    isEconomyBusy,
    handleBuySticker,
    handleBuyTheme,
    handleToggleStickerReaction,
    handleSendPublicCheer,
    handleClaimPublicCheer,
    handleCancelPublicCheer,
    handleBoostSpotlight,
    handleBuyFrame,
    handleApplyFrame,
    handleCreateFrame,
    handleClaimMissionReward,
  };
}

