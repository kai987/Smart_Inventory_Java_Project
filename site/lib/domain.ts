export type Role = 'ADMIN' | 'CUSTOMER';

export const PRODUCT_CATEGORIES = ['electronics', 'home', 'kitchen', 'travel', 'sports', 'stationery', 'other'] as const;
export type ProductCategory = typeof PRODUCT_CATEGORIES[number];
const productImageUrl = /^\/api\/product-images\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp)$/;

export function isProductImageUrl(value: unknown): value is string {
  return typeof value === 'string' && productImageUrl.test(value);
}

export type FieldError = {
  field: string;
  message: string;
};

export type ProductRecord = {
  id: string;
  name: string;
  name_ja?: string | null;
  name_zh?: string | null;
  category?: ProductCategory | null;
  image_url?: string | null;
  price_yen: string;
  stock: number;
  weight_kg: number;
};

export type RequestedItem = {
  productId: string;
  quantity: number;
};

export type CalculatedItem = {
  productId: string;
  productName: string;
  productNameJa?: string;
  productNameZh?: string;
  productImageUrl?: string;
  unitPriceYen: string;
  unitWeightKg: number;
  quantity: number;
  subtotalYen: string;
  totalWeightKg: number;
};

export type CalculatedOrder = {
  items: CalculatedItem[];
  totalPriceYen: string;
  totalWeightKg: number;
  estimatedBoxes: number;
};

export const MAX_LONG = 9_223_372_036_854_775_807n;
export const MAX_STOCK = 2_147_483_647;
export const LOW_STOCK_THRESHOLD = 5;

const reservedCharacter = /[,|:\r\n]/;

export function registrationErrors(value: unknown): FieldError[] {
  if (typeof value !== 'object' || value === null) {
    return [{ field: 'request', message: 'A JSON request body is required.' }];
  }
  const input = value as Record<string, unknown>;
  const errors: FieldError[] = [];
  if (typeof input.username !== 'string' || !/^[A-Za-z0-9_]{3,20}$/.test(input.username)) {
    errors.push({ field: 'username', message: 'Use 3-20 letters, numbers, or underscores.' });
  }
  if (typeof input.password !== 'string' || input.password.length < 4 || input.password.length > 100) {
    errors.push({ field: 'password', message: 'Password must contain 4-100 characters.' });
  } else if (new TextEncoder().encode(input.password).length > 72) {
    errors.push({ field: 'password', message: 'Password must not exceed 72 UTF-8 bytes.' });
  } else if (reservedCharacter.test(input.password)) {
    errors.push({ field: 'password', message: 'Password contains a reserved character.' });
  }
  return errors;
}

export function productNameErrors(value: unknown): FieldError[] {
  if (typeof value !== 'object' || value === null) {
    return [{ field: 'request', message: 'A JSON request body is required.' }];
  }
  const input = value as Record<string, unknown>;
  const errors: FieldError[] = [];
  if (typeof input.name !== 'string' || input.name.trim() === '' || input.name.length > 100 || reservedCharacter.test(input.name)) {
    errors.push({ field: 'name', message: 'Name is required, must be at most 100 characters, and cannot contain CSV delimiters.' });
  }
  for (const field of ['nameJa', 'nameZh']) {
    const name = input[field];
    if (name !== undefined && name !== null && (typeof name !== 'string' || name.length > 100 || reservedCharacter.test(name))) {
      errors.push({ field, message: 'Name must be at most 100 characters and cannot contain CSV delimiters.' });
    }
  }
  return errors;
}

export function normalizedProductNames(input: { name: string; nameJa?: string | null; nameZh?: string | null }) {
  return {
    name: input.name.trim(),
    name_ja: input.nameJa?.trim() || null,
    name_zh: input.nameZh?.trim() || null,
  };
}

export function productDetailErrors(value: unknown, requireCategory = true): FieldError[] {
  const errors = productNameErrors(value);
  if (typeof value !== 'object' || value === null) return errors;
  return [...errors, ...productMediaErrors(value as Record<string, unknown>, requireCategory)];
}

function productMediaErrors(input: Record<string, unknown>, requireCategory: boolean): FieldError[] {
  const errors: FieldError[] = [];
  if ((requireCategory || input.category !== undefined)
    && (typeof input.category !== 'string' || !(PRODUCT_CATEGORIES as readonly string[]).includes(input.category))) {
    errors.push({ field: 'category', message: 'Choose a supported product category.' });
  }
  if (input.imageUrl !== undefined && input.imageUrl !== null && !isProductImageUrl(input.imageUrl)) {
    errors.push({ field: 'imageUrl', message: 'Use an uploaded product image.' });
  }
  return errors;
}

