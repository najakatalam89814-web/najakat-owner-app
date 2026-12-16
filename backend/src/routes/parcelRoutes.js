import { Router } from "express";
import { z } from "zod";

import { db } from "../config/database.js";
import {
  DEFAULT_PAGINATION,
  HTTP_STATUS,
  PARCEL,
  PARCEL_STATUSES,
  USER_ROLES,
} from "../config/constants.js";
import { allowRoles, requireAuth } from "../middleware/auth.js";

const router = Router();

const trackingSchema = z.string().regex(PARCEL.TRACKING_ID_PATTERN);
const hubScanSchema = z.object({
  scanType: z.enum(["HUB_RECEIVED", "HUB_DISPATCHED"]),
  hubName: z.string().trim().min(2).max(100),
  weightKg: z.number().positive().max(1000),
  packageCondition: z.enum(["GOOD", "DAMAGED", "REPACK_REQUIRED"]),
}).strict();

function getParcelForRole(trackingId, auth) {
  if (auth.role === USER_ROLES.OWNER) {
    return db.prepare("SELECT * FROM parcels WHERE tracking_id = ?").get(trackingId);
  }

  if (auth.role === USER_ROLES.CUSTOMER) {
    return db.prepare(
      "SELECT * FROM parcels WHERE tracking_id = ? AND customer_id = ?",
    ).get(trackingId, auth.userId);
  }

  if (auth.role === USER_ROLES.SELLER) {
    return db.prepare(
      "SELECT * FROM parcels WHERE tracking_id = ? AND seller_id = ?",
    ).get(trackingId, auth.userId);
  }

  if (auth.role === USER_ROLES.DELIVERY) {
    return db.prepare(
      "SELECT * FROM parcels WHERE tracking_id = ? AND delivery_partner_id = ?",
    ).get(trackingId, auth.userId);
  }

  return undefined;
}

// Public tracking returns parcel progress only; it never exposes phone numbers or full addresses.
router.get("/track/:trackingId", (req, res) => {
  const parsed = trackingSchema.safeParse(req.params.trackingId);
  if (!parsed.success) {
    return res.status(HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: "Invalid tracking ID format.",
    });
  }

  const parcel = db.prepare(
    "SELECT tracking_id, status, item_category, created_at, updated_at, delivered_at FROM parcels WHERE tracking_id = ?",
  ).get(parsed.data);

  if (!parcel) {
    return res.status(HTTP_STATUS.NOT_FOUND).json({
      success: false,
      message: "Parcel not found.",
    });
  }

  const events = db.prepare(
    "SELECT event_type, description, location, created_at FROM parcel_events WHERE parcel_id = ? ORDER BY id ASC",
  ).all(db.prepare("SELECT id FROM parcels WHERE tracking_id = ?").get(parsed.data).id);

  return res.status(HTTP_STATUS.OK).json({
    success: true,
    parcel,
    events,
  });
});

router.get(
  "/",
  requireAuth,
  allowRoles(USER_ROLES.OWNER, USER_ROLES.CUSTOMER, USER_ROLES.SELLER, USER_ROLES.DELIVERY),
  (req, res) => {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || DEFAULT_PAGINATION.PAGE);
    const requestedLimit = Number.parseInt(req.query.limit, 10) || DEFAULT_PAGINATION.LIMIT;
    const limit = Math.min(Math.max(1, requestedLimit), DEFAULT_PAGINATION.MAX_LIMIT);
    const offset = (page - 1) * limit;

    let rows;
    if (req.auth.role === USER_ROLES.OWNER) {
      rows = db.prepare(
        "SELECT tracking_id, sender_name, receiver_name, item_category, weight_kg, status, payment_status, created_at FROM parcels ORDER BY id DESC LIMIT ? OFFSET ?",
      ).all(limit, offset);
    } else if (req.auth.role === USER_ROLES.CUSTOMER) {
      rows = db.prepare(
        "SELECT tracking_id, sender_name, receiver_name, item_category, weight_kg, status, payment_status, created_at FROM parcels WHERE customer_id = ? ORDER BY id DESC LIMIT ? OFFSET ?",
      ).all(req.auth.userId, limit, offset);
    } else if (req.auth.role === USER_ROLES.SELLER) {
      rows = db.prepare(
        "SELECT tracking_id, sender_name, receiver_name, item_category, weight_kg, status, payment_status, created_at FROM parcels WHERE seller_id = ? ORDER BY id DESC LIMIT ? OFFSET ?",
      ).all(req.auth.userId, limit, offset);
    } else {
      rows = db.prepare(
        "SELECT tracking_id, sender_name, receiver_name, item_category, weight_kg, status, payment_status, created_at FROM parcels WHERE delivery_partner_id = ? ORDER BY id DESC LIMIT ? OFFSET ?",
      ).all(req.auth.userId, limit, offset);
    }

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      page,
      limit,
      parcels: rows,
    });
  },
);

