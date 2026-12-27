import { Router } from "express";
import { z } from "zod";

import { db } from "../config/database.js";
import { HTTP_STATUS, USER_ROLES } from "../config/constants.js";
import { allowRoles, requireAuth } from "../middleware/auth.js";

const router = Router();

const itemSchema = z.object({
  productId: z.number().int().positive(),
  quantity: z.number().int().min(1).max(99),
}).strict();

function findPurchasableProduct(productId) {
  return db.prepare(`
    SELECT p.id, p.name, p.price_paise, p.stock_quantity
    FROM catalog_products p
    JOIN users u ON u.id = p.seller_id
    JOIN seller_profiles sp ON sp.user_id = p.seller_id
    WHERE p.id = ? AND p.status = 'ACTIVE' AND p.stock_quantity > 0
      AND u.is_active = 1 AND sp.approval_status = 'APPROVED'
  `).get(productId);
}

function readCart(customerId) {
  const rows = db.prepare(`
    SELECT ci.product_id, ci.quantity, ci.updated_at,
      p.name, p.price_paise, p.stock_quantity, p.status,
      u.is_active AS seller_active, sp.approval_status AS seller_approval
    FROM customer_cart_items ci
    LEFT JOIN catalog_products p ON p.id = ci.product_id
    LEFT JOIN users u ON u.id = p.seller_id
    LEFT JOIN seller_profiles sp ON sp.user_id = p.seller_id
    WHERE ci.customer_id = ?
    ORDER BY ci.updated_at DESC, ci.product_id DESC
  `).all(customerId);
  const items = rows.map((row) => {
    const available = Boolean(row.name && row.status === "ACTIVE" &&
      row.stock_quantity > 0 && row.seller_active === 1 &&
      row.seller_approval === "APPROVED");
    return {
      productId: row.product_id,
      name: row.name || "Product no longer available",
      quantity: row.quantity,
      unitPricePaise: row.price_paise ?? null,
      lineTotalPaise: row.price_paise === null ? null : row.price_paise * row.quantity,
      stockQuantity: row.stock_quantity ?? 0,
      available,
      quantityAvailable: available && row.quantity <= row.stock_quantity,
      updatedAt: row.updated_at,
    };
  });
  const subtotalPaise = items.reduce((sum, item) =>
    sum + (item.available && item.quantityAvailable ? item.lineTotalPaise : 0), 0);
  return {
    items,
    itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
    subtotalPaise,
    hasUnavailableItems: items.some((item) => !item.available || !item.quantityAvailable),
  };
}

function auditCartAction(userId, action, productId, quantity, ip) {
  db.prepare(`
    INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address)
    VALUES (?, ?, 'CUSTOMER_CART', ?, ?, ?)
  `).run(userId, action, String(productId), JSON.stringify({ quantity }), ip || null);
}

router.get("/customer/cart", requireAuth, allowRoles(USER_ROLES.CUSTOMER), (req, res) => {
  return res.status(HTTP_STATUS.OK).json({ success: true, cart: readCart(req.auth.userId) });
});

router.post("/customer/cart/items", requireAuth, allowRoles(USER_ROLES.CUSTOMER), (req, res) => {
  const parsed = itemSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: "Enter a valid product and quantity (1–99)." });
  }
  const { productId, quantity } = parsed.data;
  // POST means add this quantity to the existing cart line. The immediate
  // transaction keeps the stock check and quantity update atomic.
  const outcome = db.transaction(() => {
    const product = findPurchasableProduct(productId);
    if (!product) return { type: "unavailable" };
    const existing = db.prepare(
      "SELECT quantity FROM customer_cart_items WHERE customer_id = ? AND product_id = ?",
    ).get(req.auth.userId, productId);
    const nextQuantity = (existing?.quantity ?? 0) + quantity;
    if (nextQuantity > product.stock_quantity || nextQuantity > 99) {
      return { type: "stock", availableStock: product.stock_quantity, currentQuantity: existing?.quantity ?? 0 };
    }
    db.prepare(`
      INSERT INTO customer_cart_items (customer_id, product_id, quantity)
      VALUES (?, ?, ?)
      ON CONFLICT(customer_id, product_id) DO UPDATE SET
        quantity = excluded.quantity, updated_at = datetime('now')
    `).run(req.auth.userId, productId, nextQuantity);
    auditCartAction(req.auth.userId, "CUSTOMER_CART_ITEM_ADDED", productId, nextQuantity, req.ip);
    return { type: "ok" };
  }).immediate();
  if (outcome.type === "unavailable") {
    return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: "Product is unavailable." });
  }
  if (outcome.type === "stock") {
    return res.status(HTTP_STATUS.CONFLICT).json({
      success: false,
      message: "Adding this quantity would exceed available stock or the cart limit.",
      availableStock: outcome.availableStock,
      currentQuantity: outcome.currentQuantity,
    });
  }
  return res.status(HTTP_STATUS.OK).json({ success: true, cart: readCart(req.auth.userId), message: "Quantity added to cart." });
});

