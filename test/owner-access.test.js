import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { ownerAccess } from '../server/owner-access.js';

test('owner links are one-use and sessions require the configured origin', async () => {
  let access;
  const server = createServer((req, res) => void access.handle(req, res, new URL(req.url, 'http://localhost').pathname, () => ({ private: true }), () => 'ok'));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  access = ownerAccess({ publicUrl: origin });
  try {
    const key = new URL(access.issue()).hash.slice(1);
    const post = (path, body, from = origin, cookie = '') => fetch(origin + '/owner/api/' + path, { method: 'POST', headers: { origin: from, 'content-type': 'application/json', cookie }, body: JSON.stringify(body) });
    assert.equal((await fetch(origin + '/owner/api/data')).status, 401);
    assert.equal((await post('session', { token: key }, 'https://other.example')).status, 403);
    const signed = await post('session', { token: key });
    assert.equal(signed.status, 200);
    const cookie = signed.headers.get('set-cookie').split(';')[0];
    assert.match(signed.headers.get('set-cookie'), /HttpOnly/);
    assert.equal((await post('session', { token: key })).status, 401);
    assert.equal((await fetch(origin + '/owner/api/data', { headers: { cookie } })).status, 200);
    assert.equal((await post('command', { command: '/help' }, origin, cookie)).status, 200);
    assert.equal((await post('logout', {}, origin, cookie)).status, 200);
    assert.equal((await fetch(origin + '/owner/api/data', { headers: { cookie } })).status, 401);
  } finally { await new Promise(resolve => server.close(resolve)); }
});
