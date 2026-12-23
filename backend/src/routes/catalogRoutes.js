import { Router } from "express";
import { z } from "zod";

import { db } from "../config/database.js";
import { HTTP_STATUS, USER_ROLES } from "../config/constants.js";
import { allowRoles, requireAuth } from "../middleware/auth.js";

const router = Router();

const productSchema = z.object({
  name: z.string().trim().min(3).max(120),
  description: z.string().trim().min(10).max(3000),
  category: z.enum([
    "GROCERY_PACKAGED", "SPICES", "PERSONAL_CARE", "HOME_CLEANING",
    "STATIONERY", "MOBILE_ACCESSORIES", "ELECTRONICS_ACCESSORIES",
    "HARDWARE", "KITCHEN_UTENSILS", "CLOTHING", "FOOTWEAR",
    "HOME_LIVING", "BOOKS", "TOYS", "OTHER",
  ]),
  sku: z.string().trim().max(64).optional().nullable(),
  pricePaise: z.number().int().positive().max(100000000),
  compareAtPricePaise: z.number().int().positive().max(100000000).optional().nullable(),
  stockQuantity: z.number().int().min(0).max(1000000),
  weightGrams: z.number().int().positive().max(1000000),
  imageUrls: z.array(z.string().url().max(2048).refine((value) => value.startsWith("https://"), "Images must use HTTPS.")).max(5).default([]),
}).strict().superRefine((value, context) => {
  if (value.compareAtPricePaise !== undefined && value.compareAtPricePaise !== null &&
      value.compareAtPricePaise < value.pricePaise) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["compareAtPricePaise"],
      message: "Compare-at price must not be lower than the selling price.",
    });
  }
});

const paginationSchema = z.object({
  q: z.string().trim().max(100).optional(),
  category: z.string().trim().max(64).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
}).strict();

function sellerIsApproved(userId) {
  return Boolean(db.prepare(`
    SELECT 1 FROM users u
    JOIN seller_profiles sp ON sp.user_id = u.id
    WHERE u.id = ? AND u.role = 'SELLER' AND u.is_active = 1
      AND sp.approval_status = 'APPROVED'
  `).get(userId));
}

function productView(row) {
  return {
    id: row.id,
    sellerId: row.seller_id,
    sellerName: row.business_name || undefined,
    name: row.name,
    description: row.description,
    category: row.category,
    sku: row.sku,
    pricePaise: row.price_paise,
    compareAtPricePaise: row.compare_at_price_paise,
    stockQuantity: row.stock_quantity,
    weightGrams: row.weight_grams,
    imageUrls: JSON.parse(row.image_urls_json),
    status: row.status,
    reviewNote: row.review_note,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

router.get("/catalog/products", (req, res) => {
  const parsed = paginationSchema.safeParse(req.query);
  if (!parsed.success) {
    return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: "Invalid catalog filters." });
  }
  const { q, category, limit, offset } = parsed.data;
  const filters = ["p.status = 'ACTIVE'", "u.is_active = 1", "sp.approval_status = 'APPROVED'", "p.stock_quantity > 0"];
  const values = [];
  if (category) {
    filters.push("p.category = ?");
    values.push(category);
  }
  if (q) {
    filters.push("(p.name LIKE ? OR p.description LIKE ?)");
    values.push(`%${q}%`, `%${q}%`);
  }
  const where = filters.join(" AND ");
  const total = db.prepare(`
    SELECT COUNT(*) AS total FROM catalog_products p
    JOIN users u ON u.id = p.seller_id
    JOIN seller_profiles sp ON sp.user_id = p.seller_id
    WHERE ${where}
  `).get(...values).total;
  const rows = db.prepare(`
    SELECT p.*, sp.business_name FROM catalog_products p
    JOIN users u ON u.id = p.seller_id
    JOIN seller_profiles sp ON sp.user_id = p.seller_id
    WHERE ${where}
    ORDER BY p.created_at DESC, p.id DESC LIMIT ? OFFSET ?
  `).all(...values, limit, offset);
  return res.status(HTTP_STATUS.OK).json({
    success: true,
    products: rows.map(productView),
    pagination: { limit, offset, total, hasMore: offset + rows.length < total },
  });
});