export function productErrors(value: unknown): FieldError[] {
  if (typeof value !== 'object' || value === null) {
    return [{ field: 'request', message: 'A JSON request body is required.' }];
  }
  const input = value as Record<string, unknown>;
  const errors: FieldError[] = [];
  if (typeof input.id !== 'string' || !/^P\d{3}$/.test(input.id)) {
    errors.push({ field: 'id', message: 'Product ID must use P followed by three digits.' });
  }
  errors.push(...productNameErrors(value));
  errors.push(...productMediaErrors(input, false));
  if (typeof input.priceYen !== 'string' || !/^[1-9]\d*$/.test(input.priceYen)) {
    errors.push({ field: 'priceYen', message: 'Price must be a positive whole-yen amount.' });
  } else {
    try {
      if (BigInt(input.priceYen) > MAX_LONG) errors.push({ field: 'priceYen', message: 'Price exceeds the supported range.' });
    } catch {
      errors.push({ field: 'priceYen', message: 'Price must be a positive whole-yen amount.' });
    }
  }
  if (typeof input.stock !== 'number' || !Number.isInteger(input.stock) || input.stock < 0 || input.stock > MAX_STOCK) {
    errors.push({ field: 'stock', message: 'Stock must be a non-negative whole number.' });
  }
  if (typeof input.weightKg !== 'number' || !Number.isFinite(input.weightKg) || input.weightKg <= 0) {
    errors.push({ field: 'weightKg', message: 'Weight must be positive and finite.' });
  }
  return errors;
}

export function stockErrors(value: unknown): FieldError[] {
  if (typeof value !== 'object' || value === null) {
    return [{ field: 'request', message: 'A JSON request body is required.' }];
  }
  const { stock, expectedStock } = value as Record<string, unknown>;
  if (expectedStock != null && (typeof expectedStock !== 'number' || !Number.isInteger(expectedStock)
      || expectedStock < 0 || expectedStock > MAX_STOCK)) {
    return [{ field: 'expectedStock', message: 'Expected stock must be a non-negative whole number.' }];
  }
  return typeof stock === 'number' && Number.isInteger(stock) && stock >= 0 && stock <= MAX_STOCK
    ? []
    : [{ field: 'stock', message: 'Stock must be a non-negative whole number.' }];
}

export function normalizeRequestedItems(value: unknown): { items: RequestedItem[]; errors: FieldError[] } {
  if (typeof value !== 'object' || value === null || !Array.isArray((value as Record<string, unknown>).items)) {
    return { items: [], errors: [{ field: 'items', message: 'At least one order item is required.' }] };
  }
  const rawItems = (value as { items: unknown[] }).items;
  if (rawItems.length === 0) {
    return { items: [], errors: [{ field: 'items', message: 'At least one order item is required.' }] };
  }
  const merged = new Map<string, number>();
  const errors: FieldError[] = [];
  rawItems.forEach((raw, index) => {
    if (typeof raw !== 'object' || raw === null) {
      errors.push({ field: `items[${index}]`, message: 'An order item must be an object.' });
      return;
    }
    const item = raw as Record<string, unknown>;
    if (typeof item.productId !== 'string' || !/^P\d{3}$/.test(item.productId)) {
      errors.push({ field: `items[${index}].productId`, message: 'Product ID must use P followed by three digits.' });
    }
    if (typeof item.quantity !== 'number' || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > MAX_STOCK) {
      errors.push({ field: `items[${index}].quantity`, message: 'Quantity must be a positive whole number.' });
    }
    if (typeof item.productId === 'string' && /^P\d{3}$/.test(item.productId)
      && typeof item.quantity === 'number' && Number.isInteger(item.quantity) && item.quantity >= 1 && item.quantity <= MAX_STOCK) {
      const next = (merged.get(item.productId) ?? 0) + item.quantity;
      if (next > MAX_STOCK) {
        errors.push({ field: `items[${index}].quantity`, message: 'Combined quantity exceeds the supported range.' });
      } else {
        merged.set(item.productId, next);
      }
    }
  });
  return { items: [...merged].map(([productId, quantity]) => ({ productId, quantity })), errors };
}

export function calculateOrder(products: ProductRecord[], requestedItems: RequestedItem[]): CalculatedOrder {
  const productsById = new Map(products.map((product) => [product.id, product]));
  let totalPrice = 0n;
  let totalMilligrams = 0;
  const items = requestedItems.map((requested) => {
    const product = productsById.get(requested.productId);
    if (!product) throw new Error(`PRODUCT_NOT_FOUND:${requested.productId}`);
    if (product.stock < requested.quantity) throw new Error(`INSUFFICIENT_STOCK:${requested.productId}`);
    const subtotal = BigInt(product.price_yen) * BigInt(requested.quantity);
    const milligrams = Math.max(1, Math.round(product.weight_kg * requested.quantity * 1_000_000));
    const itemWeight = milligrams / 1_000_000;
    totalPrice += subtotal;
    totalMilligrams += milligrams;
    return {
      productId: product.id,
      productName: product.name,
      ...(product.name_ja ? { productNameJa: product.name_ja } : {}),
      ...(product.name_zh ? { productNameZh: product.name_zh } : {}),
      ...(product.image_url ? { productImageUrl: product.image_url } : {}),
      unitPriceYen: product.price_yen,
      unitWeightKg: product.weight_kg,
      quantity: requested.quantity,
      subtotalYen: subtotal.toString(),
      totalWeightKg: itemWeight,
    };
  });
  return {
    items,
    totalPriceYen: totalPrice.toString(),
    totalWeightKg: totalMilligrams / 1_000_000,
    estimatedBoxes: Math.max(1, Math.ceil(totalMilligrams / 10_000_000)),
  };
}
