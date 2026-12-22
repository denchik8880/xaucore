import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import handler from '../api/owner.js';
import { makeOwnerToken, OWNER_COOKIE } from '../api/_lib/owner.js';

test('only a current signed owner session gets glass settings, never a cacheable reply', async () => {
  const before = process.env.OWNER_KEY;
  process.env.OWNER_KEY = randomUUID();
  async function get(cookie = '') {
    const headers = {};
    const res = {
      setHeader(name, value) { headers[name] = value; },
      status(code) { assert.equal(code, 200); return this; },
      json(body) { this.body = body; }
    };
    await handler({ method: 'GET', headers: { host: 'localhost', cookie } }, res);
    assert.equal(headers['Cache-Control'], 'no-store');
    assert.equal(headers.Vary, 'Cookie');
    return res.body;
  }
  try {
    const guest = { configured: true, isOwner: false };
    assert.deepEqual(await get(), guest);
    assert.deepEqual(await get(OWNER_COOKIE + '=false'), guest);
    const cookie = OWNER_COOKIE + '=' + makeOwnerToken();
    const owner = await get(cookie);
    assert.equal(owner.isOwner, true);
    assert.deepEqual(owner.preview, { revision: 1, blur: .4, frost: 0, veil: .85, tint: .5 });
    process.env.OWNER_KEY = randomUUID();
    assert.deepEqual(await get(cookie), guest);
    assert.deepEqual(await get(), guest);
  } finally {
    if (before === undefined) delete process.env.OWNER_KEY;
    else process.env.OWNER_KEY = before;
  }
});
