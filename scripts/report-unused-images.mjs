import { lstat, readFile, readdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { pathToFileURL } from 'node:url'

const imageName = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.(?:png|jpg|webp)$/
const grace = 7 * 24 * 60 * 60 * 1000

// Offline, read-only. A file absent from the current catalog can still be
// referenced by an order, an in-flight upload, or an older backup.
export async function reportUnusedImages(root, databasePath, now = Date.now()) {
  const referenced = new Set()
  const remember = url => {
    if (url == null || url === '') return
    if (!url.startsWith('/api/product-images/') || !imageName.test(url.slice('/api/product-images/'.length))) {
      throw new Error('Unexpected stored image reference. Check the snapshot before proceeding.')
    }
    referenced.add(url.slice('/api/product-images/'.length))
  }
  if (databasePath) {
    const db = new DatabaseSync(databasePath, { readOnly: true })
    try {
      for (const row of db.prepare('SELECT image_url AS url FROM products UNION SELECT product_image_url FROM order_items').iterate()) {
        remember(row.url)
      }
    } finally { db.close() }
  } else {
    for (const file of ['products.csv', 'orders.csv']) {
      const csv = await readFile(join(root, file), 'utf8')
      for (const match of csv.matchAll(/\/api\/product-images\/[^,|\r\n]+/g)) remember(match[0])
    }
  }
  const directory = databasePath ? join(root, 'product-images') : join(root, 'uploads', 'product-images')
  const candidates = []
  let recent = 0
  let bytes = 0
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (!entry.isFile() || !imageName.test(entry.name) || referenced.has(entry.name)) continue
    const stat = await lstat(join(directory, entry.name))
    if (!stat.isFile()) continue
    if (now - stat.mtimeMs < grace) { recent++; continue }
    candidates.push(entry.name)
    bytes += stat.size
  }
  return { reportOnly: true, recent, bytes, candidates: candidates.sort() }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [root, db, ...extra] = process.argv.slice(2)
  if (!root || extra.length) throw new Error('Usage: node scripts/report-unused-images.mjs <runtime-data> OR <R2-export-root> <D1-snapshot.sqlite>')
  console.log(JSON.stringify(await reportUnusedImages(resolve(root), db && resolve(db)), null, 2))
}
