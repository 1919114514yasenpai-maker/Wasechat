export const MAX_BLOG_COLLABORATORS = 10;
export const MAX_BLOG_COLLABORATOR_UIDS = 20;

const USER_ID_RE = /^[a-zA-Z0-9_-]{1,48}$/;

export interface CollaborativeBlogLike {
  id?: string;
  u?: string;
  time?: number;
  editedAt?: number;
  lastEditedBy?: string | null;
  isCollaborative?: boolean;
  collaborators?: unknown;
  collaboratorUids?: unknown;
}

export function normalizeCollaboratorIds(
  rawIds: unknown,
  ownerId?: string | null,
  knownUserIds?: ReadonlySet<string> | null
): string[] {
  if (!Array.isArray(rawIds)) return [];
  const owner = typeof ownerId === 'string' ? ownerId.trim() : '';
  const seen = new Set<string>();
  const out: string[] = [];

  for (const raw of rawIds) {
    if (typeof raw !== 'string') continue;
    const id = raw.trim();
    if (!id || id === owner) continue;
    if (!USER_ID_RE.test(id)) continue;
    if (knownUserIds && !knownUserIds.has(id)) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= MAX_BLOG_COLLABORATORS) break;
  }

  return out;
}

export function resolveCollaboratorUids(
  collaboratorIds: readonly string[],
  dbUsers: Record<string, { authUid?: unknown; authUids?: unknown } | undefined> | null | undefined
): string[] {
  if (!dbUsers || !Array.isArray(collaboratorIds) || collaboratorIds.length === 0) return [];
  const seen = new Set<string>();
  const out: string[] = [];

  const pushUid = (val: unknown) => {
    if (typeof val !== 'string') return;
    const uid = val.trim();
    if (!uid || uid.length > 128 || seen.has(uid)) return;
    seen.add(uid);
    out.push(uid);
  };

  for (const id of collaboratorIds) {
    const u = dbUsers[id];
    if (!u) continue;
    pushUid(u.authUid);
    if (Array.isArray(u.authUids)) {
      for (const extraUid of u.authUids) {
        pushUid(extraUid);
        if (out.length >= MAX_BLOG_COLLABORATOR_UIDS) return out;
      }
    }
    if (out.length >= MAX_BLOG_COLLABORATOR_UIDS) return out;
  }

  return out;
}

export function getBlogCollaborators(blog: CollaborativeBlogLike | null | undefined): string[] {
  if (!blog || blog.isCollaborative !== true) return [];
  return normalizeCollaboratorIds(blog.collaborators, blog.u);
}

export function getBlogAuthorsList(blog: CollaborativeBlogLike | null | undefined): string[] {
  if (!blog || typeof blog.u !== 'string' || !blog.u.trim()) return [];
  const owner = blog.u.trim();
  const collabs = getBlogCollaborators(blog);
  return [owner, ...collabs];
}

export function isBlogCollaborator(
  blog: CollaborativeBlogLike | null | undefined,
  userId?: string | null,
  authUid?: string | null
): boolean {
  if (!blog || blog.isCollaborative !== true) return false;
  if (typeof userId === 'string' && userId.trim()) {
    if (userId.trim() === blog.u) return false;
    const collabs = getBlogCollaborators(blog);
    if (collabs.includes(userId.trim())) return true;
  }
  if (typeof authUid === 'string' && authUid.trim() && Array.isArray(blog.collaboratorUids)) {
    return blog.collaboratorUids.includes(authUid.trim());
  }
  return false;
}

export function canEditBlog(
  blog: CollaborativeBlogLike | null | undefined,
  userId?: string | null,
  authUid?: string | null,
  isAdmin = false
): boolean {
  if (!blog) return false;
  if (isAdmin) return true;
  if (typeof userId === 'string' && userId.trim() && blog.u === userId.trim()) return true;
  return isBlogCollaborator(blog, userId, authUid);
}

export function canManageBlogCollaborators(
  blog: CollaborativeBlogLike | null | undefined,
  userId?: string | null,
  isAdmin = false
): boolean {
  if (!blog) return false;
  if (isAdmin) return true;
  return Boolean(typeof userId === 'string' && userId.trim() && blog.u === userId.trim());
}

export function hasRemoteBlogUpdate(
  liveBlog: CollaborativeBlogLike | null | undefined,
  openedAtOrEditedAt: number,
  currentUserId?: string | null
): boolean {
  if (!liveBlog || liveBlog.isCollaborative !== true) return false;
  const remoteEditedAt = typeof liveBlog.editedAt === 'number' ? liveBlog.editedAt : 0;
  if (remoteEditedAt <= openedAtOrEditedAt) return false;
  if (liveBlog.lastEditedBy && currentUserId && liveBlog.lastEditedBy === currentUserId) {
    return false;
  }
  return true;
}
