'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { createServer } = require('../server');

test('the site can be installed: manifest, icons and page link', async () => {
  const { server, io } = createServer({ port: 0 });
  await new Promise((r) => server.listen(0, r));
  const url = `http://localhost:${server.address().port}`;
  try {
    const page = await (await fetch(`${url}/`)).text();
    const href = /<link rel="manifest" href="([^"]+)">/.exec(page);
    assert.ok(href, 'the page links the manifest');

    const res = await fetch(url + href[1]);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /^application\/manifest\+json/);
    const manifest = await res.json();
    assert.equal(manifest.display, 'standalone');
    assert.equal(manifest.start_url, '/');

    for (const size of ['192x192', '512x512']) {
      assert.ok(manifest.icons.some((i) => i.sizes === size && i.purpose === 'any'), `has a ${size} icon`);
    }
    for (const icon of manifest.icons) {
      const r = await fetch(url + icon.src);
      assert.equal(r.status, 200, icon.src);
      assert.equal(r.headers.get('content-type'), 'image/png');
      const png = Buffer.from(await r.arrayBuffer());
      assert.equal(png.toString('latin1', 1, 4), 'PNG');
      assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, icon.sizes); // from the PNG header
    }
  } finally {
    io.close();
    server.close();
  }
});
