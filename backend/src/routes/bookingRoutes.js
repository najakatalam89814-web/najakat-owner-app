import { Router } from "express";
import { createHash, randomBytes } from "node:crypto";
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
const SERVICE_AREAS = ["PURNIA_EAST", "KASBA", "AMOUR", "BAISA", "BAISI", "BANMANKHI", "BARHARA_KOTHI", "BHAWANIPUR", "DAGARUA", "DHAMDAHA", "JALALGARH", "KRITYANAND_NAGAR", "RUPAULI", "SRINAGAR"];
const areaSchema = z.enum(SERVICE_AREAS);
const pinCodeSchema = z.string().regex(/^[0-9]{6}$/, "Enter a valid six-digit Indian PIN code.");

const bookingSchema = z.object({
  senderName: z.string().trim().min(2).max(100),
  senderPhone: phoneSchema,
  pickupAddress: z.string().trim().min(8).max(500),
  pickupLocality: z.string().trim().min(2).max(120),
  pickupPostOffice: z.string().trim().min(2).max(120),
  pickupArea: areaSchema,
  pickupPincode: pinCodeSchema,
  receiverName: z.string().trim().min(2).max(100),
  receiverPhone: phoneSchema,
  deliveryAddress: z.string().trim().min(8).max(500),
  deliveryLocality: z.string().trim().min(2).max(120),
  deliveryPostOffice: z.string().trim().min(2).max(120),
  deliveryArea: areaSchema,
  deliveryPincode: pinCodeSchema,
  itemCategory: z.enum(allowedCategories),
  itemDescription: z.string().trim().min(3).max(500),
  weightKg: z.number().positive().max(1000),
  paymentMethod: z.enum([PAYMENT_METHODS.CASH, PAYMENT_METHODS.UPI]),
  pickupLatitude: z.number().min(-90).max(90).optional(),
  pickupLongitude: z.number().min(-180).max(180).optional(),
  pickupLocationConsent: z.boolean().optional(),
  pickupAccuracyMeters: z.number().min(0).max(10000).optional(),
  deliveryLatitude: z.number().min(-90).max(90).optional(),
  deliveryLongitude: z.number().min(-180).max(180).optional(),
  deliveryLocationConsent: z.boolean().optional(),
  deliveryAccuracyMeters: z.number().min(0).max(10000).optional(),
}).strict().superRefine((data, context) => {
  const hasLatitude = data.pickupLatitude !== undefined;
  const hasLongitude = data.pickupLongitude !== undefined;
  if (hasLatitude !== hasLongitude) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["pickupLatitude"], message: "Both pickup GPS coordinates are required together." });
  }
  if (hasLatitude && data.pickupLocationConsent !== true) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["pickupLocationConsent"], message: "Explicit pickup location consent is required." });
  }
  if (!hasLatitude && data.pickupLocationConsent === true) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["pickupLocationConsent"], message: "Pickup coordinates are required when GPS consent is recorded." });
  }
  if (data.pickupAccuracyMeters !== undefined && !hasLatitude) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["pickupAccuracyMeters"], message: "Pickup accuracy requires GPS coordinates." });
  }
  const hasDeliveryLatitude = data.deliveryLatitude !== undefined;
  const hasDeliveryLongitude = data.deliveryLongitude !== undefined;
  if (hasDeliveryLatitude !== hasDeliveryLongitude) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["deliveryLatitude"], message: "Both delivery GPS coordinates are required together." });
  }
  if (hasDeliveryLatitude && data.deliveryLocationConsent !== true) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["deliveryLocationConsent"], message: "Explicit receiver delivery location consent is required." });
  }
  if (!hasDeliveryLatitude && data.deliveryLocationConsent === true) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["deliveryLocationConsent"], message: "Delivery coordinates are required when GPS consent is recorded." });
  }
  if (data.deliveryAccuracyMeters !== undefined && !hasDeliveryLatitude) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["deliveryAccuracyMeters"], message: "Delivery accuracy requires GPS coordinates." });
  }
});