router.post(
  "/:trackingId/pickup-confirmation",
  requireAuth,
  allowRoles(USER_ROLES.DELIVERY),
  (req, res) => {
    const tracking = trackingSchema.safeParse(req.params.trackingId);
    if (!tracking.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({ success: false, message: "Invalid tracking ID format." });
    }

    const parcel = db.prepare(
      "SELECT * FROM parcels WHERE tracking_id = ? AND delivery_partner_id = ?",
    ).get(tracking.data, req.auth.userId);

    if (!parcel) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({ success: false, message: "Assigned parcel not found." });
    }
    if (parcel.status !== PARCEL_STATUSES.PICKUP_ASSIGNED) {
      return res.status(HTTP_STATUS.CONFLICT).json({
        success: false,
        message: "Only an assigned pickup can be confirmed.",
      });
    }

    const confirmPickup = db.transaction(() => {
      db.prepare(
        "UPDATE parcels SET status = ?, updated_at = datetime('now') WHERE id = ? AND delivery_partner_id = ?",
      ).run(PARCEL_STATUSES.PICKED_UP, parcel.id, req.auth.userId);

      db.prepare(
        "INSERT INTO parcel_events (parcel_id, event_type, description, location, actor_user_id) VALUES (?, ?, ?, ?, ?)",
      ).run(
        parcel.id,
        PARCEL_STATUSES.PICKED_UP,
        "Delivery partner confirmed parcel pickup.",
        null,
        req.auth.userId,
      );

      db.prepare(
        "INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address) VALUES (?, 'PARCEL_PICKED_UP', 'PARCEL', ?, ?, ?)",
      ).run(
        req.auth.userId,
        String(parcel.id),
        JSON.stringify({ trackingId: parcel.tracking_id }),
        req.ip,
      );
    });

    confirmPickup();
    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: "Parcel pickup confirmed. It must now be scanned at the hub.",
      trackingId: parcel.tracking_id,
      status: PARCEL_STATUSES.PICKED_UP,
    });
  },
);

router.post(
  "/:trackingId/hub-scan",
  requireAuth,
  allowRoles(USER_ROLES.OWNER),
  (req, res) => {
    const tracking = trackingSchema.safeParse(req.params.trackingId);
    const parsed = hubScanSchema.safeParse(req.body);

    if (!tracking.success || !parsed.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "Invalid tracking ID or hub scan details.",
        errors: parsed.success ? undefined : parsed.error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      });
    }

    const parcel = db.prepare("SELECT * FROM parcels WHERE tracking_id = ?").get(tracking.data);
    if (!parcel) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({
        success: false,
        message: "Parcel not found.",
      });
    }

    const { scanType, hubName, weightKg, packageCondition } = parsed.data;
    const latestScan = db.prepare(
      "SELECT scan_type FROM hub_scans WHERE parcel_id = ? ORDER BY id DESC LIMIT 1",
    ).get(parcel.id);

    if (scanType === "HUB_RECEIVED" && parcel.status !== PARCEL_STATUSES.PICKED_UP) {
      return res.status(HTTP_STATUS.CONFLICT).json({
        success: false,
        message: "Only a picked-up parcel can be received at the hub.",
      });
    }

    if (scanType === "HUB_DISPATCHED") {
      if (parcel.status !== PARCEL_STATUSES.HUB_RECEIVED || !latestScan || latestScan.scan_type !== "HUB_RECEIVED") {
        return res.status(HTTP_STATUS.CONFLICT).json({
          success: false,
          message: "Parcel must be received and scanned at the hub before dispatch.",
        });
      }
      if (packageCondition !== "GOOD") {
        return res.status(HTTP_STATUS.CONFLICT).json({
          success: false,
          message: "A damaged or repack-required parcel cannot be dispatched.",
        });
      }
    }

    const nextStatus = scanType === "HUB_RECEIVED"
      ? PARCEL_STATUSES.HUB_RECEIVED
      : PARCEL_STATUSES.OUT_FOR_DELIVERY;

    const saveScan = db.transaction(() => {
      db.prepare(
        "INSERT INTO hub_scans (parcel_id, scan_type, hub_name, scanned_by, weight_kg, package_condition) VALUES (?, ?, ?, ?, ?, ?)",
      ).run(parcel.id, scanType, hubName, req.auth.userId, weightKg, packageCondition);

      db.prepare(
        "UPDATE parcels SET status = ?, updated_at = datetime('now') WHERE id = ?",
      ).run(nextStatus, parcel.id);

      db.prepare(
        "INSERT INTO parcel_events (parcel_id, event_type, description, location, actor_user_id) VALUES (?, ?, ?, ?, ?)",
      ).run(
        parcel.id,
        nextStatus,
        scanType === "HUB_RECEIVED" ? "Parcel received and checked at hub." : "Parcel dispatched from hub for delivery.",
        hubName,
        req.auth.userId,
      );

      db.prepare(
        "INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address) VALUES (?, ?, 'PARCEL', ?, ?, ?)",
      ).run(
        req.auth.userId,
        scanType,
        String(parcel.id),
        JSON.stringify({ trackingId: parcel.tracking_id, weightKg, packageCondition, hubName }),
        req.ip,
      );
    });

    saveScan();

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      message: scanType === "HUB_RECEIVED" ? "Parcel hub receipt recorded." : "Parcel hub dispatch recorded.",
      trackingId: parcel.tracking_id,
      status: nextStatus,
    });
  },
);

router.get(
  "/:trackingId",
  requireAuth,
  allowRoles(USER_ROLES.OWNER, USER_ROLES.CUSTOMER, USER_ROLES.SELLER, USER_ROLES.DELIVERY),
  (req, res) => {
    const parsed = trackingSchema.safeParse(req.params.trackingId);
    if (!parsed.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "Invalid tracking ID format.",
      });
    }

    const parcel = getParcelForRole(parsed.data, req.auth);
    if (!parcel) {
      return res.status(HTTP_STATUS.NOT_FOUND).json({
        success: false,
        message: "Parcel not found.",
      });
    }

    const events = db.prepare(
      "SELECT event_type, description, location, created_at FROM parcel_events WHERE parcel_id = ? ORDER BY id ASC",
    ).all(parcel.id);

    return res.status(HTTP_STATUS.OK).json({
      success: true,
      parcel,
      events,
    });
  },
);

export default router;
