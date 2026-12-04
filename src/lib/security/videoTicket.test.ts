import {
  extractVideoFileKeyFromInput,
  messageDocReferencesVideoKey,
  sanitizeVideoParticipantUids,
  signVideoTicket,
  verifyVideoTicket,
} from './videoTicket';
import { isVideoMediaSrc, parseVideoProxyUrlKey, sanitizeVideoSrc } from '../media/videoCompress';

describe('videoTicket & private video proxy validation', () => {
  const SECRET = 'test-video-ticket-secret-at-least-32-chars';

  it('parses public and private video proxy URLs and rejects path traversal or mismatched routes', () => {
    expect(extractVideoFileKeyFromInput('/api/video-proxy?key=videos%2F1700_abc.mp4')).toEqual({
      fileKey: 'videos/1700_abc.mp4',
      isPrivate: false,
      scopeId: '',
    });

    expect(
      extractVideoFileKeyFromInput('/api/private-video-proxy?key=private_videos%2Fdm_alice_bob%2F1700_clip.mp4')
    ).toEqual({
      fileKey: 'private_videos/dm_alice_bob/1700_clip.mp4',
      isPrivate: true,
      scopeId: 'dm_alice_bob',
    });

    // Reject public route requesting a private key and private route requesting a public key
    expect(
      extractVideoFileKeyFromInput('/api/video-proxy?key=private_videos%2Fdm_alice_bob%2F1700_clip.mp4')
    ).toBeNull();
    expect(extractVideoFileKeyFromInput('/api/private-video-proxy?key=videos%2F1700_abc.mp4')).toBeNull();
    expect(extractVideoFileKeyFromInput('/api/private-video-proxy?key=private_videos%2F..%2Fetc%2Fpasswd')).toBeNull();
  });

  it('validates client-side media src helpers for both /api/video-proxy and /api/private-video-proxy', () => {
    const privUrl = '/api/private-video-proxy?key=private_videos%2Fdm_alice_bob%2Fclip_1.mp4';
    const sampleTicket = 'eyJrIjoidGVzdCJ9.abcdefghijklmnopqrstuvwxyz123456';
    const workerPrivUrl =
      `https://wasechat-video.1919114514yasenpai.workers.dev/private-video-proxy?key=private_videos%2Fpri_room1%2Fclip_1.mp4&ticket=${sampleTicket}`;
    expect(isVideoMediaSrc(privUrl)).toBe(true);
    expect(sanitizeVideoSrc(privUrl)).toBe(privUrl);
    expect(isVideoMediaSrc(workerPrivUrl)).toBe(true);
    expect(parseVideoProxyUrlKey(workerPrivUrl)).toEqual({
      fileKey: 'private_videos/pri_room1/clip_1.mp4',
      isPrivate: true,
      origin: 'https://wasechat-video.1919114514yasenpai.workers.dev',
      ticket: sampleTicket,
      pathname: '/private-video-proxy',
    });
    expect(
      parseVideoProxyUrlKey(
        'https://wasechat-video.1919114514yasenpai.workers.dev/private-video-proxy?key=private_videos%2Fpri_room1%2Fclip_1.mp4&ticket=short.tk'
      )?.ticket
    ).toBeNull();
    expect(isVideoMediaSrc('http://evil.example/private-video-proxy?key=private_videos/a/b.mp4')).toBe(false);
    expect(isVideoMediaSrc('javascript:alert(1)')).toBe(false);
  });

  it('signs and verifies short-lived HMAC video tickets and rejects tampered or expired tokens', async () => {
    const key = 'private_videos/dm_alice_bob/clip_1.mp4';
    const now = 1_700_000_000_000;
    const ticket = await signVideoTicket({ k: key, u: 'alice_uid', p: 1, e: now + 60_000 }, SECRET);

    const verified = await verifyVideoTicket(ticket, key, SECRET, now + 10_000);
    expect(verified).toEqual({ k: key, u: 'alice_uid', p: 1, e: now + 60_000 });

    // Key mismatch must fail
    await expect(
      verifyVideoTicket(ticket, 'private_videos/dm_alice_eve/clip_1.mp4', SECRET, now + 10_000)
    ).rejects.toThrow();

    // Expiry must fail
    await expect(verifyVideoTicket(ticket, key, SECRET, now + 61_000)).rejects.toThrow();

    // Tampered signature must fail
    const [b, s] = ticket.split('.');
    const tampered = `${b}.${s.slice(0, -2)}AA`;
    await expect(verifyVideoTicket(tampered, key, SECRET, now + 10_000)).rejects.toThrow();
  });

  it('sanitizes participant UIDs and checks Firestore doc video references accurately', () => {
    expect(sanitizeVideoParticipantUids(['uid_1', 'uid_2', 'uid_1', 'bad uid!'])).toEqual(['uid_1', 'uid_2']);
    expect(
      messageDocReferencesVideoKey(
        { img: '/api/private-video-proxy?key=private_videos%2Fdm_a_b%2Fclip.mp4' },
        'private_videos/dm_a_b/clip.mp4'
      )
    ).toBe(true);
    expect(
      messageDocReferencesVideoKey(
        { img: '/api/private-video-proxy?key=private_videos%2Fdm_a_b%2Fother.mp4' },
        'private_videos/dm_a_b/clip.mp4'
      )
    ).toBe(false);
  });
});
