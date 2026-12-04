export interface GithubBugIssuePayload {
  bugId: string;
  reporter: string;
  description: string;
  hasImage: boolean;
  createdAt: number;
}

export interface GithubBugIssueResult {
  ok: boolean;
  status: number;
  created: boolean;
  configured: boolean;
  missingToken?: boolean;
  missingRepo?: boolean;
  issueUrl?: string;
  issueNumber?: number;
  error?: string;
  isHtmlFallback?: boolean;
  isWorkerNotUpdated?: boolean;
}

const DEFAULT_CLOUDFLARE_WORKER_BASE = 'https://wasechat-video.1919114514yasenpai.workers.dev';

function normalizeWorkerIssueEndpoint(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    const isLocal = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
    if (parsed.protocol !== 'https:' && !isLocal) return null;
    return `${parsed.origin}/github-bug-issue`;
  } catch {
    return null;
  }
}

function resolveGithubIssueEndpoints(): { endpoints: string[]; isStaticFirebaseHosting: boolean } {
  const envUrl = String(import.meta.env?.VITE_CLOUDFLARE_VIDEO_URL || '').trim();
  const configuredWorker = envUrl ? normalizeWorkerIssueEndpoint(envUrl) : null;
  const workerEndpoint = configuredWorker || `${DEFAULT_CLOUDFLARE_WORKER_BASE}/github-bug-issue`;

  const host = typeof window !== 'undefined' ? window.location.hostname.toLowerCase() : '';
  const isStaticFirebaseHosting =
    host.endsWith('.web.app') || host.endsWith('.firebaseapp.com');

  if (isStaticFirebaseHosting) {
    return { endpoints: [workerEndpoint], isStaticFirebaseHosting: true };
  }
  return {
    endpoints: Array.from(new Set(['/api/github-bug-issue', workerEndpoint])),
    isStaticFirebaseHosting: false,
  };
}

export async function submitGithubBugIssue(
  idToken: string,
  payload: GithubBugIssuePayload,
  timeoutMs = 12000
): Promise<GithubBugIssueResult> {
  const { endpoints } = resolveGithubIssueEndpoints();
  let lastResult: GithubBugIssueResult = {
    ok: false,
    status: 0,
    created: false,
    configured: true,
    error: 'Issue作成サーバーに接続できませんでした',
  };

  for (let i = 0; i < endpoints.length; i += 1) {
    const endpoint = endpoints[i];
    const hasNext = i < endpoints.length - 1;
    try {
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify(payload),
        signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(timeoutMs) : undefined,
      });

      const ct = resp.headers.get('content-type') || '';
      if (!ct.includes('application/json')) {
        lastResult = {
          ok: false,
          status: resp.status,
          created: false,
          configured: true,
          isHtmlFallback: true,
          error: 'APIサーバーに接続できません',
        };
        if (hasNext) continue;
        return lastResult;
      }

      const data: any = await resp.json().catch(() => ({}));
      const isWorkerRouteMissing =
        resp.status === 404 &&
        endpoint.includes('.workers.dev') &&
        data?.error === 'Not found';

      if (data?.configured === false) {
        lastResult = {
          ok: false,
          status: resp.status,
          created: false,
          configured: false,
          missingToken: Boolean(data?.missingToken),
          missingRepo: Boolean(data?.missingRepo),
        };
        if (hasNext) continue;
        return lastResult;
      }

      if (resp.ok && data?.created && typeof data?.issueUrl === 'string' && data.issueUrl) {
        return {
          ok: true,
          status: resp.status,
          created: true,
          configured: true,
          issueUrl: data.issueUrl,
          issueNumber: typeof data.issueNumber === 'number' ? data.issueNumber : undefined,
        };
      }

      lastResult = {
        ok: false,
        status: resp.status,
        created: false,
        configured: true,
        isWorkerNotUpdated: isWorkerRouteMissing,
        error: typeof data?.error === 'string' ? data.error : `GitHub Issueの作成に失敗しました (HTTP ${resp.status})`,
      };

      // Retry next endpoint only on local/server unavailability, not on 400/401/403/429 validation/auth errors
      if (hasNext && (resp.status === 404 || resp.status >= 500)) {
        continue;
      }
      return lastResult;
    } catch (err: any) {
      lastResult = {
        ok: false,
        status: 0,
        created: false,
        configured: true,
        error: err?.message || '通信エラーが発生しました',
      };
      if (hasNext) continue;
      return lastResult;
    }
  }

  return lastResult;
}
