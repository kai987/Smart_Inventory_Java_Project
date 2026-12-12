import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import test from 'node:test';

const load = createRequire(import.meta.url);
const fromWrangler = createRequire(load.resolve('wrangler'));
const fromSDK = createRequire(fromWrangler.resolve('cloudflare'));
const fromFetch = createRequire(fromSDK.resolve('node-fetch'));

test('the Cloudflare SDK loads the npm punycode package for international domain names', () => {
  // The old parser emitted DEP0040 on Node 22.13, but not on our Node 24 CI.
  // Follow the actual SDK resolution, not another copy installed for ESLint.
  const { Request } = fromSDK('node-fetch');
  const fromURL = createRequire(fromFetch.resolve('whatwg-url'));
  const fromTR46 = createRequire(fromURL.resolve('tr46'));
  assert.ok(load.cache[fromTR46.resolve('punycode/')], 'Expected the npm codec to be loaded');

  const address = 'https://例え.テスト/商品?q=hello world';
  const expected = new URL(address).href;
  const { URL: FallbackURL } = fromFetch('whatwg-url');
  assert.equal(new Request(address).url, expected);
  assert.equal(new FallbackURL(address).href, expected);
});

test('the SDK fetch client follows relative redirects without changing encoded parameters', async (t) => {
  const fetch = fromSDK('node-fetch');
  const target = '/products?q=%E5%95%86%E5%93%81&name=a%2Fb';
  const server = createServer((req, res) => {
    if (req.url === '/start') res.writeHead(302, { Location: target });
    res.end(req.url);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const origin = 'http://127.0.0.1:' + server.address().port;
  const response = await fetch(origin + '/start', { signal: AbortSignal.timeout(5000) });
  assert.equal(response.url, origin + target);
  assert.equal(await response.text(), target);
});
