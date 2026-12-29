import { randomBytes } from "node:crypto";
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";

import { db } from "../config/database.js";
import { HTTP_STATUS, PARCEL, USER_ROLES } from "../config/constants.js";
import { allowRoles, requireAuth } from "../middleware/auth.js";

const router = Router();

const categories = ["PARCEL_DELAY", "PICKUP", "DELIVERY", "PAYMENT", "APP_TECHNICAL", "OTHER"];
const statuses = ["OPEN", "IN_REVIEW", "RESOLVED", "CLOSED"];

const supportCaseCreationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  keyGenerator: (req) => String(req.auth.userId),
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    success: false,
    message: "बहुत अधिक Support अनुरोध हुए हैं। कृपया 15 मिनट बाद फिर प्रयास करें।",
  },
});

const createCaseSchema = z.object({
  category: z.enum(categories),
  title: z.string().trim().min(4).max(120),
  description: z.string().trim().min(10).max(2000),
  trackingId: z.string().trim().regex(PARCEL.TRACKING_ID_PATTERN).optional(),
}).strict();

const listSchema = z.object({
  status: z.enum(statuses).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
}).strict();

const updateCaseSchema = z.object({
  status: z.enum(statuses),
  ownerNote: z.string().trim().max(1000).optional(),
  customerMessage: z.string().trim().min(4).max(500).optional(),
}).strict();

