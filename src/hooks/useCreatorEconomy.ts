import { useRef, useState } from 'react';
import { fb } from '../firebase/firebase';
import { getDocRef } from '../lib/firebase/refs';
import { safeStorage } from '../lib/storage/storage';
import { generateSecureId, sanitizeMessageText } from '../lib/security/quantumCrypto';
import {
  resolveStickerReactionDisplay,
  getMissionCooldownRemainingMs,
  SPOTLIGHT_TIERS,
  type ShopFrameItem,
  type MissionDefinition,
} from '../lib/social/creatorEconomy';
import type { PublicCheerTarget } from '../components/social/modals/EcosystemModals';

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
  dbUsers,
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
  // Refs #16 (partial): purchase busy guard. The ref blocks a second buy
  // handler synchronously, before the isEconomyBusy state re-render that
  // a plain state check would have to wait for. Transactional balance
  // handling itself is intentionally not part of this change.
  const buyBusyRef = useRef(false);
  const beginBuy = () => {
    if (buyBusyRef.current || isEconomyBusy) return false;
    buyBusyRef.current = true;
    setIsEconomyBusy(true);
    return true;
  };
  const endBuy = () => {
    buyBusyRef.current = false;
    setIsEconomyBusy(false);
  };

  const handleBuySticker = async (packId: string, price: number) => {
    if (!loginUser) return;
    const cur = loginUser.unlockedStickers || {};
    if (cur[packId]) return showToast('購入済みです');
    const coins = loginUser.coins || 0;
    if (price > 0 && coins < price) return showToast('コインが足りません');
    if (!beginBuy()) return;
    try {
      const upd = { unlockedStickers: { ...cur, [packId]: true }, coins: coins - price };
      await fb.upd(getDocRef('users', loginUser.id), upd);
      setLoginUser({ ...loginUser, ...upd });
      showToast('獲得しました！');
      fb.upd(getDocRef('shop_stickers', packId), { salesCount: fb.increment(1) }).catch((e) =>
        console.warn('Sticker salesCount update failed:', e)
      );

      const pack = shopStickerPacks.find((p) => p.id === packId);
      if (pack && pack.creator && pack.price > 0 && pack.creator !== loginUser.id) {
        const creatorUser = dbUsers[pack.creator];
        if (creatorUser) {
          const royalty = Math.floor(pack.price * 0.5);
          if (royalty > 0)
            fb.upd(getDocRef('users', pack.creator), { coins: (creatorUser.coins || 0) + royalty }).catch((e) =>
              console.warn('Sticker royalty payment failed:', e)
            );
        }
      }
    } catch {
      showToast('エラーが発生しました');
    } finally {
      endBuy();
    }
  };

  const handleBuyTheme = async (themeId: string, price: number, themeObj: any) => {
    if (!loginUser) return;
    const cur = loginUser.unlockedThemes || {};
    if (cur[themeId]) {
      setActiveCustomTheme(themeObj);
      safeStorage.setItem('wasechat_custom_theme', JSON.stringify(themeObj));
      return showToast('テーマ適用！');
    }
    const coins = loginUser.coins || 0;
    if (price > 0 && coins < price) return showToast('コインが足りません');
    if (!beginBuy()) return;
    try {
      const upd = { unlockedThemes: { ...cur, [themeId]: true }, coins: coins - price };
      await fb.upd(getDocRef('users', loginUser.id), upd);
      setLoginUser({ ...loginUser, ...upd });
      setActiveCustomTheme(themeObj);
      safeStorage.setItem('wasechat_custom_theme', JSON.stringify(themeObj));
      showToast('獲得＆適用！');
      fb.upd(getDocRef('shop_themes', themeId), { salesCount: fb.increment(1) }).catch((e) =>
        console.warn('Theme salesCount update failed:', e)
      );

      if (themeObj && themeObj.creator && themeObj.price > 0 && themeObj.creator !== loginUser.id) {
        const creatorUser = dbUsers[themeObj.creator];
        if (creatorUser) {
          const royalty = Math.floor(themeObj.price * 0.5);
          if (royalty > 0)
            fb.upd(getDocRef('users', themeObj.creator), { coins: (creatorUser.coins || 0) + royalty }).catch((e) =>
              console.warn('Theme royalty payment failed:', e)
            );
        }
      }
    } catch {
      showToast('エラーが発生しました');
    } finally {
      endBuy();
    }
  };

  const handleToggleStickerReaction = async (targetType: 'tweet' | 'blog', targetDoc: any, reactionKey: string) => {
    if (!loginUser?.id || !targetDoc?.id || !reactionKey) return;
    if (checkNeedsLinkGuard()) return;
    const colName = targetType === 'tweet' ? 'timeline' : 'blogs';
    try {
      const ref = getDocRef(colName, targetDoc.id);
      const snap = await fb.getDoc(ref);
      if (!snap.exists()) return showToast('投稿が見つかりませんでした');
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
          return showToast('スタンプリアクションは1投稿あたり30種類までです');
        }
        prevKeyUsers[loginUser.id] = Date.now();
        nextMap[reactionKey] = prevKeyUsers;
      }

      await fb.upd(ref, { stickerReactions: nextMap });
      if (targetType === 'tweet') {
        setTweets((prev) => prev.map((it) => (it.id === targetDoc.id ? { ...it, stickerReactions: nextMap } : it)));
      } else {
        setBlogs((prev) => prev.map((it) => (it.id === targetDoc.id ? { ...it, stickerReactions: nextMap } : it)));
        if (selectedBlog?.id === targetDoc.id) {
          setSelectedBlog((prev: any) => (prev ? { ...prev, stickerReactions: nextMap } : prev));
        }
      }

      if (!wasReacted) {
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
    setIsEconomyBusy(true);
    try {
      const userRef = getDocRef('users', loginUser.id);
      const userSnap = await fb.getDoc(userRef);
      const freshCoins = Number((userSnap.exists() ? userSnap.data()?.coins : loginUser.coins) || 0);
      if (freshCoins < intAmount) {
        return showToast(`コインが不足しています（残高 ${freshCoins}コイン）`);
      }

      const targetCol = target.targetType === 'blog' ? 'blogs' : 'timeline';
      const targetRef = getDocRef(targetCol, target.targetId);
      const targetSnap = await fb.getDoc(targetRef);
      if (!targetSnap.exists()) return showToast('対象の投稿が見つかりませんでした');
      const prevCheerTotal = Number(targetSnap.data()?.cheerTotal || 0);

      const cheerId = generateSecureId('cheer');
      const cleanMsg = sanitizeMessageText(message || '').trim().slice(0, 140);
      const now = Date.now();
      const cheerDoc = {
        id: cheerId,
        fromUser: loginUser.id,
        fromUid: currentUser.uid,
        toUser: target.authorId,
        targetType: target.targetType,
        targetId: target.targetId,
        amount: intAmount,
        message: cleanMsg,
        status: 'pending',
        createdAt: now,
      };

      const batch = fb.writeBatch();
      batch.set(getDocRef('public_cheers', cheerId), cheerDoc);
      batch.update(userRef, { coins: freshCoins - intAmount });
      batch.update(targetRef, { cheerTotal: prevCheerTotal + intAmount, lastCheerTxId: cheerId });
      await batch.commit();

      setLoginUser((prev: any) => (prev ? { ...prev, coins: freshCoins - intAmount } : prev));
      setPublicCheers((prev) => [cheerDoc, ...prev]);
      if (target.targetType === 'tweet') {
        setTweets((prev) =>
          prev.map((t) => (t.id === target.targetId ? { ...t, cheerTotal: prevCheerTotal + intAmount } : t))
        );
      } else {
        setBlogs((prev) =>
          prev.map((b) => (b.id === target.targetId ? { ...b, cheerTotal: prevCheerTotal + intAmount } : b))
        );
        if (selectedBlog?.id === target.targetId) {
          setSelectedBlog((prev: any) => (prev ? { ...prev, cheerTotal: prevCheerTotal + intAmount } : prev));
        }
      }
      dispatchInboxNotifications({
        recipientIds: [target.authorId],
        type: target.targetType === 'blog' ? 'cheer_blog' : 'cheer_tweet',
        sourceId: target.targetId,
        excerpt: `${intAmount}コインのエール${cleanMsg ? `「${cleanMsg}」` : ''}`,
        isAnonymous: false,
        deterministicKeyParts: ['cheer', cheerId],
      });
      showToast(`🪙 @${target.authorId} に ${intAmount}コインのエールを送りました！`);
      setCheerSheetTarget(null);
    } catch (e: any) {
      console.warn('Public cheer error:', e);
      showToast('コインエールの送信に失敗しました: ' + (e?.message || '権限エラー'));
    } finally {
      setIsEconomyBusy(false);
    }
  };

  const handleClaimPublicCheer = async (cheer: any) => {
    if (!loginUser?.id || !currentUser?.uid || !cheer?.id) return;
    if (cheer.toUser !== loginUser.id || cheer.status !== 'pending') return;
    setIsEconomyBusy(true);
    try {
      const userRef = getDocRef('users', loginUser.id);
      const userSnap = await fb.getDoc(userRef);
      const freshCoins = Number((userSnap.exists() ? userSnap.data()?.coins : loginUser.coins) || 0);
      const now = Date.now();
      const batch = fb.writeBatch();
      batch.update(getDocRef('public_cheers', cheer.id), {
        status: 'claimed',
        claimedAt: now,
        claimedByUid: currentUser.uid,
      });
      batch.update(userRef, {
        coins: freshCoins + Number(cheer.amount || 0),
        lastCheerTxId: cheer.id,
      });
      await batch.commit();

      setLoginUser((prev: any) => (prev ? { ...prev, coins: freshCoins + Number(cheer.amount || 0) } : prev));
      setPublicCheers((prev) => prev.map((c) => (c.id === cheer.id ? { ...c, status: 'claimed', claimedAt: now } : c)));
      showToast(`🎉 ${cheer.amount}コインのエールを受け取りました！`);
    } catch (e: any) {
      console.warn('Claim cheer error:', e);
      showToast('受け取りに失敗しました: ' + (e?.message || '権限エラー'));
    } finally {
      setIsEconomyBusy(false);
    }
  };

  const handleCancelPublicCheer = async (cheer: any) => {
    if (!loginUser?.id || !currentUser?.uid || !cheer?.id) return;
    if (cheer.fromUser !== loginUser.id || cheer.status !== 'pending') return;
    setIsEconomyBusy(true);
    try {
      const userRef = getDocRef('users', loginUser.id);
      const userSnap = await fb.getDoc(userRef);
      const freshCoins = Number((userSnap.exists() ? userSnap.data()?.coins : loginUser.coins) || 0);
      const now = Date.now();
      const batch = fb.writeBatch();
      batch.update(getDocRef('public_cheers', cheer.id), {
        status: 'cancelled',
        claimedAt: now,
        claimedByUid: currentUser.uid,
      });
      batch.update(userRef, {
        coins: freshCoins + Number(cheer.amount || 0),
        lastCheerTxId: cheer.id,
      });
      await batch.commit();

      setLoginUser((prev: any) => (prev ? { ...prev, coins: freshCoins + Number(cheer.amount || 0) } : prev));
      setPublicCheers((prev) =>
        prev.map((c) => (c.id === cheer.id ? { ...c, status: 'cancelled', claimedAt: now } : c))
      );
      showToast(`↩️ ${cheer.amount}コインを取り消し返金しました`);
    } catch (e: any) {
      console.warn('Cancel cheer error:', e);
      showToast('取消返金に失敗しました');
    } finally {
      setIsEconomyBusy(false);
    }
  };

  const handleBoostSpotlight = async (target: PublicCheerTarget, tierId: 'short' | 'standard' | 'featured') => {
    if (!loginUser?.id || !currentUser?.uid) return showToast('ログインが必要です');
    if (checkNeedsLinkGuard()) return;
    const tier = SPOTLIGHT_TIERS.find((t) => t.id === tierId) || SPOTLIGHT_TIERS[0];
    setIsEconomyBusy(true);
    try {
      const userRef = getDocRef('users', loginUser.id);
      const userSnap = await fb.getDoc(userRef);
      const freshCoins = Number((userSnap.exists() ? userSnap.data()?.coins : loginUser.coins) || 0);
      if (freshCoins < tier.cost) {
        return showToast(`コインが不足しています（必要 ${tier.cost}コイン）`);
      }

      const spotId = generateSecureId('spot');
      const now = Date.now();
      const spotDoc = {
        id: spotId,
        targetType: target.targetType,
        targetId: target.targetId,
        authorId: target.authorId,
        sponsorId: loginUser.id,
        sponsorUid: currentUser.uid,
        amount: tier.cost,
        createdAt: now,
        expiresAt: now + tier.hours * 3600000,
      };

      const batch = fb.writeBatch();
      batch.set(getDocRef('spotlight_boosts', spotId), spotDoc);
      batch.update(userRef, { coins: freshCoins - tier.cost });
      await batch.commit();

      setLoginUser((prev: any) => (prev ? { ...prev, coins: freshCoins - tier.cost } : prev));
      setSpotlightBoosts((prev) => [spotDoc, ...prev]);
      showToast(`✨ ${tier.label}のスポットライト掲載を開始しました！`);
      setCheerSheetTarget(null);
    } catch (e: any) {
      console.warn('Spotlight boost error:', e);
      showToast('スポットライト掲載に失敗しました: ' + (e?.message || '権限エラー'));
    } finally {
      setIsEconomyBusy(false);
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
    fb.upd(getDocRef('users', loginUser.id), patch).catch((e) =>
      console.warn('Apply frame patch failed:', e)
    );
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
    const coins = Number(loginUser.coins || 0);
    if (coins < frame.price) return showToast('コインが足りません');
    if (!beginBuy()) return;
    try {
      const nextUnlocked = { ...cur, [frame.id]: true };
      const nextCoins = coins - frame.price;
      await fb.upd(getDocRef('users', loginUser.id), {
        unlockedFrames: nextUnlocked,
        coins: nextCoins,
        appliedTweetFrameId: frame.id,
      });
      setLoginUser((prev: any) =>
        prev ? { ...prev, unlockedFrames: nextUnlocked, coins: nextCoins, appliedTweetFrameId: frame.id } : prev
      );
      setActiveTweetFrameId(frame.id);
      safeStorage.setItem('wase_tweet_frame', frame.id);
      showToast(`${frame.icon} 「${frame.name}」を獲得＆投稿既定に設定しました！`);
      fb.upd(getDocRef('shop_frames', frame.id), { salesCount: fb.increment(1) }).catch((e) =>
        console.warn('Frame salesCount update failed:', e)
      );
      if (frame.creator && frame.price > 0 && frame.creator !== loginUser.id) {
        const creatorUser = dbUsers?.[frame.creator];
        if (creatorUser) {
          const royalty = Math.floor(frame.price * 0.5);
          if (royalty > 0)
            fb.upd(getDocRef('users', frame.creator), { coins: Number(creatorUser.coins || 0) + royalty }).catch(
              (e) => console.warn('Frame royalty payment failed:', e)
            );
        }
      }
    } catch (e) {
      console.warn('Buy frame error:', e);
      showToast('フレームの獲得に失敗しました');
    } finally {
      endBuy();
    }
  };

  const handleCreateFrame = async (frameInput: Omit<ShopFrameItem, 'id' | 'time' | 'salesCount'>) => {
    if (!loginUser?.id) return;
    if (checkNeedsLinkGuard()) return;
    setIsEconomyBusy(true);
    try {
      const frameId = generateSecureId('frame');
      const now = Date.now();
      const docData: ShopFrameItem = {
        id: frameId,
        name: sanitizeMessageText(frameInput.name).trim().slice(0, 48),
        icon: sanitizeMessageText(frameInput.icon || '🎨').trim().slice(0, 8),
        price: Math.max(0, Math.min(1000, Math.floor(Number(frameInput.price) || 0))),
        creator: loginUser.id,
        frameConfig: frameInput.frameConfig,
        time: now,
        salesCount: 0,
      };
      await fb.setDoc(getDocRef('shop_frames', frameId), docData);
      const nextUnlocked = { ...(loginUser.unlockedFrames || {}), [frameId]: true };
      await fb.upd(getDocRef('users', loginUser.id), { unlockedFrames: nextUnlocked }).catch((e) =>
        console.warn('Create frame unlock update failed:', e)
      );
      setLoginUser((prev: any) => (prev ? { ...prev, unlockedFrames: nextUnlocked } : prev));
      setShopFrames((prev) => [docData, ...prev]);
      showToast(`✨ フレーム「${docData.name}」をショップに出品しました！`);
    } catch (e: any) {
      console.warn('Create frame error:', e);
      showToast('フレームの出品に失敗しました: ' + (e?.message || '権限エラー'));
    } finally {
      setIsEconomyBusy(false);
    }
  };

  const handleClaimMissionReward = async (mission: MissionDefinition) => {
    if (!loginUser?.id) return;
    if (getMissionCooldownRemainingMs(loginUser, mission.timestampField) > 0) {
      return showToast('このミッションはクールダウン中です');
    }
    setIsEconomyBusy(true);
    try {
      const userRef = getDocRef('users', loginUser.id);
      const snap = await fb.getDoc(userRef);
      const freshCoins = Number((snap.exists() ? snap.data()?.coins : loginUser.coins) || 0);
      const nextCoins = freshCoins + mission.reward;
      await fb.upd(userRef, {
        coins: nextCoins,
        lastMissionKey: mission.key,
        [mission.timestampField]: fb.serverTimestamp(),
      });
      const approxTs = { toMillis: () => Date.now() };
      setLoginUser((prev: any) =>
        prev ? { ...prev, coins: nextCoins, lastMissionKey: mission.key, [mission.timestampField]: approxTs } : prev
      );
      showToast(`🪙 ミッション達成！ +${mission.reward}コインを獲得しました`);
    } catch (e: any) {
      console.warn('Mission claim error:', e);
      showToast('ミッション報酬の受け取りに失敗しました: ' + (e?.message || 'クールダウン確認中'));
    } finally {
      setIsEconomyBusy(false);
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
