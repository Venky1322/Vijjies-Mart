const express = require("express");
const router = express.Router();
const Coupon = require("../models/Coupon");
const CouponUsage = require("../models/CouponUsage");
const Product = require("../models/Product");
const { verifyToken, isAdmin } = require("./authRoutes");
const {
  calculatePromotions,
  getEligibleCoupons,
} = require("../services/promotionService");
const {
  normalizeOrderItems,
  OrderValidationError,
  toPaise,
} = require("../services/orderPricing");

const parseOptionalNumber = (value, label, { integer = false } = {}) => {
  if (
    value == null ||
    (typeof value === "string" && value.trim() === "")
  ) return null;
  if (typeof value !== "string" && typeof value !== "number") {
    throw new OrderValidationError(`${label} must be a non-negative number`);
  }
  const parsed = Number(value);
  if (
    !Number.isFinite(parsed) ||
    parsed < 0 ||
    (integer && !Number.isSafeInteger(parsed))
  ) {
    throw new OrderValidationError(`${label} must be a non-negative${integer ? " whole" : ""} number`);
  }
  return parsed;
};

const parseDate = (value, label) => {
  if (value === "" || value == null) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    throw new OrderValidationError(`${label} is invalid`);
  }
  return date;
};

const validateCouponInput = (body, existing = {}) => {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new OrderValidationError("Coupon details are required");
  }
  const updates = {};
  const has = (key) => Object.prototype.hasOwnProperty.call(body, key);

  if (has("code") || !existing._id) {
    const code = String(body.code || "").trim().toUpperCase();
    if (!/^[A-Z0-9_-]{3,40}$/.test(code)) {
      throw new OrderValidationError("Coupon code must use 3-40 letters, numbers, hyphens, or underscores");
    }
    updates.code = code;
  }
  if (has("description") || !existing._id) {
    updates.description = String(body.description || "").trim();
  }
  if (has("discountType") || !existing._id) {
    const discountType = body.discountType || "percentage";
    if (discountType === "freeDelivery") {
      throw new OrderValidationError("Free-delivery coupons are unavailable until delivery pricing is configured");
    }
    if (!["percentage", "fixed"].includes(discountType)) {
      throw new OrderValidationError("Discount type must be percentage or fixed");
    }
    updates.discountType = discountType;
  }
  if (has("discountValue") || !existing._id) {
    const discountValue = parseOptionalNumber(body.discountValue, "Discount value");
    if (discountValue == null || discountValue <= 0) {
      throw new OrderValidationError("Discount value must be greater than zero");
    }
    updates.discountValue = discountValue;
  }

  for (const [field, label, integer] of [
    ["maxDiscount", "Maximum discount", false],
    ["minimumOrderAmount", "Minimum order amount", false],
    ["usageLimit", "Usage limit", true],
    ["perCustomerLimit", "Per-customer limit", true],
  ]) {
    if (has(field) || !existing._id) {
      updates[field] = parseOptionalNumber(body[field], label, { integer });
    }
  }

  for (const field of ["startDate", "expiryDate"]) {
    if (has(field) || !existing._id) {
      updates[field] = parseDate(body[field], field === "startDate" ? "Start date" : "Expiry date");
    }
  }

  for (const field of ["firstOrderOnly", "active"]) {
    if (has(field)) {
      if (typeof body[field] !== "boolean") {
        throw new OrderValidationError(`${field} must be a boolean`);
      }
      updates[field] = body[field];
    } else if (!existing._id) {
      updates[field] = false;
    }
  }
  if (has("freeDelivery") && body.freeDelivery !== false) {
    throw new OrderValidationError("Free-delivery coupons are unavailable until delivery pricing is configured");
  }
  if (has("stackable") && body.stackable !== false) {
    throw new OrderValidationError("Coupon stacking is disabled until stacking rules are configured");
  }
  updates.freeDelivery = false;
  updates.stackable = false;

  const merged = { ...existing, ...updates };
  if (
    merged.discountType === "percentage" &&
    Number(merged.discountValue) > 100
  ) {
    throw new OrderValidationError("Percentage discount cannot exceed 100%");
  }
  if (
    merged.startDate &&
    merged.expiryDate &&
    new Date(merged.expiryDate) < new Date(merged.startDate)
  ) {
    throw new OrderValidationError("Expiry date must be on or after the start date");
  }
  return updates;
};