router.patch("/customer/cart/items/:productId", requireAuth, allowRoles(USER_ROLES.CUSTOMER), (req, res) => {
  const id = z.coerce.number().int().positive().safeParse(req.params.productId);
  const parsed = z.object({ quantity: z.number().int().min(1).max(99) }).strict().safeParse(req.body);
  if (!id.success || !parsed.success) {
    return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: "Enter a valid product ID and quantity (1–99)." });
  }
  // Recheck product availability and stock while holding the SQLite write lock.
  // This prevents a Seller stock/status update from racing the cart quantity change.
  const outcome = db.transaction(() => {
    const product = findPurchasableProduct(id.data);
    if (!product) return { type: "unavailable" };
    if (parsed.data.quantity > product.stock_quantity) {
      return { type: "stock", availableStock: product.stock_quantity };
    }
    const result = db.prepare(`
      UPDATE customer_cart_items SET quantity = ?, updated_at = datetime('now')
      WHERE customer_id = ? AND product_id = ?
    `).run(parsed.data.quantity, req.auth.userId, id.data);
    if (result.changes === 0) return { type: "missing" };
    auditCartAction(req.auth.userId, "CUSTOMER_CART_ITEM_QUANTITY_CHANGED", id.data, parsed.data.quantity, req.ip);
    return { type: "ok" };
  }).immediate();
  if (outcome.type === "unavailable") return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: "Product is unavailable." });
  if (outcome.type === "stock") {
    return res.status(HTTP_STATUS.CONFLICT).json({
      success: false, message: "Requested quantity is greater than available stock.",
      availableStock: outcome.availableStock,
    });
  }
  if (outcome.type === "missing") return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: "Cart item not found." });
  return res.status(HTTP_STATUS.OK).json({ success: true, cart: readCart(req.auth.userId), message: "Cart quantity updated." });
});

// Clear only the authenticated Customer's cart. Each removed line gets an
// audit event in the same transaction so a partial clear cannot be recorded.
router.delete("/customer/cart/items", requireAuth, allowRoles(USER_ROLES.CUSTOMER), (req, res) => {
  const removedCount = db.transaction(() => {
    const rows = db.prepare(
      "SELECT product_id, quantity FROM customer_cart_items WHERE customer_id = ?",
    ).all(req.auth.userId);
    if (rows.length === 0) return 0;
    db.prepare("DELETE FROM customer_cart_items WHERE customer_id = ?").run(req.auth.userId);
    const audit = db.prepare(`
      INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address)
      VALUES (?, 'CUSTOMER_CART_ITEM_REMOVED', 'CUSTOMER_CART', ?, ?, ?)
    `);
    for (const row of rows) {
      audit.run(req.auth.userId, String(row.product_id),
        JSON.stringify({ quantity: row.quantity, reason: "CUSTOMER_CLEARED_CART" }), req.ip || null);
    }
    return rows.length;
  }).immediate();
  return res.status(HTTP_STATUS.OK).json({
    success: true,
    removedCount,
    cart: readCart(req.auth.userId),
    message: removedCount ? "Cart cleared." : "Cart was already empty.",
  });
});

