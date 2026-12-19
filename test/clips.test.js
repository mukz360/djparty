import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/index.js';

test('http: film clips upload, list, range requests and delete', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cdj-clips-'));
  const app = createApp({ dataDir: dir, port: 0 });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  try {
    const login = await fetch(`${base}/api/dj/login`, { method: 'POST', body: JSON.stringify({ pin: app.store.settings.pin }) });
    const dj = login.headers.get('set-cookie').split(';')[0];
    const body = Buffer.alloc(1000, 7);
    assert.equal((await fetch(`${base}/api/dj/clips?name=x.mp4`, { method: 'POST', body })).status, 401);
    const bad = await (await fetch(`${base}/api/dj/clips?name=evil.sh`, { method: 'POST', headers: { cookie: dj }, body })).json();
    assert.equal(bad.ok, false);
    const up = await (await fetch(`${base}/api/dj/clips?name=${encodeURIComponent('../02 dogs.mp4')}`, { method: 'POST', headers: { cookie: dj }, body })).json();
    assert.equal(up.ok, true);
    assert.equal(up.name, '02 dogs.mp4');
    assert.ok(fs.existsSync(path.join(dir, 'clips', '02 dogs.mp4')));
    await fetch(`${base}/api/dj/clips?name=01.webm`, { method: 'POST', headers: { cookie: dj }, body });
    const list = await (await fetch(`${base}/api/clips`)).json();
    assert.deepEqual(list.clips.map((c) => c.name), ['01.webm', '02 dogs.mp4']);
    const part = await fetch(`${base}${list.clips[1].url}`, { headers: { range: 'bytes=10-19' } });
    assert.equal(part.status, 206);
    assert.equal(part.headers.get('content-range'), 'bytes 10-19/1000');
    assert.equal((await part.arrayBuffer()).byteLength, 10);
    assert.equal((await fetch(`${base}/clips/..%2Fstate.json`)).status, 404);
    const del = await (await fetch(`${base}/api/dj/clips/delete`, { method: 'POST', headers: { cookie: dj }, body: JSON.stringify({ name: '01.webm' }) })).json();
    assert.equal(del.clips.length, 1);
  } finally {
    app.close();
  }
});
