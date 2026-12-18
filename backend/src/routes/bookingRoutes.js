import { Router } from "express";
import { z } from "zod";

import { db } from "../config/database.js";
import { HTTP_STATUS, PARCEL_STATUSES, PAYMENT_METHODS, USER_ROLES } from "../config/constants.js";
import { requireAuth, allowRoles } from "../middleware/auth.js";

const router = Router();

const allowedCategories = [
  "PACKAGED_FOOD",
  "GRAINS_PULSES",
  "SPICES_MASALA",
  "PERSONAL_CARE",
  "HOME_CLEANING",
  "STATIONERY",
  "ELECTRONICS_ACCESSORIES",
  "HARDWARE_UTENSILS",
];

const phoneSchema = z.string().regex(/^[6-9]\d{9}$/);
const serviceAreaSchema = z.enum([
  "AMOUR",
  "BAISA",
  "BAISI",
  "BANMANKHI",
  "BARHARA_KOTHI",
  "BHAWANIPUR",
  "DAGARUA",
  "DHAMDAHA",
  "JALALGARH",
  "KASBA",
  "KRITYANAND_NAGAR",
  "PURNIA_EAST",
  "RUPAULI",
  "SRINAGAR",
]);
const bookingSchema = z.object({
  senderName: z.string().trim().min(2).max(100),
  senderPhone: phoneSchema,
  pickupArea: serviceAreaSchema,
  pickupPincode: z.string().regex(/^\d{6}$/),
  pickupAddress: z.string().trim().min(8).max(500),
  receiverName: z.string().trim().min(2).max(100),
  receiverPhone: phoneSchema,
  deliveryArea: serviceAreaSchema,
  deliveryPincode: z.string().regex(/^\d{6}$/),
  deliveryAddress: z.string().trim().min(8).max(500),
  itemCategory: z.enum(allowedCategories),
  itemDescription: z.string().trim().min(3).max(500),
  weightKg: z.number().positive().max(1000),
  paymentMethod: z.enum([PAYMENT_METHODS.CASH, PAYMENT_METHODS.UPI]),
}).strict();

router.post(
  "/",
  requireAuth,
  allowRoles(USER_ROLES.CUSTOMER, USER_ROLES.SELLER),
  (req, res) => {
    const parsed = bookingSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "Please check the parcel booking details.",
        errors: parsed.error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      });
    }

    // A Seller may create a parcel booking only after Owner approval activates
    // the account. customer_id records the authenticated booking owner for both
    // customer and seller-originated requests; seller_id enables Seller history.
    const allowedBookingRole = [USER_ROLES.CUSTOMER, USER_ROLES.SELLER].includes(req.auth.role);
    const bookingOwner = allowedBookingRole
      ? db.prepare("SELECT id, role, is_active FROM users WHERE id = ? AND role = ?")
        .get(req.auth.userId, req.auth.role)
      : null;
    if (!bookingOwner || bookingOwner.is_active !== 1) {
      return res.status(HTTP_STATUS.FORBIDDEN).json({
        success: false,
        message: "An active customer or Owner-approved seller account is required.",
      });
    }
    const sellerId = bookingOwner.role === USER_ROLES.SELLER ? bookingOwner.id : null;

    const year = new Date().getFullYear();
    const createBooking = db.transaction((data) => {
      db.prepare(
        "INSERT INTO tracking_sequences (year, last_value) VALUES (?, 1) ON CONFLICT(year) DO UPDATE SET last_value = last_value + 1",
      ).run(year);
      const sequence = db.prepare(
        "SELECT last_value FROM tracking_sequences WHERE year = ?",
      ).get(year).last_value;

      const trackingId = `NRK-${year}-${String(sequence).padStart(6, "0")}`;
      const insert = db.prepare(`
        INSERT INTO parcels (
          tracking_id, customer_id, seller_id, sender_name, sender_phone, pickup_area, pickup_pincode, pickup_address,
          receiver_name, receiver_phone, delivery_area, delivery_pincode, delivery_address, item_category,
          item_description, weight_kg, quoted_amount_paise, payment_method, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
      `).run(
        trackingId,
        bookingOwner.id,
        sellerId,
        data.senderName,
        data.senderPhone,
        data.pickupArea,
        data.pickupPincode,
        data.pickupAddress,
        data.receiverName,
        data.receiverPhone,
        data.deliveryArea,
        data.deliveryPincode,
        data.deliveryAddress,
        data.itemCategory,
        data.itemDescription,
        data.weightKg,
        data.paymentMethod,
        PARCEL_STATUSES.QUOTE_PENDING,
      );

      db.prepare(
        "INSERT INTO parcel_events (parcel_id, event_type, description, location, actor_user_id) VALUES (?, ?, ?, ?, ?)",
      ).run(
        insert.lastInsertRowid,
        PARCEL_STATUSES.QUOTE_PENDING,
        "Booking request received. Delivery price is awaiting Owner confirmation.",
        null,
        bookingOwner.id,
      );

      db.prepare(
        "INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address) VALUES (?, 'PARCEL_BOOKING_REQUESTED', 'PARCEL', ?, ?, ?)",
      ).run(
        bookingOwner.id,
        String(insert.lastInsertRowid),
        JSON.stringify({ trackingId, pickupArea: data.pickupArea, pickupPincode: data.pickupPincode, deliveryArea: data.deliveryArea, deliveryPincode: data.deliveryPincode, itemCategory: data.itemCategory, weightKg: data.weightKg }),
        req.ip,
      );

      return trackingId;
    });

    const trackingId = createBooking(parsed.data);
    return res.status(HTTP_STATUS.CREATED).json({
      success: true,
      message: "Parcel request created. Final price must be confirmed by NAJAKAT EXPRESS before payment or pickup.",
      trackingId,
      status: PARCEL_STATUSES.QUOTE_PENDING,
      quotedAmountPaise: 0,
      paymentStatus: "PENDING",
    });
  },
);

export default router;