router.get(
  "/serviceable-localities",
  requireAuth,
  allowRoles(USER_ROLES.CUSTOMER, USER_ROLES.SELLER),
  (req, res) => {
    const filters = z.object({
      block: areaSchema.optional(),
      locality: z.string().trim().min(2).max(120).optional(),
    }).strict().safeParse(req.query);
    if (!filters.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "प्रखंड या इलाके की जानकारी सही नहीं है।",
      });
    }
    const conditions = ["status = 'ACTIVE'"];
    const values = [];
    if (filters.data.block) {
      conditions.push("block_name = ?");
      values.push(filters.data.block.replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase()));
    }
    if (filters.data.locality) {
      conditions.push("locality_name = ? COLLATE NOCASE");
      values.push(filters.data.locality);
    }
    const localities = db.prepare(`SELECT locality_name AS localityName, block_name AS blockName,
      post_office_name AS postOfficeName, pincode
      FROM serviceable_localities WHERE ${conditions.join(" AND ")}
      ORDER BY locality_name COLLATE NOCASE, post_office_name COLLATE NOCASE LIMIT 500`).all(...values);
    return res.status(HTTP_STATUS.OK).json({ success: true, localities });
  },
);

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

    // Category selection alone is not enough: a user could otherwise describe
    // a prohibited perishable item under a permitted category. Reject clear
    // restricted-item terms in both English and Hindi before creating a parcel.
    const restrictedItemPattern = /\b(?:milk|curd|paneer|cheese|yogurt|yoghurt|meat|fish|egg|eggs|ice[ -]?cream|cooked[ -]?(?:food|meal|meals)|prepared[ -]?food|ready[ -]?to[ -]?eat|fresh[ -]?(?:fruit|fruits|vegetable|vegetables|produce))\b|दूध|दही|पनीर|मांस|मछली|अंडा|अंडे|आइस[ -]?क्रीम|पका[ -]?हुआ[ -]?खाना|ताज़?[ाी][ -]?(?:फल|सब्ज़ी|सब्जियां|सब्जियाँ)|ताज[ाी][ -]?(?:फल|सब्जी|सब्जियां|सब्जियाँ)|دودھ|دہی|پنیر|گوشت|مچھلی|انڈا|انڈے|آئس[ -]?کریم|پکا[ -]?ہوا[ -]?کھانا|تازہ[ -]?(?:پھل|سبزیاں|سبزی)/iu;
    if (restrictedItemPattern.test(parsed.data.itemDescription)) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json({
        success: false,
        message: "दूध, दही, पनीर, ताजा फल-सब्जी, मांस, मछली, अंडे, ice cream और पका हुआ खाना बुक नहीं किया जा सकता। केवल सुरक्षित non-perishable सामान दर्ज करें।",
      });
    }

    const bookingUser = db.prepare(
      "SELECT id, is_active, role FROM users WHERE id = ? AND role = ?",
    ).get(req.auth.userId, req.auth.role);
    if (!bookingUser || bookingUser.is_active !== 1) {
      return res.status(HTTP_STATUS.FORBIDDEN).json({
        success: false,
        message: "An active Customer or Owner-approved Seller account is required.",
      });
    }

    const activeCoverage = db.prepare(`
      SELECT id FROM serviceable_localities
      WHERE locality_name = ? COLLATE NOCASE
        AND block_name = ? COLLATE NOCASE
        AND post_office_name = ? COLLATE NOCASE
        AND pincode = ?
        AND status = 'ACTIVE'
      LIMIT 2
    `);
    const pickupCoverage = activeCoverage.all(parsed.data.pickupLocality, parsed.data.pickupArea, parsed.data.pickupPostOffice, parsed.data.pickupPincode);
    const deliveryCoverage = activeCoverage.all(parsed.data.deliveryLocality, parsed.data.deliveryArea, parsed.data.deliveryPostOffice, parsed.data.deliveryPincode);
    if (pickupCoverage.length !== 1 || deliveryCoverage.length !== 1) {
      return res.status(HTTP_STATUS.UNPROCESSABLE_ENTITY).json({
        success: false,
        message: "Pickup और delivery दोनों इलाके सत्यापित और चालू सूची में होने चाहिए। PIN अकेले से booking स्वीकार नहीं होगी।",
      });
    }

    let approvedSellerProfile = null;
    if (req.auth.role === USER_ROLES.SELLER) {
      approvedSellerProfile = db.prepare(
        "SELECT pickup_address, service_area, approval_status FROM seller_profiles WHERE user_id = ?",
      ).get(bookingUser.id);
      const approvedArea = {
  PURNIA_EAST: "Purnia East, Purnia",
  KASBA: "Kasba, Purnia",
  AMOUR: "Amour, Purnia",
  BAISA: "Baisa, Purnia",
  BAISI: "Baisi, Purnia",
  BANMANKHI: "Banmankhi, Purnia",
  BARHARA_KOTHI: "Barhara Kothi, Purnia",
  BHAWANIPUR: "Bhawanipur, Purnia",
  DAGARUA: "Dagarua, Purnia",
  DHAMDAHA: "Dhamdaha, Purnia",
  JALALGARH: "Jalalgarh, Purnia",
  KRITYANAND_NAGAR: "Krityanand Nagar, Purnia",
  RUPAULI: "Rupauli, Purnia",
  SRINAGAR: "Srinagar, Purnia",
      }[parsed.data.pickupArea];
      const normalizeAddress = (value) => value.trim().replace(/\s+/g, " ").toLocaleLowerCase("en-IN");
      if (
        !approvedSellerProfile ||
        approvedSellerProfile.approval_status !== "APPROVED" ||
        approvedSellerProfile.service_area !== approvedArea ||
        normalizeAddress(approvedSellerProfile.pickup_address) !== normalizeAddress(parsed.data.pickupAddress)
      ) {
        return res.status(HTTP_STATUS.FORBIDDEN).json({
          success: false,
          message: "Seller bookings must use the exact Owner-approved pickup address and service area. Update the profile and wait for Owner re-approval before booking from a new address.",
        });
      }
    }

    const year = new Date().getFullYear();
    const createBooking = db.transaction((data) => {
      // Account access or Seller approval can be revoked after initial checks.
      // Recheck them while holding the same write lock as parcel creation.
      const currentBookingUser = db.prepare(
        "SELECT is_active FROM users WHERE id = ? AND role = ?",
      ).get(bookingUser.id, req.auth.role);
      if (!currentBookingUser || currentBookingUser.is_active !== 1) {
        return { bookingUnavailable: true };
      }
      if (req.auth.role === USER_ROLES.SELLER) {
        const currentSellerProfile = db.prepare(
          "SELECT pickup_address, service_area, approval_status FROM seller_profiles WHERE user_id = ?",
        ).get(bookingUser.id);
        const normalizeAddress = (value) => value.trim().replace(/\s+/g, " ").toLocaleLowerCase("en-IN");
        if (
          !currentSellerProfile ||
          currentSellerProfile.approval_status !== "APPROVED" ||
          currentSellerProfile.service_area !== approvedSellerProfile.service_area ||
          normalizeAddress(currentSellerProfile.pickup_address) !== normalizeAddress(approvedSellerProfile.pickup_address) ||
          normalizeAddress(currentSellerProfile.pickup_address) !== normalizeAddress(data.pickupAddress)
        ) {
          return { bookingUnavailable: true };
        }
      }

      // Coverage can be deactivated after the initial form validation. Recheck
      // both endpoints under the same SQLite write lock as parcel creation.
      const currentPickupCoverage = activeCoverage.all(
        data.pickupLocality, data.pickupArea, data.pickupPostOffice, data.pickupPincode,
      );
      const currentDeliveryCoverage = activeCoverage.all(
        data.deliveryLocality, data.deliveryArea, data.deliveryPostOffice, data.deliveryPincode,
      );
      if (currentPickupCoverage.length !== 1 || currentDeliveryCoverage.length !== 1) {
        return { coverageInvalid: true };
      }

      db.prepare(
        "INSERT INTO tracking_sequences (year, last_value) VALUES (?, 1) ON CONFLICT(year) DO UPDATE SET last_value = last_value + 1",
      ).run(year);
      const sequence = db.prepare(
        "SELECT last_value FROM tracking_sequences WHERE year = ?",
      ).get(year).last_value;

      const trackingId = `NRK-${year}-${String(sequence).padStart(6, "0")}`;
      const publicTrackingToken = randomBytes(32).toString("base64url");
      const publicTrackingTokenHash = createHash("sha256").update(publicTrackingToken).digest("hex");
      const insert = db.prepare(`
        INSERT INTO parcels (
          tracking_id, customer_id, seller_id, sender_name, sender_phone, pickup_address,
          pickup_area, pickup_locality, pickup_post_office, pickup_pincode,
          receiver_name, receiver_phone, delivery_address,
          delivery_area, delivery_locality, delivery_post_office, delivery_pincode,
          item_category, item_description, weight_kg,
          quoted_amount_paise, payment_method, status, public_tracking_token_hash,
          pickup_latitude, pickup_longitude, pickup_location_consent, pickup_accuracy_meters,
          delivery_latitude, delivery_longitude, delivery_location_consent, delivery_accuracy_meters
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        trackingId,
        bookingUser.id,
        req.auth.role === USER_ROLES.SELLER ? bookingUser.id : null,
        data.senderName,
        data.senderPhone,
        data.pickupAddress,
        data.pickupArea,
        data.pickupLocality,
        data.pickupPostOffice,
        data.pickupPincode,
        data.receiverName,
        data.receiverPhone,
        data.deliveryAddress,
        data.deliveryArea,
        data.deliveryLocality,
        data.deliveryPostOffice,
        data.deliveryPincode,
        data.itemCategory,
        data.itemDescription,
        data.weightKg,
        data.paymentMethod,
        PARCEL_STATUSES.QUOTE_PENDING,
        publicTrackingTokenHash,
        data.pickupLatitude ?? null,
        data.pickupLongitude ?? null,
        data.pickupLocationConsent === true ? 1 : 0,
        data.pickupAccuracyMeters ?? null,
        data.deliveryLatitude ?? null,
        data.deliveryLongitude ?? null,
        data.deliveryLocationConsent === true ? 1 : 0,
        data.deliveryAccuracyMeters ?? null,
      );

      db.prepare(
        "INSERT INTO parcel_events (parcel_id, event_type, description, location, actor_user_id) VALUES (?, ?, ?, ?, ?)",
      ).run(
        insert.lastInsertRowid,
        PARCEL_STATUSES.QUOTE_PENDING,
        "Booking request received. Delivery price is awaiting Owner confirmation.",
        null,
        bookingUser.id,
      );

      db.prepare(
        "INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json, ip_address) VALUES (?, 'PARCEL_BOOKING_REQUESTED', 'PARCEL', ?, ?, ?)",
      ).run(
        bookingUser.id,
        String(insert.lastInsertRowid),
        JSON.stringify({
          trackingId,
          itemCategory: data.itemCategory,
          weightKg: data.weightKg,
          pickupArea: data.pickupArea,
          pickupLocality: data.pickupLocality,
          pickupPostOffice: data.pickupPostOffice,
          pickupPincode: data.pickupPincode,
          deliveryArea: data.deliveryArea,
          deliveryLocality: data.deliveryLocality,
          deliveryPostOffice: data.deliveryPostOffice,
          deliveryPincode: data.deliveryPincode,
        }),
        req.ip,
      );

      return { trackingId, publicTrackingToken };
    });

    const bookingResult = createBooking(parsed.data);
    if (bookingResult.bookingUnavailable) {
      return res.status(HTTP_STATUS.FORBIDDEN).json({
        success: false,
        message: "Account or Seller approval changed during booking. Please refresh and try again.",
      });
    }
    if (bookingResult.coverageInvalid) {
      return res.status(HTTP_STATUS.UNPROCESSABLE_ENTITY).json({
        success: false,
        message: "Booking coverage changed during submission. Please refresh the verified locality list and try again.",
      });
    }
    const { trackingId, publicTrackingToken } = bookingResult;
    return res.status(HTTP_STATUS.CREATED).json({
      success: true,
      message: req.auth.role === USER_ROLES.SELLER
        ? "Seller parcel request created. Final price must be confirmed by NAJAKAT EXPRESS before payment or pickup."
        : "Parcel request created. Final price must be confirmed by NAJAKAT EXPRESS before payment or pickup.",
      trackingId,
      publicTrackingToken,
      status: PARCEL_STATUSES.QUOTE_PENDING,
      quotedAmountPaise: 0,
      paymentStatus: "PENDING",
    });
  },
);

export default router;
