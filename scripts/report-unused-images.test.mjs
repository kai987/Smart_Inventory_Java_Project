import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, writeFile, readdir, symlink, utimes } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { reportUnusedImages } from './report-unused-images.mjs'

test('CSV and SQLite scans preserve order snapshots, active images, fresh uploads and unknown files', async t => {
  const root = await mkdtemp(join(tmpdir(), 'inventory-image-report-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const bucket = join(root, 'uploads')
  const images = join(bucket, 'product-images')
  await mkdir(images, { recursive: true })
  const names = [1, 2, 3, 4, 5].map(n => '12345678-1234-1234-1234-123456789ab' + n + '.png')
  for (const name of [...names.slice(0, 4), 'unknown.png']) {
    await writeFile(join(images, name), 'test')
    if (name !== names[3]) await utimes(join(images, name), 0, 0)
  }
  await symlink(names[2], join(images, names[4]))
  const [active, historical] = names.map(name => '/api/product-images/' + name)
  await writeFile(join(root, 'products.csv'), 'P001,Cup,5,1,1,,,other,' + active)
  await assert.rejects(reportUnusedImages(root), { code: 'ENOENT' })
  await writeFile(join(root, 'orders.csv'), 'O1,alice,P002:Kettle:8:1:1:::' + historical + '|P001:Cup:5:1:1')
  const snapshot = join(root, 'snapshot.sqlite')
  const db = new DatabaseSync(snapshot)
  db.exec('CREATE TABLE products(image_url TEXT); CREATE TABLE order_items(product_image_url TEXT)')
  db.prepare('INSERT INTO products VALUES (?)').run(active)
  db.prepare('INSERT INTO order_items VALUES (?)').run(historical)
  db.close()
  const expected = { reportOnly: true, recent: 1, bytes: 4, candidates: [names[2]] }
  assert.deepEqual(await reportUnusedImages(root), expected)
  assert.deepEqual(await reportUnusedImages(bucket, snapshot), expected)
  assert.equal((await readdir(images)).length, 6)
})
