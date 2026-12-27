import { Router } from "express";
import { z } from "zod";

import { db } from "../config/database.js";
import { HTTP_STATUS, USER_ROLES } from "../config/constants.js";
import { allowRoles, requireAuth } from "../middleware/auth.js";

const router = Router();
const fulfilmentActionSchema = z.object({
  expectedStatus: z.enum(["AWAITING_CONFIRMATION", "ACCEPTED", "PACKING"]),
  status: z.enum(["ACCEPTED", "PACKING", "READY_FOR_PICKUP", "CANCELLED"]),
  note: z.string().trim().min(5).max(300),
}).strict();

const pageSchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
}).strict();

function orderItems(orderId, sellerOrderId = null) {
  const rows = sellerOrderId === null
    ? db.prepare(`
        SELECT id, seller_order_id, seller_id, product_name_snapshot,
          sku_snapshot, unit_price_paise, quantity, line_total_paise,
          weight_grams_snapshot
        FROM catalog_order_items
        WHERE catalog_order_id = ?
        ORDER BY id
      `).all(orderId)
    : db.prepare(`
        SELECT id, seller_order_id, seller_id, product_name_snapshot,
          sku_snapshot, unit_price_paise, quantity, line_total_paise,
          weight_grams_snapshot
        FROM catalog_order_items
        WHERE catalog_order_id = ? AND seller_order_id = ?
        ORDER BY id
      `).all(orderId, sellerOrderId);
  return rows.map((row) => ({
    id: row.id,
    sellerOrderId: row.seller_order_id,
    sellerId: row.seller_id,
    productName: row.product_name_snapshot,
    sku: row.sku_snapshot,
    unitPricePaise: row.unit_price_paise,
    quantity: row.quantity,
    lineTotalPaise: row.line_total_paise,
    weightGrams: row.weight_grams_snapshot,
  }));
}

function customerOrderView(row) {
  const sellerOrders = db.prepare(`
    SELECT so.id, so.seller_id, so.status, so.subtotal_paise,
      so.created_at, so.updated_at, sp.business_name
    FROM seller_fulfilment_orders so
    JOIN seller_profiles sp ON sp.user_id = so.seller_id
    WHERE so.catalog_order_id = ?
    ORDER BY so.id
  `).all(row.id).map((sellerOrder) => ({
    id: sellerOrder.id,
    sellerId: sellerOrder.seller_id,
    sellerName: sellerOrder.business_name,
    status: sellerOrder.status,
    subtotalPaise: sellerOrder.subtotal_paise,
    items: orderItems(row.id, sellerOrder.id),
    createdAt: sellerOrder.created_at,
    updatedAt: sellerOrder.updated_at,
  }));
  return {
    id: row.id,
    orderNumber: row.order_number,
    status: row.status,
    paymentMethod: row.payment_method,
    paymentStatus: row.payment_status,
    subtotalPaise: row.subtotal_paise,
    deliveryFeePaise: row.delivery_fee_paise,
    totalPaise: row.total_paise,
    delivery: {
      receiverName: row.receiver_name,
      receiverPhone: row.receiver_phone,
      address: row.delivery_address,
      locality: row.delivery_locality,
      pincode: row.delivery_pincode,
    },
    sellerOrders,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function sellerOrderView(row) {
  return {
    id: row.seller_order_id,
    orderNumber: row.order_number,
    orderStatus: row.order_status,
    fulfilmentStatus: row.fulfilment_status,
    paymentMethod: row.payment_method,
    paymentStatus: row.payment_status,
    subtotalPaise: row.seller_subtotal_paise,
    customer: {
      name: row.receiver_name,
      phone: row.receiver_phone,
      address: row.delivery_address,
      locality: row.delivery_locality,
      pincode: row.delivery_pincode,
    },
    items: orderItems(row.catalog_order_id, row.seller_order_id),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

router.get("/customer/orders", requireAuth, allowRoles(USER_ROLES.CUSTOMER), (req, res) => {
  const parsed = pageSchema.safeParse(req.query);
  if (!parsed.success) return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: "Invalid order filters." });
  const { limit, offset } = parsed.data;
  const rows = db.prepare(`
    SELECT * FROM catalog_orders
    WHERE customer_id = ?
    ORDER BY created_at DESC, id DESC
    LIMIT ? OFFSET ?
  `).all(req.auth.userId, limit, offset);
  const total = db.prepare(
    "SELECT COUNT(*) AS total FROM catalog_orders WHERE customer_id = ?",
  ).get(req.auth.userId).total;
  return res.status(HTTP_STATUS.OK).json({
    success: true,
    orders: rows.map(customerOrderView),
    pagination: { limit, offset, total, hasMore: offset + rows.length < total },
  });
});

router.get("/customer/orders/:orderId", requireAuth, allowRoles(USER_ROLES.CUSTOMER), (req, res) => {
  const id = z.coerce.number().int().positive().safeParse(req.params.orderId);
  if (!id.success) return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: "Invalid order ID." });
  const row = db.prepare(
    "SELECT * FROM catalog_orders WHERE id = ? AND customer_id = ?",
  ).get(id.data, req.auth.userId);
  if (!row) return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: "Order not found." });
  return res.status(HTTP_STATUS.OK).json({ success: true, order: customerOrderView(row) });
});