router.delete("/customer/cart/items/:productId", requireAuth, allowRoles(USER_ROLES.CUSTOMER), (req, res) => {
  const id = z.coerce.number().int().positive().safeParse(req.params.productId);
  if (!id.success) return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: "Invalid product ID." });
  // Keep the cart deletion and its audit event in one committed write.
  const removed = db.transaction(() => {
    const result = db.prepare(
      "DELETE FROM customer_cart_items WHERE customer_id = ? AND product_id = ?",
    ).run(req.auth.userId, id.data);
    if (result.changes === 0) return false;
    auditCartAction(req.auth.userId, "CUSTOMER_CART_ITEM_REMOVED", id.data, 0, req.ip);
    return true;
  }).immediate();
  if (!removed) return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: "Cart item not found." });
  return res.status(HTTP_STATUS.OK).json({ success: true, cart: readCart(req.auth.userId), message: "Item removed from cart." });
});

export default router;

// Read-only checkout readiness check. This endpoint never creates an order,
// reserves/decrements stock, clears the cart, or records a payment.
const checkoutPreflightSchema = z.object({
  deliveryLocality: z.string().trim().min(2).max(120),
  deliveryBlock: z.string().trim().min(2).max(120),
  deliveryPostOffice: z.string().trim().min(2).max(120),
  deliveryPincode: z.string().regex(/^[0-9]{6}$/),
}).strict();

const catalogParcelCategory = {
  GROCERY_PACKAGED: "PACKAGED_FOOD",
  SPICES: "SPICES_MASALA",
  PERSONAL_CARE: "PERSONAL_CARE",
  HOME_CLEANING: "HOME_CLEANING",
  STATIONERY: "STATIONERY",
  MOBILE_ACCESSORIES: "ELECTRONICS_ACCESSORIES",
  ELECTRONICS_ACCESSORIES: "ELECTRONICS_ACCESSORIES",
  HARDWARE: "HARDWARE_UTENSILS",
  KITCHEN_UTENSILS: "HARDWARE_UTENSILS",
};

