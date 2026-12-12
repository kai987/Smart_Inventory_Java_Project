import { compare, hash } from 'bcryptjs';
import { ensureDatabase } from './database';
import { keyedOrderId, sameOrderIntent } from './order-idempotency';
import { getProductImage, requireStoredProductImage, uploadProductImage } from './product-images';
import { orderPagination, type OrderPagination } from './order-pagination';
import { maybeCleanupExpiredSessions } from './session-maintenance';
import {
  ApiFault,
  destroySession,
  empty,
  faultResponse,
  getSession,
  json,
  readJson,
  requireCsrf,
  requireUser,
  rotateAuthenticatedSession,
  withSession,
  type SessionContext,
  type UserRecord,
} from './http';
import {
  calculateOrder,
  LOW_STOCK_THRESHOLD,
  normalizeRequestedItems,
  normalizedProductNames,
  productErrors,
  productDetailErrors,
  productNameErrors,
  registrationErrors,
  stockErrors,
  type CalculatedOrder,
  type ProductRecord,
  type ProductCategory,
  type RequestedItem,
} from './domain';

type ProductRow = ProductRecord;

type OrderRow = {
  order_id: string;
  customer_name: string;
  total_price_yen: string;
  total_weight_kg: number;
  estimated_boxes: number;
  created_at: string;
};

type OrderItemRow = {
  order_id: string;
  product_id: string;
  product_name: string;
  product_name_ja: string | null;
  product_name_zh: string | null;
  product_image_url: string | null;
  unit_price_yen: string;
  unit_weight_kg: number;
  quantity: number;
  subtotal_yen: string;
  total_weight_kg: number;
};

function productResponse(product: ProductRow) {
  return {
    id: product.id,
    name: product.name,
    ...(product.name_ja ? { nameJa: product.name_ja } : {}),
    ...(product.name_zh ? { nameZh: product.name_zh } : {}),
    ...(product.category ? { category: product.category } : {}),
    ...(product.image_url ? { imageUrl: product.image_url } : {}),
    priceYen: product.price_yen,
    stock: product.stock,
    weightKg: product.weight_kg,
    available: product.stock > 0,
  };
}

function sessionResponse(response: Response, context: SessionContext): Response {
  return withSession(response, context);
}

async function productById(id: string): Promise<ProductRow | null> {
  const database = await ensureDatabase();
  return database.prepare(
    'SELECT id, name, name_ja, name_zh, category, image_url, price_yen, stock, weight_kg FROM products WHERE id = ?',
  ).bind(id).first<ProductRow>();
}

async function productsForOrder(items: RequestedItem[]): Promise<ProductRow[]> {
  const database = await ensureDatabase();
  const result = await database.prepare(
    `SELECT id, name, name_ja, name_zh, category, image_url, price_yen, stock, weight_kg
     FROM products WHERE id IN (SELECT value FROM json_each(?))`,
  ).bind(JSON.stringify(items.map((item) => item.productId))).all<ProductRow>();
  return result.results;
}

async function ordersResponse(whereSql = '', bindings: unknown[] = [], pagination: OrderPagination | null = null) {
  const database = await ensureDatabase();
  const direction = pagination?.sort === 'desc' ? 'DESC' : 'ASC';
  const [orders, count] = await Promise.all([database.prepare(
    `SELECT order_id, customer_name, total_price_yen, total_weight_kg, estimated_boxes, created_at
     FROM orders ${whereSql} ORDER BY created_at ${direction}, order_id ${direction}
     ${pagination ? 'LIMIT ? OFFSET ?' : ''}`,
  ).bind(...bindings, ...(pagination ? [pagination.size, (pagination.page - 1) * pagination.size] : [])).all<OrderRow>(),
  pagination ? database.prepare(`SELECT COUNT(*) AS count FROM orders ${whereSql}`)
    .bind(...bindings).first<{ count: number }>() : Promise.resolve(null)]);
  const grouped = new Map<string, OrderItemRow[]>();
  if (orders.results.length > 0) {
    // One JSON binding avoids both N+1 reads and D1's 100-parameter limit,
    // including callers that still request the legacy complete history.
    const result = await database.prepare(
      `SELECT order_id, product_id, product_name, product_name_ja, product_name_zh, product_image_url, unit_price_yen, unit_weight_kg,
              quantity, subtotal_yen, total_weight_kg
       FROM order_items WHERE order_id IN (SELECT value FROM json_each(?))
       ORDER BY order_id ASC, item_order ASC`,
    ).bind(JSON.stringify(orders.results.map((order) => order.order_id))).all<OrderItemRow>();
    for (const item of result.results) {
      const group = grouped.get(item.order_id) ?? [];
      group.push(item);
      grouped.set(item.order_id, group);
    }
  }
  const items = orders.results.map((order) => {
    return {
      orderId: order.order_id,
      customerName: order.customer_name,
      items: (grouped.get(order.order_id) ?? []).map((item) => ({
        productId: item.product_id,
        productName: item.product_name,
        ...(item.product_name_ja ? { productNameJa: item.product_name_ja } : {}),
        ...(item.product_name_zh ? { productNameZh: item.product_name_zh } : {}),
        ...(item.product_image_url ? { productImageUrl: item.product_image_url } : {}),
        unitPriceYen: item.unit_price_yen,
        unitWeightKg: item.unit_weight_kg,
        quantity: item.quantity,
        subtotalYen: item.subtotal_yen,
        totalWeightKg: item.total_weight_kg,
      })),
      totalPriceYen: order.total_price_yen,
      totalWeightKg: order.total_weight_kg,
      estimatedBoxes: order.estimated_boxes,
    };
  });
  return { items, total: count?.count ?? items.length };
}