router.get("/catalog/products/:id", (req, res) => {
  const id = z.coerce.number().int().positive().safeParse(req.params.id);
  if (!id.success) return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: "Invalid product ID." });
  const row = db.prepare(`
    SELECT p.*, sp.business_name FROM catalog_products p
    JOIN users u ON u.id = p.seller_id
    JOIN seller_profiles sp ON sp.user_id = p.seller_id
    WHERE p.id = ? AND p.status = 'ACTIVE' AND p.stock_quantity > 0
      AND u.is_active = 1 AND sp.approval_status = 'APPROVED'
  `).get(id.data);
  if (!row) return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: "Product not found." });
  return res.status(HTTP_STATUS.OK).json({ success: true, product: productView(row) });
});

router.get("/seller/products", requireAuth, allowRoles(USER_ROLES.SELLER), (req, res) => {
  const rows = db.prepare(
    "SELECT * FROM catalog_products WHERE seller_id = ? ORDER BY updated_at DESC, id DESC LIMIT 100",
  ).all(req.auth.userId);
  return res.status(HTTP_STATUS.OK).json({ success: true, products: rows.map(productView) });
});

router.post("/seller/products", requireAuth, allowRoles(USER_ROLES.SELLER), (req, res) => {
  if (!sellerIsApproved(req.auth.userId)) {
    return res.status(HTTP_STATUS.FORBIDDEN).json({ success: false, message: "An active Owner-approved Seller account is required." });
  }
  const parsed = productSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: "Enter valid product details. Use HTTPS image links and a valid price, stock and weight.",
      errors: parsed.error.issues.map(({ path, message }) => ({ field: path.join("."), message })),
    });
  }
  const data = parsed.data;
  try {
    const result = db.transaction(() => {
      const inserted = db.prepare(`
        INSERT INTO catalog_products (
          seller_id, name, description, category, sku, price_paise,
          compare_at_price_paise, stock_quantity, weight_grams, image_urls_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        req.auth.userId, data.name, data.description, data.category, data.sku || null,
        data.pricePaise, data.compareAtPricePaise ?? null, data.stockQuantity,
        data.weightGrams, JSON.stringify(data.imageUrls),
      );
      const id = Number(inserted.lastInsertRowid);
      db.prepare(`
        INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address)
        VALUES (?, 'CATALOG_PRODUCT_SUBMITTED', 'CATALOG_PRODUCT', ?, ?, ?)
      `).run(req.auth.userId, String(id), JSON.stringify({
        category: data.category, pricePaise: data.pricePaise, stockQuantity: data.stockQuantity,
      }), req.ip || null);
      return id;
    })();
    const row = db.prepare("SELECT * FROM catalog_products WHERE id = ?").get(result);
    return res.status(HTTP_STATUS.CREATED).json({
      success: true, product: productView(row),
      message: "Product submitted. It will appear in the customer catalog only after Owner approval.",
    });
  } catch (error) {
    if (String(error?.message || "").includes("UNIQUE")) {
      return res.status(HTTP_STATUS.CONFLICT).json({ success: false, message: "This SKU is already used in your store." });
    }
    throw error;
  }
});

router.patch("/seller/products/:id", requireAuth, allowRoles(USER_ROLES.SELLER), (req, res) => {
  if (!sellerIsApproved(req.auth.userId)) {
    return res.status(HTTP_STATUS.FORBIDDEN).json({ success: false, message: "An active Owner-approved Seller account is required." });
  }
  const id = z.coerce.number().int().positive().safeParse(req.params.id);
  const parsed = productSchema.safeParse(req.body);
  if (!id.success || !parsed.success) {
    return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: "Invalid product ID or product details." });
  }
  const existing = db.prepare(
    "SELECT id, status FROM catalog_products WHERE id = ? AND seller_id = ?",
  ).get(id.data, req.auth.userId);
  if (!existing) return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: "Product not found in your store." });
  if (existing.status === "ARCHIVED") {
    return res.status(HTTP_STATUS.CONFLICT).json({ success: false, message: "Archived products cannot be edited." });
  }
  const data = parsed.data;
  try {
    db.transaction(() => {
      db.prepare(`
        UPDATE catalog_products SET
          name = ?, description = ?, category = ?, sku = ?, price_paise = ?,
          compare_at_price_paise = ?, stock_quantity = ?, weight_grams = ?,
          image_urls_json = ?, status = 'PENDING_REVIEW', review_note = NULL,
          reviewed_by = NULL, reviewed_at = NULL, updated_at = datetime('now')
        WHERE id = ? AND seller_id = ?
      `).run(
        data.name, data.description, data.category, data.sku || null, data.pricePaise,
        data.compareAtPricePaise ?? null, data.stockQuantity, data.weightGrams,
        JSON.stringify(data.imageUrls), id.data, req.auth.userId,
      );
      db.prepare(`
        INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address)
        VALUES (?, 'CATALOG_PRODUCT_RESUBMITTED', 'CATALOG_PRODUCT', ?, ?, ?)
      `).run(req.auth.userId, String(id.data), JSON.stringify({
        category: data.category, pricePaise: data.pricePaise, stockQuantity: data.stockQuantity,
      }), req.ip || null);
    })();
    const row = db.prepare("SELECT * FROM catalog_products WHERE id = ?").get(id.data);
    return res.status(HTTP_STATUS.OK).json({
      success: true, product: productView(row),
      message: "Changes saved and sent for Owner review. The product is hidden from customers until approval.",
    });
  } catch (error) {
    if (String(error?.message || "").includes("UNIQUE")) {
      return res.status(HTTP_STATUS.CONFLICT).json({ success: false, message: "This SKU is already used in your store." });
    }
    throw error;
  }
});

router.get("/owner/catalog/pending", requireAuth, allowRoles(USER_ROLES.OWNER), (req, res) => {
  const rows = db.prepare(`
    SELECT p.*, sp.business_name FROM catalog_products p
    JOIN users u ON u.id = p.seller_id
    JOIN seller_profiles sp ON sp.user_id = p.seller_id
    WHERE p.status = 'PENDING_REVIEW'
    ORDER BY p.created_at ASC, p.id ASC LIMIT 100
  `).all();
  return res.status(HTTP_STATUS.OK).json({ success: true, products: rows.map(productView) });
});

router.patch("/owner/catalog/:id/review", requireAuth, allowRoles(USER_ROLES.OWNER), (req, res) => {
  const id = z.coerce.number().int().positive().safeParse(req.params.id);
  const parsed = z.object({
    decision: z.enum(["APPROVE", "REJECT"]),
    note: z.string().trim().max(500).optional().default(""),
  }).strict().safeParse(req.body);
  if (!id.success || !parsed.success) {
    return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: "Choose APPROVE or REJECT and enter a valid review note." });
  }
  const product = db.prepare(
    "SELECT id, seller_id, status FROM catalog_products WHERE id = ?",
  ).get(id.data);
  if (!product) return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: "Product not found." });
  if (product.status !== "PENDING_REVIEW") {
    return res.status(HTTP_STATUS.CONFLICT).json({ success: false, message: "Only products awaiting review can be approved or rejected." });
  }
  const nextStatus = parsed.data.decision === "APPROVE" ? "ACTIVE" : "REJECTED";
  db.transaction(() => {
    db.prepare(`
      UPDATE catalog_products SET status = ?, review_note = ?, reviewed_by = ?,
        reviewed_at = datetime('now'), updated_at = datetime('now')
      WHERE id = ? AND status = 'PENDING_REVIEW'
    `).run(nextStatus, parsed.data.note || null, req.auth.userId, id.data);
    db.prepare(`
      INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address)
      VALUES (?, ?, 'CATALOG_PRODUCT', ?, ?, ?)
    `).run(
      req.auth.userId,
      parsed.data.decision === "APPROVE" ? "CATALOG_PRODUCT_APPROVED" : "CATALOG_PRODUCT_REJECTED",
      String(id.data),
      JSON.stringify({ sellerId: product.seller_id, note: parsed.data.note }),
      req.ip || null,
    );
  })();
  return res.status(HTTP_STATUS.OK).json({
    success: true, productId: id.data, status: nextStatus,
    message: nextStatus === "ACTIVE" ? "Product approved and visible in customer catalog." : "Product rejected and hidden from customer catalog.",
  });
});

export default router;
