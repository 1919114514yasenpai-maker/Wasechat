export function normalizeMcpServerUrl(raw?: string | null): string {
  const cleaned = String(raw || '').trim().replace(/\/+$/, '');
  if (!cleaned) {
    if (typeof window !== 'undefined' && window.location?.origin) {
      return `${window.location.origin}/api/mcp`;
    }
    return '/api/mcp';
  }
  if (/^https?:\/\//i.test(cleaned)) {
    try {
      const parsed = new URL(cleaned);
      if (parsed.pathname === '' || parsed.pathname === '/') {
        return `${parsed.origin}/mcp`;
      }
      return cleaned;
    } catch {
      return '/api/mcp';
    }
  }
  return cleaned.startsWith('/') ? cleaned : `/${cleaned}`;
}

export function getMcpEndpointUrl(): string {
  return normalizeMcpServerUrl(import.meta.env?.VITE_MCP_SERVER_URL);
}

export function buildMcpClientConfigJson(endpointUrl: string, bearerPlaceholder = '<YOUR_FIREBASE_ID_TOKEN_OR_MCP_ACCESS_TOKEN>'): string {
  return JSON.stringify(
    {
      mcpServers: {
        wasechat: {
          type: 'streamable-http',
          url: endpointUrl,
          headers: {
            Authorization: `Bearer ${bearerPlaceholder}`,
          },
        },
      },
    },
    null,
    2
  );
}
