import crypto from 'node:crypto';

const FIREBASE_APP_ID = process.env.FIREBASE_APP_ID || 'c_68da442d1d346823_migration_html-842';
const APPLY = process.argv.includes('--apply');
const SECRET_KEYS = ['pass', 'secretQuestion', 'secretAnswer', 'masterKey'];
const PRIVATE_KEYS = ['email', 'pushSubscription', 'passkeys', 'lastReadTimes', 'mutedRooms'];

function parseServiceAccount() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!raw) {
    throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON environment variable is required.');
  }
  const json = JSON.parse(raw);
  if (!json.project_id || !json.client_email || !json.private_key) {
    throw new Error('Invalid FIREBASE_SERVICE_ACCOUNT_JSON.');
  }
  return {
    projectId: json.project_id,
    clientEmail: json.client_email,
    privateKey: String(json.private_key).replace(/\\n/g, '\n'),
  };
}

function base64Url(input) {
  return Buffer.from(input).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function getAccessToken(sa) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64Url(
    JSON.stringify({
      iss: sa.clientEmail,
      scope: 'https://www.googleapis.com/auth/datastore',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })
  );
  const unsigned = `${header}.${claim}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsigned);
  const sig = signer.sign(sa.privateKey);
  const jwt = `${unsigned}.${base64Url(sig)}`;
  const resp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  });
  if (!resp.ok) {
    throw new Error(`Failed to obtain access token (${resp.status})`);
  }
  const data = await resp.json();
  return data.access_token;
}

function decodeValue(val) {
  if (!val || typeof val !== 'object') return undefined;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) return (val.arrayValue.values || []).map(decodeValue);
  if ('mapValue' in val) {
    const out = {};
    for (const [k, v] of Object.entries(val.mapValue.fields || {})) out[k] = decodeValue(v);
    return out;
  }
  return undefined;
}

function encodeValue(val) {
  if (val === null) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) return { arrayValue: { values: val.map(encodeValue) } };
  if (typeof val === 'object') {
    const fields = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) fields[k] = encodeValue(v);
    }
    return { mapValue: { fields } };
  }
  return { nullValue: null };
}

function docBaseUrl(projectId, col, docId) {
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/artifacts/${encodeURIComponent(FIREBASE_APP_ID)}/public/data/${encodeURIComponent(col)}/${encodeURIComponent(docId)}`;
}

async function getDoc(projectId, token, col, docId) {
  const resp = await fetch(docBaseUrl(projectId, col, docId), {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (resp.status === 404) return null;
  if (!resp.ok) throw new Error(`GET ${col}/${docId} failed (${resp.status})`);
  const json = await resp.json();
  const out = {};
  for (const [k, v] of Object.entries(json.fields || {})) out[k] = decodeValue(v);
  return out;
}

async function patchDoc(projectId, token, col, docId, fields, deletePaths = []) {
  const encoded = {};
  const mask = new Set(deletePaths);
  for (const [k, v] of Object.entries(fields)) {
    if (v !== undefined) {
      encoded[k] = encodeValue(v);
      mask.add(k);
    }
  }
  const qs = Array.from(mask)
    .map((p) => `updateMask.fieldPaths=${encodeURIComponent(p)}`)
    .join('&');
  const url = `${docBaseUrl(projectId, col, docId)}${qs ? `?${qs}` : ''}`;
  const resp = await fetch(url, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ fields: encoded }),
  });
  if (!resp.ok) throw new Error(`PATCH ${col}/${docId} failed (${resp.status})`);
}

async function main() {
  const sa = parseServiceAccount();
  const token = await getAccessToken(sa);
  let pageToken = '';
  let scanned = 0;
  let affected = 0;
  let migrated = 0;
  let exposedSecretsCount = 0;

  do {
    const qs = new URLSearchParams({ pageSize: '200' });
    if (pageToken) qs.set('pageToken', pageToken);
    const listUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(sa.projectId)}/databases/(default)/documents/artifacts/${encodeURIComponent(FIREBASE_APP_ID)}/public/data/users?${qs.toString()}`;
    const resp = await fetch(listUrl, { headers: { Authorization: `Bearer ${token}` } });
    if (!resp.ok) throw new Error(`LIST users failed (${resp.status})`);
    const json = await resp.json();
    const docs = Array.isArray(json.documents) ? json.documents : [];
    for (const rawDoc of docs) {
      scanned += 1;
      const userId = String(rawDoc.name || '').split('/').pop() || '';
      const data = {};
      for (const [k, v] of Object.entries(rawDoc.fields || {})) data[k] = decodeValue(v);

      const deletePaths = [...SECRET_KEYS, ...PRIVATE_KEYS].filter((k) => data[k] !== undefined);
      if (deletePaths.length === 0) continue;
      affected += 1;
      if (SECRET_KEYS.some((k) => typeof data[k] === 'string' && data[k].length > 0)) {
        exposedSecretsCount += 1;
      }
      console.log(`[${APPLY ? 'MIGRATE' : 'DRY-RUN'}] ${userId}: ${deletePaths.join(', ')}`);
      if (!APPLY) continue;

      const [existingPriv, existingSec] = await Promise.all([
        getDoc(sa.projectId, token, 'users_private', userId),
        getDoc(sa.projectId, token, 'users_secrets', userId),
      ]);

      const secPatch = {};
      for (const k of SECRET_KEYS) {
        if (typeof data[k] === 'string' && data[k] && !existingSec?.[k]) secPatch[k] = data[k];
      }
      if (Object.keys(secPatch).length > 0) {
        await patchDoc(sa.projectId, token, 'users_secrets', userId, secPatch);
      }

      const privPatch = { id: userId, updatedAt: Date.now() };
      if (typeof data.email === 'string' && data.email.trim() && !existingPriv?.email) {
        privPatch.email = data.email.trim();
      }
      const pubPromo = {};
      if (data.pushSubscription && typeof data.pushSubscription === 'object') {
        if (typeof data.pushSubscription.e2eePubKey === 'string' && !data.e2eePubKey) {
          pubPromo.e2eePubKey = data.pushSubscription.e2eePubKey.trim();
        }
        if (!existingPriv?.pushSubscription) {
          const clean = { ...data.pushSubscription };
          delete clean.e2eePubKey;
          delete clean.e2eePubHistory;
          delete clean.e2eeUpdatedAt;
          if (Object.keys(clean).length > 0) privPatch.pushSubscription = clean;
        }
      }
      if (Array.isArray(data.passkeys) && (!existingPriv?.passkeys || existingPriv.passkeys.length === 0)) {
        privPatch.passkeys = data.passkeys.slice(0, 10);
      }
      if (data.lastReadTimes && typeof data.lastReadTimes === 'object') {
        privPatch.lastReadTimes = { ...data.lastReadTimes, ...(existingPriv?.lastReadTimes || {}) };
      }
      if (data.mutedRooms && typeof data.mutedRooms === 'object') {
        privPatch.mutedRooms = { ...data.mutedRooms, ...(existingPriv?.mutedRooms || {}) };
      }
      if (Object.keys(privPatch).length > 2) {
        await patchDoc(sa.projectId, token, 'users_private', userId, privPatch);
      }
      await patchDoc(sa.projectId, token, 'users', userId, pubPromo, deletePaths);
      migrated += 1;
    }
    pageToken = json.nextPageToken || '';
  } while (pageToken);

  console.log(
    JSON.stringify({ mode: APPLY ? 'apply' : 'dry-run', scanned, affected, exposedSecretsCount, migrated }, null, 2)
  );
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