async function authCsrf(request: Request): Promise<Response> {
  const context = await getSession(request, true);
  if (!context) throw new ApiFault(500, 'SESSION_ERROR', 'Unable to create a browser session.');
  return sessionResponse(json({
    token: context.session.csrf_token,
    headerName: 'X-CSRF-TOKEN',
    parameterName: '_csrf',
  }), context);
}

async function authMe(request: Request): Promise<Response> {
  const { context, user } = await requireUser(request);
  return sessionResponse(json({ username: user.username, role: user.role }), context);
}

function loginBody(value: unknown): { username: string; password: string } {
  if (typeof value !== 'object' || value === null) {
    throw new ApiFault(400, 'VALIDATION_ERROR', 'Validation failed.', [
      { field: 'request', message: 'A JSON request body is required.' },
    ]);
  }
  const input = value as Record<string, unknown>;
  if (typeof input.username !== 'string' || input.username.trim() === ''
    || typeof input.password !== 'string' || input.password === '') {
    throw new ApiFault(400, 'VALIDATION_ERROR', 'Validation failed.', [
      ...(typeof input.username !== 'string' || input.username.trim() === ''
        ? [{ field: 'username', message: 'Username is required.' }] : []),
      ...(typeof input.password !== 'string' || input.password === ''
        ? [{ field: 'password', message: 'Password is required.' }] : []),
    ]);
  }
  return { username: input.username, password: input.password };
}

async function authLogin(request: Request): Promise<Response> {
  const context = await requireCsrf(request);
  const credentials = loginBody(await readJson(request));
  const database = await ensureDatabase();
  const user = await database.prepare(
    'SELECT username, password_hash, role FROM users WHERE username = ?',
  ).bind(credentials.username).first<UserRecord>();
  if (new TextEncoder().encode(credentials.password).length > 72
    || !user || !(await compare(credentials.password, user.password_hash))) {
    throw new ApiFault(401, 'INVALID_CREDENTIALS', 'Invalid username or password.');
  }
  const authenticated = await rotateAuthenticatedSession(context, user.username);
  return sessionResponse(json({ username: user.username, role: user.role }), authenticated);
}

async function authRegister(request: Request): Promise<Response> {
  const context = await requireCsrf(request);
  const input = await readJson(request);
  const errors = registrationErrors(input);
  if (errors.length > 0) throw new ApiFault(400, 'VALIDATION_ERROR', 'Validation failed.', errors);
  const credentials = input as { username: string; password: string };
  const database = await ensureDatabase();
  const existing = await database.prepare('SELECT username FROM users WHERE username = ?')
    .bind(credentials.username).first<{ username: string }>();
  if (existing) throw new ApiFault(409, 'USERNAME_EXISTS', 'A user with this username already exists.');
  const passwordHash = await hash(credentials.password, 10);
  await database.prepare('INSERT INTO users(username, password_hash, role) VALUES (?, ?, ?)')
    .bind(credentials.username, passwordHash, 'CUSTOMER').run();
  // Registration creates an account; explicit login establishes its session.
  return sessionResponse(json({ username: credentials.username, role: 'CUSTOMER' }, 201), context);
}

