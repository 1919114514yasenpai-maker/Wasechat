import {
  countEnabledRoomPermissions,
  DEFAULT_CUSTOM_ROLE_PERMISSIONS,
  resolveMemberRoomPermissions,
  ROLE_PRESET_PERMISSIONS,
  sanitizeCustomRoomRoles,
  sanitizeRoomPermissions,
} from './roomHelpers';

describe('roomHelpers custom permissions', () => {
  test('creator and global admin always resolve full permissions in private rooms', () => {
    const roomData = {
      creator: 'alice',
      groupRoles: {
        alice: {
          label: '閲覧',
          color: 'slate',
          permissions: { sendMessages: false, manageRoles: false },
        },
      },
    };
    expect(
      resolveMemberRoomPermissions({ roomData, userId: 'alice', isPrivateRoom: true })
    ).toEqual(ROLE_PRESET_PERMISSIONS.admin);
    expect(
      resolveMemberRoomPermissions({ roomData, userId: 'staff', isGlobalAdmin: true, isPrivateRoom: true })
    ).toEqual(ROLE_PRESET_PERMISSIONS.admin);
  });

  test('resolves customRoleId template + per-member overrides accurately', () => {
    const customRoles = sanitizeCustomRoomRoles({
      role_read_only: {
        id: 'role_read_only',
        label: '閲覧専任',
        color: 'cyan',
        permissions: {
          ...DEFAULT_CUSTOM_ROLE_PERMISSIONS,
          sendMessages: false,
          pinMessages: true,
        },
      },
    });
    const roomData = {
      creator: 'owner',
      customRoles,
      groupRoles: {
        bob: {
          label: '閲覧専任',
          color: 'cyan',
          level: 'custom',
          customRoleId: 'role_read_only',
        },
        carol: {
          label: 'カスタムモデ',
          color: 'amber',
          level: 'custom',
          customRoleId: 'role_read_only',
          permissions: {
            deleteOthersMessages: true,
          },
        },
      },
    };

    const bobPerms = resolveMemberRoomPermissions({ roomData, userId: 'bob', isPrivateRoom: true });
    expect(bobPerms.sendMessages).toBe(false);
    expect(bobPerms.pinMessages).toBe(true);
    expect(bobPerms.deleteOthersMessages).toBe(false);
    expect(countEnabledRoomPermissions(bobPerms)).toBe(1);

    const carolPerms = resolveMemberRoomPermissions({ roomData, userId: 'carol', isPrivateRoom: true });
    expect(carolPerms.sendMessages).toBe(false);
    expect(carolPerms.pinMessages).toBe(true);
    expect(carolPerms.deleteOthersMessages).toBe(true);
  });

  test('banned room members resolve zero permissions', () => {
    const roomData = {
      creator: 'owner',
      roomBans: { bad_user: { bannedAt: 1700000000000 } },
      groupRoles: {
        bad_user: {
          label: '共同管理者',
          color: 'purple',
          level: 'co_admin',
        },
      },
    };
    const perms = resolveMemberRoomPermissions({ roomData, userId: 'bad_user', isPrivateRoom: true });
    expect(countEnabledRoomPermissions(perms)).toBe(0);
  });

  test('sanitizeRoomPermissions falls back cleanly on malformed inputs', () => {
    const clean = sanitizeRoomPermissions({ sendMessages: false, invalidKey: true }, ROLE_PRESET_PERMISSIONS.member);
    expect(clean.sendMessages).toBe(false);
    expect(clean.inviteMembers).toBe(true);
    expect((clean as any).invalidKey).toBeUndefined();
  });
});