router.post("/calculate", verifyToken, async (req, res) => {
  try {
    if (req.user.role !== "user") return res.status(403).json({ success: false, message: "Customer account required" });
    if (!Array.isArray(req.body.items) || req.body.items.length === 0) {
      throw new OrderValidationError("Cart items are required for coupon calculation");
    }
    const productIds = req.body.items.map((item) =>
      String(item?.productId ?? item?.id ?? "")
    );
    if (productIds.some((id) => !/^[a-f\d]{24}$/i.test(id))) {
      throw new OrderValidationError("Cart contains an invalid product");
    }
    const products = await Product.find({ _id: { $in: productIds } });
    const pricing = normalizeOrderItems(req.body.items, products);
    const result = await calculatePromotions({
      userEmail: req.user.email,
      subtotalPaise: pricing.subtotalPaise,
      couponCode: req.body.couponCode,
    });
    res.json({
      success: true,
      subtotal: result.subtotalPaise / 100,
      discount: result.discountPaise / 100,
      deliveryFee: result.deliveryFeePaise / 100,
      total: result.totalPaise / 100,
      couponCode: result.couponCode,
      firstOrderFreeDelivery: result.firstOrderFreeDelivery,
    });
  } catch (error) {
    if (error instanceof OrderValidationError) {
      return res.status(error.statusCode).json({ success: false, message: error.message });
    }
    console.error("Coupon calculation failed:", error);
    return res.status(500).json({ success: false, message: "Unable to calculate coupon pricing" });
  }
});

router.get("/available", verifyToken, async (req, res) => {
  try {
    if (req.user.role !== "user") return res.status(403).json({ success: false, message: "Customer account required" });
    const subtotal = Math.max(0, Number(req.query.subtotal) || 0);
    const coupons = await getEligibleCoupons(req.user.email, toPaise(subtotal));
    res.json({ success: true, coupons });
  } catch (error) {
    console.error("Unable to load available coupons:", error);
    res.status(500).json({ success: false, message: "Unable to load coupons" });
  }
});

router.get("/", verifyToken, isAdmin, async (req, res) => {
  try {
    const coupons = await Coupon.find().sort({ createdAt: -1 }).lean();
    const usage = await CouponUsage.aggregate([
      {
        $group: {
          _id: "$couponId",
          usageCount: {
            $sum: {
              $cond: [
                { $eq: [{ $ifNull: ["$status", "consumed"] }, "consumed"] },
                1,
                0,
              ],
            },
          },
          reservedUsageCount: {
            $sum: { $cond: [{ $eq: ["$status", "reserved"] }, 1, 0] },
          },
        },
      },
    ]);
    const usageMap = new Map(usage.map((entry) => [String(entry._id), entry]));
    res.json({
      success: true,
      coupons: coupons.map((coupon) => {
        const counts = usageMap.get(String(coupon._id));
        return {
          ...coupon,
          usageCount: counts?.usageCount || 0,
          reservedUsageCount: counts?.reservedUsageCount || 0,
        };
      }),
    });
  } catch (error) {
    console.error("Unable to load admin coupons:", error);
    res.status(500).json({ success: false, message: "Unable to load coupons" });
  }
});

router.post("/", verifyToken, isAdmin, async (req, res) => {
  try {
    const coupon = await Coupon.create(validateCouponInput(req.body));
    res.status(201).json({ success: true, coupon });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ success: false, message: "Coupon code already exists" });
    }
    if (error instanceof OrderValidationError) {
      return res.status(error.statusCode).json({ success: false, message: error.message });
    }
    console.error("Unable to create coupon:", error);
    return res.status(500).json({ success: false, message: "Unable to create coupon" });
  }
});

router.put("/:id", verifyToken, isAdmin, async (req, res) => {
  try {
    const existing = await Coupon.findById(req.params.id).lean();
    if (!existing) return res.status(404).json({ success: false, message: "Coupon not found" });
    const updates = validateCouponInput(req.body, existing);
    if (
      updates.usageLimit !== undefined &&
      updates.usageLimit !== null &&
      updates.usageLimit <
        Number(existing.usedCount || 0) + Number(existing.reservedCount || 0)
    ) {
      return res.status(409).json({
        success: false,
        message: "Usage limit cannot be lower than used and reserved coupon claims",
      });
    }
    const coupon = await Coupon.findByIdAndUpdate(req.params.id, updates, { new: true, runValidators: true });
    if (!coupon) return res.status(404).json({ success: false, message: "Coupon not found" });
    res.json({ success: true, coupon });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ success: false, message: "Coupon code already exists" });
    }
    if (error instanceof OrderValidationError) {
      return res.status(error.statusCode).json({ success: false, message: error.message });
    }
    console.error("Unable to update coupon:", error);
    return res.status(500).json({ success: false, message: "Unable to update coupon" });
  }
});

router.delete("/:id", verifyToken, isAdmin, async (req, res) => {
  const coupon = await Coupon.findOneAndDelete({
    _id: req.params.id,
    $or: [
      { reservedCount: 0 },
      { reservedCount: null },
      { reservedCount: { $exists: false } },
    ],
  });
  if (!coupon) {
    const exists = await Coupon.exists({ _id: req.params.id });
    return res.status(exists ? 409 : 404).json({
      success: false,
      message: exists
        ? "Coupon cannot be deleted while checkout claims are reserved"
        : "Coupon not found",
    });
  }
  res.json({ success: true });
});

module.exports = router;