async function authLogout(request: Request): Promise<Response> {
  const csrf = await requireCsrf(request);
  await requireUser(request);
  const expiredCookie = await destroySession(request, csrf);
  return empty(204, { 'Set-Cookie': expiredCookie });
}

async function listProducts(request: Request): Promise<Response> {
  const database = await ensureDatabase();
  const url = new URL(request.url);
  const query = url.searchParams.get('q')?.trim() ?? '';
  const inStockOnly = url.searchParams.get('inStockOnly') === 'true';
  const conditions: string[] = [];
  const bindings: unknown[] = [];
  if (query !== '') {
    // Literal substring matching avoids D1's 50-byte LIKE-pattern limit.
    // Keep the complete keyword, including multibyte text and %/_/\\ symbols.
    conditions.push("(instr(LOWER(id), ?) > 0 OR instr(LOWER(name), ?) > 0 OR instr(LOWER(COALESCE(name_ja, '')), ?) > 0 OR instr(LOWER(COALESCE(name_zh, '')), ?) > 0)");
    const keyword = query.toLowerCase();
    bindings.push(keyword, keyword, keyword, keyword);
  }
  if (inStockOnly) conditions.push('stock > 0');
  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const products = await database.prepare(
    `SELECT id, name, name_ja, name_zh, category, image_url, price_yen, stock, weight_kg FROM products ${where} ORDER BY id ASC`,
  ).bind(...bindings).all<ProductRow>();
  return json({ items: products.results.map(productResponse), total: products.results.length });
}

async function getProduct(id: string): Promise<Response> {
  const product = await productById(id);
  if (!product) throw new ApiFault(404, 'PRODUCT_NOT_FOUND', 'Product was not found.');
  return json(productResponse(product));
}

async function createProduct(request: Request): Promise<Response> {
  const csrf = await requireCsrf(request);
  await requireUser(request, 'ADMIN');
  const input = await readJson(request);
  const errors = productErrors(input);
  if (errors.length > 0) throw new ApiFault(400, 'VALIDATION_ERROR', 'Validation failed.', errors);
  const product = input as { id: string; name: string; nameJa?: string | null; nameZh?: string | null; category?: ProductCategory; imageUrl?: string | null; priceYen: string; stock: number; weightKg: number };
  if (await productById(product.id)) throw new ApiFault(409, 'PRODUCT_EXISTS', 'A product with this ID already exists.');
  await requireStoredProductImage(product.imageUrl);
  const database = await ensureDatabase();
  const names = normalizedProductNames(product);
  await database.prepare(
    'INSERT INTO products(id, name, name_ja, name_zh, category, image_url, price_yen, stock, weight_kg) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
  ).bind(product.id, names.name, names.name_ja, names.name_zh, product.category ?? null, product.imageUrl ?? null, product.priceYen, product.stock, product.weightKg).run();
  return sessionResponse(json(productResponse({
    id: product.id,
    ...names,
    category: product.category ?? null,
    image_url: product.imageUrl ?? null,
    price_yen: product.priceYen,
    stock: product.stock,
    weight_kg: product.weightKg,
  }), 201), csrf);
}

async function updateProductNames(request: Request, id: string): Promise<Response> {
  const csrf = await requireCsrf(request);
  await requireUser(request, 'ADMIN');
  const input = await readJson(request);
  const errors = productNameErrors(input);
  if (errors.length > 0) throw new ApiFault(400, 'VALIDATION_ERROR', 'Validation failed.', errors);
  if (!await productById(id)) throw new ApiFault(404, 'PRODUCT_NOT_FOUND', 'Product was not found.');
  const names = normalizedProductNames(input as { name: string; nameJa?: string | null; nameZh?: string | null });
  const database = await ensureDatabase();
  await database.prepare('UPDATE products SET name = ?, name_ja = ?, name_zh = ? WHERE id = ?')
    .bind(names.name, names.name_ja, names.name_zh, id).run();
  const updated = await productById(id);
  if (!updated) throw new ApiFault(404, 'PRODUCT_NOT_FOUND', 'Product was not found.');
  return sessionResponse(json(productResponse(updated)), csrf);
}

