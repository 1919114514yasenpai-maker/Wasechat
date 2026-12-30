import {
  DEFAULT_MCP_SERVER_NAME,
  MCP_PROMPTS,
  MCP_PROTOCOL_VERSIONS,
  MCP_RESOURCES,
  MCP_TOOLS,
  handleMcpHttpRequest,
  type McpRuntimeConfig,
} from '@/cloudflare-worker-mcp/src/mcp';
import { buildMcpClientConfigJson, normalizeMcpServerUrl } from './mcpConfig';

const BASE_CONFIG: McpRuntimeConfig = {
  appId: 'test-app',
  projectId: 'test-project',
  sa: {
    projectId: 'test-project',
    clientEmail: 'svc@test-project.iam.gserviceaccount.com',
    privateKeyPem: 'fake-pem',
  },
  getAccessToken: async () => 'mock-sa-token',
  mcpAccessToken: 'wasechat_secret_token_987654321',
  mcpServiceUserId: 'alice',
};

describe('wasechat-mcp-server MCP protocol & security', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  test('GET /health and GET /mcp behave according to Streamable HTTP', async () => {
    const healthRes = await handleMcpHttpRequest({
      method: 'GET',
      path: '/health',
      headers: {},
      rawBody: '',
      config: BASE_CONFIG,
    });
    expect(healthRes.status).toBe(200);
    expect((healthRes.body as any).service).toBe(DEFAULT_MCP_SERVER_NAME);
    expect((healthRes.body as any).toolsCount).toBe(MCP_TOOLS.length);

    const sseGetRes = await handleMcpHttpRequest({
      method: 'GET',
      path: '/mcp',
      headers: {},
      rawBody: '',
      config: BASE_CONFIG,
    });
    expect(sseGetRes.status).toBe(405);
    expect(sseGetRes.headers['Allow']).toBe('POST, OPTIONS');
  });

  test('initialize, notifications/initialized, tools/list, resources/list, prompts/list, and prompts/get work', async () => {
    const initRes = await handleMcpHttpRequest({
      method: 'POST',
      path: '/mcp',
      headers: {},
      rawBody: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: '2025-03-26' },
      }),
      config: BASE_CONFIG,
    });
    expect(initRes.status).toBe(200);
    expect(initRes.headers['Mcp-Session-Id']).toMatch(/^mcp_/);
    const initBody = initRes.body as any;
    expect(initBody.result.protocolVersion).toBe(MCP_PROTOCOL_VERSIONS[0]);
    expect(initBody.result.serverInfo.name).toBe('wasechat-mcp-server');

    const notifyRes = await handleMcpHttpRequest({
      method: 'POST',
      path: '/mcp',
      headers: { sessionId: initRes.headers['Mcp-Session-Id'] },
      rawBody: JSON.stringify({
        jsonrpc: '2.0',
        method: 'notifications/initialized',
      }),
      config: BASE_CONFIG,
    });
    expect(notifyRes.status).toBe(202);
    expect(notifyRes.body).toBeNull();

    const listRes = await handleMcpHttpRequest({
      method: 'POST',
      path: '/mcp',
      headers: {},
      rawBody: JSON.stringify([
        { jsonrpc: '2.0', id: 10, method: 'tools/list' },
        { jsonrpc: '2.0', id: 11, method: 'resources/list' },
        { jsonrpc: '2.0', id: 12, method: 'prompts/list' },
        {
          jsonrpc: '2.0',
          id: 13,
          method: 'prompts/get',
          params: { name: 'summarize-room', arguments: { roomId: 'public' } },
        },
        {
          jsonrpc: '2.0',
          id: 14,
          method: 'prompts/get',
          params: { name: 'draft-timeline-post', arguments: { topic: 'MCP連携' } },
        },
        {
          jsonrpc: '2.0',
          id: 15,
          method: 'resources/read',
          params: { uri: 'wasechat://about' },
        },
      ]),
      config: BASE_CONFIG,
    });
    expect(listRes.status).toBe(200);
    const batch = listRes.body as any[];
    expect(batch.find((r) => r.id === 10).result.tools).toHaveLength(MCP_TOOLS.length);
    expect(batch.find((r) => r.id === 11).result.resources).toHaveLength(MCP_RESOURCES.length);
    expect(batch.find((r) => r.id === 12).result.prompts).toHaveLength(MCP_PROMPTS.length);
    expect(batch.find((r) => r.id === 13).result.messages[0].content.text).toContain('public');
    expect(batch.find((r) => r.id === 14).result.messages[0].content.text).toContain('MCP連携');
    expect(batch.find((r) => r.id === 15).result.contents[0].text).toContain('wasechat-mcp-server');
  });

  test('unauthenticated callers cannot read Firestore tools or write messages, and invalid Bearer returns 401', async () => {
    const blockedTools = [
      { name: 'get_my_profile', arguments: {} },
      { name: 'list_rooms', arguments: {} },
      { name: 'list_room_messages', arguments: { roomId: 'public' } },
      { name: 'send_room_message', arguments: { roomId: 'public', text: 'hello' } },
      { name: 'list_timeline', arguments: {} },
      { name: 'post_timeline', arguments: { text: 'hello' } },
      { name: 'list_blogs', arguments: {} },
    ];

    for (const tool of blockedTools) {
      const res = await handleMcpHttpRequest({
        method: 'POST',
        path: '/mcp',
        headers: {},
        rawBody: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: tool,
        }),
        config: BASE_CONFIG,
      });
      expect(res.status).toBe(200);
      expect((res.body as any).error.code).toBe(-32001);
    }

    const badAuthRes = await handleMcpHttpRequest({
      method: 'POST',
      path: '/mcp',
      headers: { authorization: 'Bearer wrong-token' },
      rawBody: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }),
      config: BASE_CONFIG,
    });
    expect(badAuthRes.status).toBe(401);
    expect((badAuthRes.body as any).error.code).toBe(-32001);
  });

  test('authenticated tool calls enforce DM boundaries, mask E2EE messages, and validate lengths', async () => {
    const createdDocs: Array<{ url: string; body: any }> = [];
    global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/users/alice')) {
        return new Response(
          JSON.stringify({
            name: 'projects/test-project/databases/(default)/documents/artifacts/test-app/public/data/users/alice',
            fields: {
              name: { stringValue: 'Alice' },
              authUid: { stringValue: 'uid-alice' },
              coins: { integerValue: '120' },
            },
          }),
          { status: 200 }
        );
      }
      if (url.endsWith('/users/bob')) {
        return new Response(
          JSON.stringify({
            name: 'projects/test-project/databases/(default)/documents/artifacts/test-app/public/data/users/bob',
            fields: {
              name: { stringValue: 'Bob' },
              authUid: { stringValue: 'uid-bob' },
            },
          }),
          { status: 200 }
        );
      }
      if (url.endsWith('/bans/alice')) {
        return new Response('Not found', { status: 404 });
      }
      if (url.includes(':runQuery')) {
        return new Response(
          JSON.stringify([
            {
              document: {
                name: 'projects/test-project/databases/(default)/documents/artifacts/test-app/public/data/messages/m2',
                fields: {
                  u: { stringValue: 'bob' },
                  t: { stringValue: 'e2ee:v2:ciphertext_secret' },
                  time: { integerValue: '2000' },
                },
              },
            },
            {
              document: {
                name: 'projects/test-project/databases/(default)/documents/artifacts/test-app/public/data/messages/m1',
                fields: {
                  u: { stringValue: 'alice' },
                  t: { stringValue: 'こんにちは' },
                  time: { integerValue: '1000' },
                },
              },
            },
          ]),
          { status: 200 }
        );
      }
      if (init?.method === 'POST' && url.includes('/messages?documentId=')) {
        createdDocs.push({ url, body: JSON.parse(String(init.body || '{}')) });
        return new Response(JSON.stringify({ name: 'ok' }), { status: 200 });
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    const authHeaders = { authorization: `Bearer ${BASE_CONFIG.mcpAccessToken}` };

    const msgRes = await handleMcpHttpRequest({
      method: 'POST',
      path: '/mcp',
      headers: authHeaders,
      rawBody: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: 'list_room_messages', arguments: { roomId: 'dm_alice_bob', limit: 10 } },
      }),
      config: BASE_CONFIG,
    });
    const parsedMsgs = JSON.parse((msgRes.body as any).result.content[0].text);
    expect(parsedMsgs.messages).toHaveLength(2);
    expect(parsedMsgs.messages[0].text).toBe('こんにちは');
    expect(parsedMsgs.messages[1].text).toBe('[暗号化済み E2EE メッセージ]');
    expect(parsedMsgs.messages[1].isEncrypted).toBe(true);

    const outsiderDmRes = await handleMcpHttpRequest({
      method: 'POST',
      path: '/mcp',
      headers: authHeaders,
      rawBody: JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'list_room_messages', arguments: { roomId: 'dm_bob_carol' } },
      }),
      config: BASE_CONFIG,
    });
    expect((outsiderDmRes.body as any).error.message).toContain('アクセス権限');

    const emptyWriteRes = await handleMcpHttpRequest({
      method: 'POST',
      path: '/mcp',
      headers: authHeaders,
      rawBody: JSON.stringify({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'send_room_message', arguments: { roomId: 'public', text: '   ' } },
      }),
      config: BASE_CONFIG,
    });
    expect((emptyWriteRes.body as any).result.isError).toBe(true);

    const validWriteRes = await handleMcpHttpRequest({
      method: 'POST',
      path: '/mcp',
      headers: authHeaders,
      rawBody: JSON.stringify({
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: { name: 'send_room_message', arguments: { roomId: 'dm_alice_bob', text: 'MCP テスト' } },
      }),
      config: BASE_CONFIG,
    });
    const sentPayload = JSON.parse((validWriteRes.body as any).result.content[0].text);
    expect(sentPayload.sent).toBe(true);
    expect(sentPayload.sender).toBe('alice');
    expect(createdDocs).toHaveLength(1);
    expect(createdDocs[0].body.fields.t.stringValue).toBe('MCP テスト');

    const longPostRes = await handleMcpHttpRequest({
      method: 'POST',
      path: '/mcp',
      headers: authHeaders,
      rawBody: JSON.stringify({
        jsonrpc: '2.0',
        id: 5,
        method: 'tools/call',
        params: { name: 'post_timeline', arguments: { text: '' } },
      }),
      config: BASE_CONFIG,
    });
    expect((longPostRes.body as any).result.isError).toBe(true);
  });

  test('mcpConfig helpers normalize worker URLs and build safe client config JSON', () => {
    expect(normalizeMcpServerUrl('')).toBe('/api/mcp');
    expect(normalizeMcpServerUrl('https://wasechat-mcp-server.example.workers.dev')).toBe(
      'https://wasechat-mcp-server.example.workers.dev/mcp'
    );
    expect(normalizeMcpServerUrl('https://wasechat-mcp-server.example.workers.dev/mcp/')).toBe(
      'https://wasechat-mcp-server.example.workers.dev/mcp'
    );
    const json = JSON.parse(buildMcpClientConfigJson('https://wasechat-mcp-server.example.workers.dev/mcp'));
    expect(json.mcpServers.wasechat.type).toBe('streamable-http');
    expect(json.mcpServers.wasechat.url).toBe('https://wasechat-mcp-server.example.workers.dev/mcp');
    expect(json.mcpServers.wasechat.headers.Authorization).toContain('<YOUR_FIREBASE_ID_TOKEN_OR_MCP_ACCESS_TOKEN>');
  });
});
