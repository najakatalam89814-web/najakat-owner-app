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