async function updateProductDetails(request: Request, id: string): Promise<Response> {
  const csrf = await requireCsrf(request);
  await requireUser(request, 'ADMIN');
  const input = await readJson(request);
  const errors = productDetailErrors(input);
  if (errors.length > 0) throw new ApiFault(400, 'VALIDATION_ERROR', 'Validation failed.', errors);
  if (!await productById(id)) throw new ApiFault(404, 'PRODUCT_NOT_FOUND', 'Product was not found.');
  const details = input as { name: string; nameJa?: string | null; nameZh?: string | null; category: ProductCategory; imageUrl?: string | null };
  await requireStoredProductImage(details.imageUrl);
  const names = normalizedProductNames(details);
  const database = await ensureDatabase();
  // Omitted imageUrl preserves the value at write time, even if another request
  // has just changed it. Explicit null clears it; a stored URL replaces it.
  await database.prepare(`UPDATE products SET name = ?, name_ja = ?, name_zh = ?, category = ?,
    image_url = CASE WHEN ? THEN ? ELSE image_url END WHERE id = ?`)
    .bind(names.name, names.name_ja, names.name_zh, details.category, details.imageUrl !== undefined ? 1 : 0, details.imageUrl ?? null, id).run();
  const updated = await productById(id);
  if (!updated) throw new ApiFault(404, 'PRODUCT_NOT_FOUND', 'Product was not found.');
  return sessionResponse(json(productResponse(updated)), csrf);
}

async function updateProductStock(request: Request, id: string): Promise<Response> {
  const csrf = await requireCsrf(request);
  await requireUser(request, 'ADMIN');
  const input = await readJson(request);
  const errors = stockErrors(input);
  if (errors.length > 0) throw new ApiFault(400, 'VALIDATION_ERROR', 'Validation failed.', errors);
  const { stock, expectedStock } = input as { stock: number; expectedStock?: number };
  const database = await ensureDatabase();
  // Compare and replace in one statement, never against a previous SELECT.
  const updated = await database.prepare(
    'UPDATE products SET stock = ? WHERE id = ? AND (? IS NULL OR stock = ?) RETURNING *',
  ).bind(stock, id, expectedStock ?? null, expectedStock ?? null).first<ProductRow>();
  if (!updated) {
    if (!await productById(id)) throw new ApiFault(404, 'PRODUCT_NOT_FOUND', 'Product was not found.');
    throw new ApiFault(409, 'STOCK_CONFLICT', 'Stock changed. Reopen the editor to review the current stock.');
  }
  return sessionResponse(json(productResponse(updated)), csrf);
}

async function deleteProduct(request: Request, id: string): Promise<Response> {
  const csrf = await requireCsrf(request);
  await requireUser(request, 'ADMIN');
  if (!await productById(id)) throw new ApiFault(404, 'PRODUCT_NOT_FOUND', 'Product was not found.');
  const database = await ensureDatabase();
  await database.prepare('DELETE FROM products WHERE id = ?').bind(id).run();
  return sessionResponse(empty(), csrf);
}

async function persistOrder(customerName: string, requestedItems: RequestedItem[], order: CalculatedOrder,
  keyedId: string | null): Promise<string> {
  const database = await ensureDatabase();
  const orderId = keyedId ?? `O${crypto.randomUUID().replaceAll('-', '')}`;
  const guardId = crypto.randomUUID();
  // A single JSON parameter keeps both the lookup and this atomic stock update
  // below D1's 100-bind limit, even for all 1,000 possible product IDs. The
  // normalized input contains one row per ID; the indexed joins avoid repeated
  // per-product scans and reject missing/insufficient products at write time.
  const updateSql = `WITH requested AS (
      SELECT json_extract(value, '$.productId') AS product_id,
             json_extract(value, '$.quantity') AS quantity
      FROM json_each(?)
    )
    UPDATE products AS product
    SET stock = product.stock - requested.quantity
    FROM requested
    WHERE product.id = requested.product_id
      AND NOT EXISTS (
        SELECT 1 FROM requested AS required
        LEFT JOIN products AS check_product ON check_product.id = required.product_id
        WHERE check_product.id IS NULL OR check_product.stock < required.quantity
      )`;
  const statements = [
    database.prepare(
      `INSERT INTO orders(order_id, customer_name, total_price_yen, total_weight_kg, estimated_boxes, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).bind(orderId, customerName, order.totalPriceYen, order.totalWeightKg, order.estimatedBoxes, new Date().toISOString()),
    ...order.items.map((item, index) => database.prepare(
      `INSERT INTO order_items(
        order_id, item_order, product_id, product_name, product_name_ja, product_name_zh, product_image_url, unit_price_yen,
        unit_weight_kg, quantity, subtotal_yen, total_weight_kg
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      orderId, index, item.productId, item.productName, item.productNameJa ?? null, item.productNameZh ?? null, item.productImageUrl ?? null, item.unitPriceYen,
      item.unitWeightKg, item.quantity, item.subtotalYen, item.totalWeightKg,
    )),
    database.prepare(updateSql).bind(JSON.stringify(requestedItems)),
    database.prepare(
      'INSERT INTO operation_guards(id, ok) VALUES (?, CASE WHEN changes() = ? THEN 1 ELSE 0 END)',
    ).bind(guardId, requestedItems.length),
    database.prepare('DELETE FROM operation_guards WHERE id = ?').bind(guardId),
  ];
  await database.batch(statements);
  return orderId;
}

