import {
  MAX_BLOG_COLLABORATORS,
  canEditBlog,
  canManageBlogCollaborators,
  getBlogAuthorsList,
  getBlogCollaborators,
  hasRemoteBlogUpdate,
  isBlogCollaborator,
  normalizeCollaboratorIds,
  resolveCollaboratorUids,
} from './collaborativeBlog';

describe('collaborativeBlog helpers', () => {
  test('normalizes, deduplicates, excludes owner, and bounds collaborator IDs', () => {
    const many = [
      'alice',
      'bob',
      'bob',
      'invalid id!',
      'carol',
      'u4',
      'u5',
      'u6',
      'u7',
      'u8',
      'u9',
      'u10',
      'u11',
      'u12',
    ];
    const result = normalizeCollaboratorIds(many, 'alice');
    expect(result).not.toContain('alice');
    expect(result).not.toContain('invalid id!');
    expect(result).toHaveLength(MAX_BLOG_COLLABORATORS);
    expect(result.slice(0, 3)).toEqual(['bob', 'carol', 'u4']);
  });

  test('filters unknown users when knownUserIds set is supplied', () => {
    const known = new Set(['bob', 'carol']);
    expect(normalizeCollaboratorIds(['bob', 'ghost', 'carol'], 'alice', known)).toEqual(['bob', 'carol']);
  });

  test('resolves unique authUids for collaborators', () => {
    const uids = resolveCollaboratorUids(['bob', 'carol', 'missing'], {
      bob: { authUid: 'uid_bob_1', authUids: ['uid_bob_1', 'uid_bob_2'] },
      carol: { authUid: 'uid_carol_1' },
    });
    expect(uids).toEqual(['uid_bob_1', 'uid_bob_2', 'uid_carol_1']);
  });

  test('enforces collaborative edit vs collaborator management permissions', () => {
    const collabBlog = {
      id: 'blog_1',
      u: 'alice',
      isCollaborative: true,
      collaborators: ['bob'],
      collaboratorUids: ['uid_bob'],
    };

    expect(getBlogAuthorsList(collabBlog)).toEqual(['alice', 'bob']);
    expect(getBlogCollaborators(collabBlog)).toEqual(['bob']);

    expect(isBlogCollaborator(collabBlog, 'alice', 'uid_alice')).toBe(false);
    expect(isBlogCollaborator(collabBlog, 'bob', 'uid_bob')).toBe(true);
    expect(isBlogCollaborator(collabBlog, 'eve', 'uid_eve')).toBe(false);

    expect(canEditBlog(collabBlog, 'alice', 'uid_alice', false)).toBe(true);
    expect(canEditBlog(collabBlog, 'bob', 'uid_bob', false)).toBe(true);
    expect(canEditBlog(collabBlog, 'eve', 'uid_eve', false)).toBe(false);
    expect(canEditBlog(collabBlog, 'eve', 'uid_eve', true)).toBe(true);

    expect(canManageBlogCollaborators(collabBlog, 'alice', false)).toBe(true);
    expect(canManageBlogCollaborators(collabBlog, 'bob', false)).toBe(false);
    expect(canManageBlogCollaborators(collabBlog, 'eve', true)).toBe(true);
  });

  test('ignores collaborators when isCollaborative is false', () => {
    const soloBlog = {
      id: 'blog_2',
      u: 'alice',
      isCollaborative: false,
      collaborators: ['bob'],
      collaboratorUids: ['uid_bob'],
    };
    expect(getBlogCollaborators(soloBlog)).toEqual([]);
    expect(canEditBlog(soloBlog, 'bob', 'uid_bob', false)).toBe(false);
    expect(canEditBlog(soloBlog, 'alice', 'uid_alice', false)).toBe(true);
  });

  test('detects remote co-author updates accurately', () => {
    const openedAt = 1000;
    expect(
      hasRemoteBlogUpdate(
        { isCollaborative: true, editedAt: 2000, lastEditedBy: 'bob' },
        openedAt,
        'alice'
      )
    ).toBe(true);
    expect(
      hasRemoteBlogUpdate(
        { isCollaborative: true, editedAt: 2000, lastEditedBy: 'alice' },
        openedAt,
        'alice'
      )
    ).toBe(false);
    expect(
      hasRemoteBlogUpdate(
        { isCollaborative: true, editedAt: 900, lastEditedBy: 'bob' },
        openedAt,
        'alice'
      )
    ).toBe(false);
  });
});
