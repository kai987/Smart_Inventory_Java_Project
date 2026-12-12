import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import lock from '../package-lock.json' with { type: 'json' };

const load = createRequire(import.meta.url);
const fromWrangler = createRequire(load.resolve('wrangler'));

test('the formdata-node override only applies to the reviewed Cloudflare SDK', () => {
  const packages = Object.entries(lock.packages);
  const consumers = packages.filter(([, pkg]) => pkg.dependencies?.['formdata-node']);
  assert.deepEqual(consumers.map(([path, pkg]) => [path, pkg.version, pkg.dependencies['formdata-node']]),
    [['node_modules/cloudflare', '5.2.0', '^4.3.2']]);
  assert.equal(lock.packages['node_modules/formdata-node'].version, '6.0.3');
  assert.ok(!packages.some(([path]) => path.endsWith('/node-domexception')));
});

async function checkUpload(uploads, web) {
  const bytes = Buffer.from([0, 1, 128, 255]);
  const file = await uploads.toFile(bytes, 'sample.bin', { type: 'application/octet-stream' });
  const { body, headers } = await uploads.multipartFormRequestOptions({ body: { file, name: '商品' } });
  assert.equal(body.body instanceof FormData, web);
  const form = web ? body.body : await new Response(body.body, { headers }).formData();
  assert.equal(form.get('name'), '商品');
  const received = form.get('file');
  assert.equal(received.name, 'sample.bin');
  assert.equal(received.type, 'application/octet-stream');
  assert.deepEqual(Buffer.from(await received.arrayBuffer()), bytes);
}

test('Wrangler uses native FormData and the SDK fallback still encodes multipart files', async () => {
  // Wrangler selects the web shim in CommonJS. The independent ESM entry
  // selects the Node shim, which exercises the overridden package directly.
  load('wrangler');
  await checkUpload(fromWrangler('cloudflare/uploads'), true);
  await checkUpload(await import('cloudflare/uploads'), false);
});

test('a changed file still rejects with the native NotReadableError', async (t) => {
  const fromSDK = createRequire(fromWrangler.resolve('cloudflare'));
  const { fileFromPath } = fromSDK('formdata-node/file-from-path');
  const dir = mkdtempSync(join(tmpdir(), 'inventory-formdata-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, 'sample.txt');
  writeFileSync(path, 'original');
  const file = await fileFromPath(path);
  assert.equal(await file.text(), 'original');
  writeFileSync(path, 'modified');
  // Ensure a distinct timestamp even on coarse filesystems.
  const later = new Date(file.lastModified + 5000);
  utimesSync(path, later, later);
  await assert.rejects(file.text(), (error) =>
    error instanceof DOMException && error.name === 'NotReadableError');
});