async function createOrder(request: Request): Promise<Response> {
  const csrf = await requireCsrf(request);
  const { user } = await requireUser(request, 'CUSTOMER');
  const normalized = normalizeRequestedItems(await readJson(request));
  if (normalized.errors.length > 0) throw new ApiFault(400, 'VALIDATION_ERROR', 'Validation failed.', normalized.errors);
  let keyedId: string | null;
  try {
    keyedId = await keyedOrderId(user.username, request.headers.get('Idempotency-Key'));
  } catch {
    throw new ApiFault(400, 'VALIDATION_ERROR', 'Idempotency-Key must contain 16-128 letters, digits, underscores or hyphens.');
  }
  const replay = async () => {
    if (keyedId === null) return null;
    const saved = (await ordersResponse('WHERE order_id = ? AND customer_name = ?', [keyedId, user.username])).items[0];
    if (saved === undefined) return null;
    if (!sameOrderIntent(saved.items, normalized.items)) {
      throw new ApiFault(409, 'IDEMPOTENCY_CONFLICT', 'This checkout key was already used for a different order.');
    }
    return saved;
  };
  const previous = await replay();
  if (previous !== null) return sessionResponse(json(previous, 201), csrf);
  const products = await productsForOrder(normalized.items);
  let calculated: CalculatedOrder;
  try {
    calculated = calculateOrder(products, normalized.items);
  } catch (error: unknown) {
    const concurrent = await replay();
    if (concurrent !== null) return sessionResponse(json(concurrent, 201), csrf);
    const message = error instanceof Error ? error.message : '';
    const [code, productId] = message.split(':');
    if (code === 'PRODUCT_NOT_FOUND') throw new ApiFault(404, code, `Product ${productId} was not found.`);
    if (code === 'INSUFFICIENT_STOCK') {
      const index = normalized.items.findIndex((item) => item.productId === productId);
      throw new ApiFault(409, code, `Insufficient stock for ${productId}.`, [
        { field: `items[${Math.max(index, 0)}].quantity`, message: 'Requested quantity exceeds current stock.' },
      ]);
    }
    throw error;
  }
  let orderId: string;
  try {
    orderId = await persistOrder(user.username, normalized.items, calculated, keyedId);
  } catch {
    // Another request with this key may have committed between lookup and INSERT.
    // D1 batch is transactional, so its duplicate primary key rolls back all writes.
    const concurrent = await replay();
    if (concurrent !== null) return sessionResponse(json(concurrent, 201), csrf);
    const currentProducts = await productsForOrder(normalized.items);
    try {
      calculateOrder(currentProducts, normalized.items);
    } catch {
      throw new ApiFault(409, 'INSUFFICIENT_STOCK', 'Stock changed before the order could be saved. Please review your cart.');
    }
    throw new ApiFault(500, 'PERSISTENCE_ERROR', 'The order could not be saved. No inventory was changed.');
  }
  const response = {
    orderId,
    customerName: user.username,
    ...calculated,
  };
  return sessionResponse(json(response, 201), csrf);
}

async function myOrders(request: Request): Promise<Response> {
  const { context, user } = await requireUser(request, 'CUSTOMER');
  const pagination = orderPagination(new URL(request.url).searchParams);
  return sessionResponse(json(await ordersResponse('WHERE customer_name = ?', [user.username], pagination)), context);
}

async function allOrders(request: Request): Promise<Response> {
  const { context } = await requireUser(request, 'ADMIN');
  const customer = new URL(request.url).searchParams.get('customer')?.trim() ?? '';
  const pagination = orderPagination(new URL(request.url).searchParams);
  const response = customer === ''
    ? await ordersResponse('', [], pagination)
    : await ordersResponse('WHERE instr(LOWER(customer_name), ?) > 0', [customer.toLowerCase()], pagination);
  return sessionResponse(json(response), context);
}