router.get("/seller/orders", requireAuth, allowRoles(USER_ROLES.SELLER), (req, res) => {
  const parsed = pageSchema.safeParse(req.query);
  if (!parsed.success) return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: "Invalid order filters." });
  const { limit, offset } = parsed.data;
  const rows = db.prepare(`
    SELECT so.id AS seller_order_id, so.catalog_order_id, so.status AS fulfilment_status,
      so.subtotal_paise AS seller_subtotal_paise, so.created_at, so.updated_at,
      o.order_number, o.status AS order_status, o.payment_method, o.payment_status,
      o.receiver_name, o.receiver_phone, o.delivery_address, o.delivery_locality, o.delivery_pincode
    FROM seller_fulfilment_orders so
    JOIN catalog_orders o ON o.id = so.catalog_order_id
    WHERE so.seller_id = ?
    ORDER BY so.created_at DESC, so.id DESC
    LIMIT ? OFFSET ?
  `).all(req.auth.userId, limit, offset);
  const total = db.prepare(
    "SELECT COUNT(*) AS total FROM seller_fulfilment_orders WHERE seller_id = ?",
  ).get(req.auth.userId).total;
  return res.status(HTTP_STATUS.OK).json({
    success: true,
    orders: rows.map(sellerOrderView),
    pagination: { limit, offset, total, hasMore: offset + rows.length < total },
  });
});