function publicCase(row, includeOwnerNote = false) {
  const result = {
    id: row.id,
    caseNumber: row.case_number,
    category: row.category,
    title: row.title,
    description: row.description,
    customerMessage: row.customer_message || null,
    status: row.status,
    trackingId: row.tracking_id || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
  if (includeOwnerNote) result.ownerNote = row.owner_note;
  return result;
}

const selectCases = `
  SELECT c.id, c.case_number, c.category, c.title, c.description, c.status,
         c.owner_note, c.customer_message, c.created_at, c.updated_at, p.tracking_id
  FROM support_cases c
  LEFT JOIN parcels p ON p.id = c.parcel_id
`;

router.post("/", requireAuth, allowRoles(USER_ROLES.CUSTOMER, USER_ROLES.SELLER, USER_ROLES.DELIVERY), supportCaseCreationLimiter, (req, res) => {
  const parsed = createCaseSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: "Invalid support case details.",
      errors: parsed.error.issues.map((issue) => ({ field: issue.path.join("."), message: issue.message })),
    });
  }

  let parcelId = null;
  if (parsed.data.trackingId) {
    const parcel = db.prepare(`
      SELECT id FROM parcels
      WHERE tracking_id = ?
        AND (customer_id = ? OR seller_id = ? OR delivery_partner_id = ?)
    `).get(parsed.data.trackingId, req.auth.userId, req.auth.userId, req.auth.userId);
    if (!parcel) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({
        success: false,
        message: "Parcel not found or not linked to your account.",
      });
    }
    parcelId = parcel.id;
  }

  const caseNumber = `SUP-${new Date().getUTCFullYear()}-${Date.now()}-${randomBytes(3).toString("hex").toUpperCase()}`;
  const createCase = db.transaction(() => {
    const insert = db.prepare(`
      INSERT INTO support_cases (case_number, user_id, parcel_id, category, title, description)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(caseNumber, req.auth.userId, parcelId, parsed.data.category, parsed.data.title, parsed.data.description);

    db.prepare(`
      INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address)
      VALUES (?, 'SUPPORT_CASE_CREATED', 'SUPPORT_CASE', ?, ?, ?)
    `).run(req.auth.userId, caseNumber, JSON.stringify({ category: parsed.data.category }), req.ip || null);

    return Number(insert.lastInsertRowid);
  });

  const caseId = createCase();
  const row = db.prepare(`${selectCases} WHERE c.id = ?`).get(caseId);

  return res.status(HTTP_STATUS.CREATED).json({
    success: true,
    supportCase: publicCase(row),
    message: "Support request submitted.",
  });
});

router.get("/", requireAuth, (req, res) => {
  const parsed = listSchema.safeParse(req.query);
  if (!parsed.success) {
    return res.status(HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: "Invalid support case filters.",
    });
  }

  const isOwner = req.auth.role === USER_ROLES.OWNER;
  const where = [];
  const params = [];
  if (!isOwner) {
    where.push("c.user_id = ?");
    params.push(req.auth.userId);
  }
  if (parsed.data.status) {
    where.push("c.status = ?");
    params.push(parsed.data.status);
  }
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const total = db.prepare(`
    SELECT COUNT(*) AS total
    FROM support_cases c
    ${whereSql}
  `).get(...params).total;

  const rows = db.prepare(`
    ${selectCases}
    ${whereSql}
    ORDER BY c.created_at DESC, c.id DESC
    LIMIT ? OFFSET ?
  `).all(...params, parsed.data.limit, parsed.data.offset);

  return res.status(HTTP_STATUS.OK).json({
    success: true,
    supportCases: rows.map((row) => publicCase(row, isOwner)),
    pagination: {
      limit: parsed.data.limit,
      offset: parsed.data.offset,
      total,
      hasMore: parsed.data.offset + rows.length < total,
    },
  });
});

router.patch(
  "/:caseId",
  requireAuth,
  allowRoles(USER_ROLES.OWNER),
  (req, res) => {
    const id = z.coerce.number().int().positive().safeParse(req.params.caseId);
    const parsed = updateCaseSchema.safeParse(req.body);
    if (!id.success || !parsed.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "Invalid support case update.",
      });
    }

    const updateCase = db.transaction(() => {
      // Read and validate the current state inside the write transaction so
      // concurrent Owner actions cannot bypass the terminal-state rules.
      const existing = db.prepare(
        "SELECT id, case_number, status FROM support_cases WHERE id = ?",
      ).get(id.data);
      if (!existing) return { kind: "NOT_FOUND" };

      if (existing.status === "CLOSED") {
        return { kind: "CONFLICT", message: "Closed support cases cannot be changed or reopened. Create a new request if further help is needed." };
      }
      if (parsed.data.status === "CLOSED" && existing.status !== "RESOLVED") {
        return { kind: "CONFLICT", message: "A support case must be resolved before it can be closed." };
      }
      if (existing.status === "RESOLVED" && parsed.data.status !== "RESOLVED" && parsed.data.status !== "CLOSED") {
        return { kind: "CONFLICT", message: "Resolved support cases cannot move back to an earlier status." };
      }

      db.prepare(`
        UPDATE support_cases
        SET status = ?,
            owner_note = CASE WHEN ? THEN ? ELSE owner_note END,
            customer_message = CASE WHEN ? THEN ? ELSE customer_message END,
            reviewed_by = ?, reviewed_at = datetime('now'),
            updated_at = datetime('now')
        WHERE id = ?
      `).run(
        parsed.data.status,
        parsed.data.ownerNote !== undefined ? 1 : 0,
        parsed.data.ownerNote ?? null,
        parsed.data.customerMessage !== undefined ? 1 : 0,
        parsed.data.customerMessage ?? null,
        req.auth.userId,
        id.data,
      );

      db.prepare(`
        INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address)
        VALUES (?, 'SUPPORT_CASE_UPDATED', 'SUPPORT_CASE', ?, ?, ?)
      `).run(
        req.auth.userId,
        existing.case_number,
        JSON.stringify({ status: parsed.data.status, ownerNoteProvided: parsed.data.ownerNote !== undefined, customerMessageProvided: parsed.data.customerMessage !== undefined }),
        req.ip || null,
      );
      return { kind: "UPDATED" };
    });

    const outcome = updateCase();
    if (outcome.kind === "NOT_FOUND") {
      return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: "Support case not found." });
    }
    if (outcome.kind === "CONFLICT") {
      return res.status(HTTP_STATUS.CONFLICT).json({ success: false, message: outcome.message });
    }

    const row = db.prepare(`${selectCases} WHERE c.id = ?`).get(id.data);
    return res.status(HTTP_STATUS.OK).json({
      success: true,
      supportCase: publicCase(row, true),
    });
  },
);

export default router;
