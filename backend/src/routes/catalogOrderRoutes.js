import { Router } from "express";
import { z } from "zod";

import { db } from "../config/database.js";
import { HTTP_STATUS, USER_ROLES } from "../config/constants.js";
import { allowRoles, requireAuth } from "../middleware/auth.js";

const router = Router();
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