router.patch("/seller/orders/:orderId/fulfilment", requireAuth, allowRoles(USER_ROLES.SELLER), (req, res) => {
  const id = z.coerce.number().int().positive().safeParse(req.params.orderId);
  const actionKey = z.string().trim().min(8).max(120).safeParse(req.get("Idempotency-Key") || "");
  const parsed = fulfilmentActionSchema.safeParse(req.body);
  if (!id.success || !actionKey.success || !parsed.success) {
    return res.status(HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: "Valid order ID, Idempotency-Key, expected status, next status and a note of at least 5 characters are required.",
    });
  }

  const allowedNext = {
    AWAITING_CONFIRMATION: ["ACCEPTED", "CANCELLED"],
    ACCEPTED: ["PACKING"],
    PACKING: ["READY_FOR_PICKUP"],
  };
  if (!allowedNext[parsed.data.expectedStatus]?.includes(parsed.data.status)) {
    return res.status(HTTP_STATUS.CONFLICT).json({
      success: false, message: "This Seller fulfilment status transition is not allowed.",
    });
  }

  const outcome = db.transaction(() => {
    const existingEvent = db.prepare(`
      SELECT from_status, to_status, note
      FROM seller_fulfilment_events
      WHERE seller_order_id = ? AND idempotency_key = ?
    `).get(id.data, actionKey.data);
    if (existingEvent) {
      if (existingEvent.from_status === parsed.data.expectedStatus
        && existingEvent.to_status === parsed.data.status
        && existingEvent.note === parsed.data.note) {
        return { kind: "REPLAY", status: existingEvent.to_status };
      }
      return { kind: "KEY_CONFLICT" };
    }

    const row = db.prepare(`
      SELECT so.id, so.seller_id, so.status, so.catalog_order_id
      FROM seller_fulfilment_orders so
      WHERE so.id = ? AND so.seller_id = ?
    `).get(id.data, req.auth.userId);
    if (!row) return { kind: "NOT_FOUND" };
    if (row.status !== parsed.data.expectedStatus) return { kind: "STALE", status: row.status };

    if (parsed.data.status === "READY_FOR_PICKUP") {
      const pickup = db.prepare(`
        SELECT 1
        FROM seller_pickup_locations l
        JOIN serviceable_localities s ON s.id = l.serviceable_locality_id
        WHERE l.seller_id = ? AND l.is_current = 1
          AND l.status = 'APPROVED' AND s.status = 'ACTIVE'
      `).get(req.auth.userId);
      const itemCount = db.prepare(`
        SELECT COUNT(*) AS count
        FROM catalog_order_items
        WHERE seller_order_id = ? AND catalog_order_id = ?
          AND seller_id = ? AND weight_grams_snapshot > 0
      `).get(row.id, row.catalog_order_id, req.auth.userId).count;
      if (!pickup) return { kind: "PICKUP_NOT_APPROVED" };
      if (itemCount < 1) return { kind: "NO_ITEMS" };
    }

    const changed = db.prepare(`
      UPDATE seller_fulfilment_orders
      SET status = ?, updated_at = datetime('now')
      WHERE id = ? AND seller_id = ? AND status = ?
    `).run(parsed.data.status, row.id, req.auth.userId, parsed.data.expectedStatus);
    if (changed.changes !== 1) return { kind: "STALE" };

    db.prepare(`
      INSERT INTO seller_fulfilment_events
        (seller_order_id, seller_id, idempotency_key, from_status, to_status, note, actor_user_id)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(row.id, req.auth.userId, actionKey.data, row.status,
      parsed.data.status, parsed.data.note, req.auth.userId);
    db.prepare(`
      INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address)
      VALUES (?, 'SELLER_FULFILMENT_STATUS_CHANGED', 'SELLER_FULFILMENT_ORDER', ?, ?, ?)
    `).run(req.auth.userId, String(row.id), JSON.stringify({
      catalogOrderId: row.catalog_order_id,
      fromStatus: row.status,
      toStatus: parsed.data.status,
      idempotencyKey: actionKey.data,
      note: parsed.data.note,
    }), req.ip || null);
    return { kind: "UPDATED", status: parsed.data.status };
  }).immediate();

  if (outcome.kind === "NOT_FOUND") {
    return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: "Order not found." });
  }
  if (outcome.kind === "KEY_CONFLICT") {
    return res.status(HTTP_STATUS.CONFLICT).json({ success: false, message: "This Idempotency-Key was already used for a different action." });
  }
  if (outcome.kind === "STALE") {
    return res.status(HTTP_STATUS.CONFLICT).json({ success: false, message: "Order status has changed. Refresh the order before trying again.", currentStatus: outcome.status });
  }
  if (outcome.kind === "PICKUP_NOT_APPROVED") {
    return res.status(HTTP_STATUS.UNPROCESSABLE_ENTITY).json({ success: false, message: "Owner-approved active Seller pickup address is required before marking ready for pickup." });
  }
  if (outcome.kind === "NO_ITEMS") {
    return res.status(HTTP_STATUS.UNPROCESSABLE_ENTITY).json({ success: false, message: "An order with verified item lines is required before marking ready for pickup." });
  }
  return res.status(HTTP_STATUS.OK).json({
    success: true,
    status: outcome.status,
    replayed: outcome.kind === "REPLAY",
    parcelCreated: false,
    message: outcome.kind === "REPLAY" ? "This action was already applied." : "Seller fulfilment status updated and audited.",
  });
});

router.get("/seller/orders/:orderId", requireAuth, allowRoles(USER_ROLES.SELLER), (req, res) => {
  const id = z.coerce.number().int().positive().safeParse(req.params.orderId);
  if (!id.success) return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: "Invalid order ID." });
  const row = db.prepare(`
    SELECT so.id AS seller_order_id, so.catalog_order_id, so.status AS fulfilment_status,
      so.subtotal_paise AS seller_subtotal_paise, so.created_at, so.updated_at,
      o.order_number, o.status AS order_status, o.payment_method, o.payment_status,
      o.receiver_name, o.receiver_phone, o.delivery_address, o.delivery_locality, o.delivery_pincode
    FROM seller_fulfilment_orders so
    JOIN catalog_orders o ON o.id = so.catalog_order_id
    WHERE so.id = ? AND so.seller_id = ?
  `).get(id.data, req.auth.userId);
  if (!row) return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: "Order not found." });
  return res.status(HTTP_STATUS.OK).json({ success: true, order: sellerOrderView(row) });
});

export default router;