router.post("/customer/checkout/preflight", requireAuth, allowRoles(USER_ROLES.CUSTOMER), (req, res) => {
  const parsed = checkoutPreflightSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: "Enter the complete delivery locality, block, post office and six-digit PIN.",
      errors: parsed.error.issues.map(({ path, message }) => ({ field: path.join("."), message })),
    });
  }

  const destination = parsed.data;
  const localityMatches = db.prepare(`
    SELECT id FROM serviceable_localities
    WHERE locality_name = ? COLLATE NOCASE
      AND block_name = ? COLLATE NOCASE
      AND post_office_name = ? COLLATE NOCASE
      AND pincode = ? AND status = 'ACTIVE'
    LIMIT 2
  `).all(destination.deliveryLocality, destination.deliveryBlock,
    destination.deliveryPostOffice, destination.deliveryPincode);
  const destinationVerified = localityMatches.length === 1;

  const rows = db.prepare(`
    SELECT ci.product_id, ci.quantity, p.name, p.category, p.price_paise,
      p.stock_quantity, p.status AS product_status, p.weight_grams,
      p.seller_id, u.is_active AS seller_active, sp.business_name,
      sp.approval_status AS seller_approval, sp.pickup_address, sp.service_area,
      spl.id AS approved_pickup_location_id, spl.address_line AS verified_pickup_address,
      sl.id AS verified_pickup_locality_id, sl.locality_name AS pickup_locality,
      sl.block_name AS pickup_block, sl.post_office_name AS pickup_post_office,
      sl.pincode AS pickup_pincode
    FROM customer_cart_items ci
    LEFT JOIN catalog_products p ON p.id = ci.product_id
    LEFT JOIN users u ON u.id = p.seller_id
    LEFT JOIN seller_profiles sp ON sp.user_id = p.seller_id
    LEFT JOIN seller_pickup_locations spl
      ON spl.seller_id = p.seller_id AND spl.is_current = 1 AND spl.status = 'APPROVED'
    LEFT JOIN serviceable_localities sl
      ON sl.id = spl.serviceable_locality_id AND sl.status = 'ACTIVE'
    WHERE ci.customer_id = ?
    ORDER BY p.seller_id, ci.product_id
  `).all(req.auth.userId);

  const blockers = [];
  if (rows.length === 0) blockers.push({ code: "EMPTY_CART", message: "Your cart is empty." });
  if (!destinationVerified) blockers.push({
    code: "DELIVERY_LOCALITY_NOT_VERIFIED",
    message: "The exact delivery locality, block, post office and PIN are not in the active verified service-area list.",
  });

  const sellers = new Map();
  const items = rows.map((row) => {
    const available = Boolean(row.name && row.product_status === "ACTIVE" &&
      row.stock_quantity >= row.quantity && row.seller_active === 1 &&
      row.seller_approval === "APPROVED");
    const parcelCategory = Object.hasOwn(catalogParcelCategory, row.category)
      ? catalogParcelCategory[row.category]
      : null;
    const itemBlockers = [];
    if (!row.name || row.product_status !== "ACTIVE") itemBlockers.push("PRODUCT_UNAVAILABLE");
    if (row.name && row.stock_quantity < row.quantity) itemBlockers.push("INSUFFICIENT_STOCK");
    if (row.seller_active !== 1 || row.seller_approval !== "APPROVED") itemBlockers.push("SELLER_NOT_APPROVED");
    if (!parcelCategory) itemBlockers.push("CATEGORY_NOT_SUPPORTED_FOR_PARCEL");
    if (row.seller_id !== null && row.seller_id !== undefined) {
      if (!sellers.has(row.seller_id)) sellers.set(row.seller_id, {
        sellerId: row.seller_id,
        businessName: row.business_name || "Seller",
        pickupAddressOnFile: Boolean(row.pickup_address),
        approved: row.seller_active === 1 && row.seller_approval === "APPROVED",
        exactPickupLocalityVerified: Boolean(row.approved_pickup_location_id && row.verified_pickup_locality_id),
        pickupAddress: row.verified_pickup_address || null,
        pickupLocality: row.pickup_locality || null,
        pickupBlock: row.pickup_block || null,
        pickupPostOffice: row.pickup_post_office || null,
        pickupPincode: row.pickup_pincode || null,
        blockers: row.approved_pickup_location_id && row.verified_pickup_locality_id
          ? []
          : ["SELLER_PICKUP_LOCALITY_NOT_VERIFIED"],
      });
    }
    return {
      productId: row.product_id,
      productName: row.name || "Unavailable product",
      sellerId: row.seller_id ?? null,
      quantity: row.quantity,
      unitPricePaise: row.price_paise ?? null,
      currentStock: row.stock_quantity ?? 0,
      weightGrams: row.weight_grams ?? null,
      parcelCategory,
      available,
      blockers: itemBlockers,
    };
  });

  if (items.some((item) => !item.available)) blockers.push({
    code: "CART_ITEMS_REQUIRE_ATTENTION",
    message: "One or more cart items are unavailable, out of stock, or not eligible for parcel delivery.",
  });
  if (items.some((item) => !item.parcelCategory)) blockers.push({
    code: "UNSUPPORTED_PRODUCT_CATEGORY",
    message: "Some catalog categories are not approved for parcel delivery.",
  });
  if ([...sellers.values()].some((seller) => !seller.exactPickupLocalityVerified)) blockers.push({
    code: "SELLER_PICKUP_DETAILS_NOT_VERIFIED",
    message: "Each Seller needs a current Owner-approved pickup address linked to an active verified locality.",
  });
  blockers.push({
    code: "SHIPPING_QUOTE_NOT_AVAILABLE",
    message: "A confirmed per-Seller delivery quote is not available yet. No delivery fee has been assumed.",
  });

  const subtotalPaise = items.reduce((sum, item) =>
    sum + (item.available ? item.unitPricePaise * item.quantity : 0), 0);
  return res.status(HTTP_STATUS.OK).json({
    success: true,
    preflightOnly: true,
    canPlaceOrder: false,
    destination: { ...destination, verified: destinationVerified },
    items,
    sellers: [...sellers.values()],
    subtotalPaise,
    deliveryFeePaise: null,
    totalPaise: null,
    blockers,
    message: "Readiness check only. No order, stock, cart, parcel or payment data was changed.",
  });
});