async function adminSummary(request: Request): Promise<Response> {
  const { context } = await requireUser(request, 'ADMIN');
  const database = await ensureDatabase();
  const [products, orderCount, customerCount] = await Promise.all([
    database.prepare('SELECT id, name, name_ja, name_zh, price_yen, stock FROM products ORDER BY id').all<ProductRow>(),
    database.prepare('SELECT COUNT(*) AS count FROM orders').first<{ count: number }>(),
    database.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'CUSTOMER'").first<{ count: number }>(),
  ]);
  const totalStock = products.results.reduce((total, product) => total + product.stock, 0);
  const lowStockProducts = products.results.filter((product) => product.stock <= LOW_STOCK_THRESHOLD)
    .map(({ id, name, name_ja, name_zh, stock }) => ({
      id, name, ...(name_ja ? { nameJa: name_ja } : {}), ...(name_zh ? { nameZh: name_zh } : {}), stock,
    }));
  const inventoryValue = products.results.reduce(
    (total, product) => total + BigInt(product.price_yen) * BigInt(product.stock), 0n,
  );
  return sessionResponse(json({
    productCount: products.results.length,
    totalStock,
    orderCount: orderCount?.count ?? 0,
    customerCount: customerCount?.count ?? 0,
    lowStockCount: lowStockProducts.length,
    lowStockProducts,
    lowStockThreshold: LOW_STOCK_THRESHOLD,
    inventoryValueYen: inventoryValue.toString(),
  }), context);
}

function routeParts(request: Request): string[] {
  return new URL(request.url).pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
}

async function dispatch(request: Request): Promise<Response> {
  const method = request.method.toUpperCase();
  const parts = routeParts(request);
  if (parts[0] === 'product-images' && parts.length === 2 && method === 'GET') return getProductImage(parts[1]);
  const database = await ensureDatabase();
  await maybeCleanupExpiredSessions(database);
  if (parts[0] === 'product-images' && parts.length === 1 && method === 'POST') return uploadProductImage(request);
  if (method === 'GET' && parts.join('/') === 'auth/csrf') return authCsrf(request);
  if (method === 'GET' && parts.join('/') === 'auth/me') return authMe(request);
  if (method === 'POST' && parts.join('/') === 'auth/login') return authLogin(request);
  if (method === 'POST' && parts.join('/') === 'auth/register') return authRegister(request);
  if (method === 'POST' && parts.join('/') === 'auth/logout') return authLogout(request);
  if (parts[0] === 'products' && parts.length === 1 && method === 'GET') return listProducts(request);
  if (parts[0] === 'products' && parts.length === 1 && method === 'POST') return createProduct(request);
  if (parts[0] === 'products' && parts.length === 2 && method === 'GET') return getProduct(parts[1]);
  if (parts[0] === 'products' && parts.length === 3 && parts[2] === 'stock' && method === 'PATCH') {
    return updateProductStock(request, parts[1]);
  }
  if (parts[0] === 'products' && parts.length === 3 && parts[2] === 'names' && method === 'PATCH') {
    return updateProductNames(request, parts[1]);
  }
  if (parts[0] === 'products' && parts.length === 3 && parts[2] === 'details' && method === 'PATCH') {
    return updateProductDetails(request, parts[1]);
  }
  if (parts[0] === 'products' && parts.length === 2 && method === 'DELETE') return deleteProduct(request, parts[1]);
  if (parts.join('/') === 'orders/me' && method === 'GET') return myOrders(request);
  if (parts.length === 1 && parts[0] === 'orders' && method === 'GET') return allOrders(request);
  if (parts.length === 1 && parts[0] === 'orders' && method === 'POST') return createOrder(request);
  if (parts.join('/') === 'admin/summary' && method === 'GET') return adminSummary(request);
  throw new ApiFault(404, 'NOT_FOUND', 'The requested resource was not found.');
}

export async function handleApiRequest(request: Request): Promise<Response> {
  try {
    return await dispatch(request);
  } catch (error: unknown) {
    if (error instanceof ApiFault) return faultResponse(error, request);
    console.error('Smart Inventory API request failed.', error instanceof Error ? error.message : 'Unknown error');
    return faultResponse(new ApiFault(500, 'INTERNAL_ERROR', 'An unexpected server error occurred.'), request);
  }
}
