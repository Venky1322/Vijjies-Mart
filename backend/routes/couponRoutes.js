const express = require("express");
const router = express.Router();
const Coupon = require("../models/Coupon");
const CouponUsage = require("../models/CouponUsage");
const { verifyToken, isAdmin } = require("./authRoutes");
const { getEligibleCoupons } = require("../services/promotionService");
const { toPaise } = require("../services/orderPricing");
const { calculatePromotions } = require("../services/promotionService");

router.post("/calculate", verifyToken, async (req, res) => {
  try {
    if (req.user.role !== "user") return res.status(403).json({ success: false, message: "Customer account required" });
    const subtotal = Math.max(0, Number(req.body.subtotal) || 0);
    const result = await calculatePromotions({
      userEmail: req.user.email,
      userId: req.user.id,
      subtotalPaise: toPaise(subtotal),
      couponCode: req.body.couponCode,
      claimFreeDelivery: false,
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
    res.status(error.statusCode || 400).json({ success: false, message: error.message });
  }
});

router.get("/available", verifyToken, async (req, res) => {
  try {
    if (req.user.role !== "user") return res.status(403).json({ success: false, message: "Customer account required" });
    const subtotal = Math.max(0, Number(req.query.subtotal) || 0);
    const coupons = await getEligibleCoupons(req.user.email, toPaise(subtotal));
    res.json({ success: true, coupons });
  } catch (error) {
    res.status(500).json({ success: false, message: "Unable to load coupons" });
  }
});

router.get("/", verifyToken, isAdmin, async (req, res) => {
  const coupons = await Coupon.find().sort({ createdAt: -1 }).lean();
  const usage = await CouponUsage.aggregate([
    { $group: { _id: "$couponId", usageCount: { $sum: 1 } } },
  ]);
  const usageMap = new Map(usage.map((entry) => [String(entry._id), entry.usageCount]));
  res.json({ success: true, coupons: coupons.map((coupon) => ({ ...coupon, usageCount: usageMap.get(String(coupon._id)) || 0 })) });
});

router.post("/", verifyToken, isAdmin, async (req, res) => {
  try {
    const body = req.body;
    const coupon = await Coupon.create({
      code: String(body.code || "").trim().toUpperCase(),
      description: String(body.description || "").trim(),
      discountType: body.discountType || "percentage",
      discountValue: Number(body.discountValue || 0),
      maxDiscount: body.maxDiscount === "" || body.maxDiscount == null ? null : Number(body.maxDiscount),
      minimumOrderAmount: Number(body.minimumOrderAmount || 0),
      startDate: body.startDate ? new Date(body.startDate) : null,
      expiryDate: body.expiryDate ? new Date(body.expiryDate) : null,
      usageLimit: body.usageLimit === "" || body.usageLimit == null ? null : Number(body.usageLimit),
      perCustomerLimit: Number(body.perCustomerLimit ?? 1),
      firstOrderOnly: Boolean(body.firstOrderOnly),
      freeDelivery: Boolean(body.freeDelivery),
      stackable: Boolean(body.stackable),
      active: body.active !== false,
    });
    res.status(201).json({ success: true, coupon });
  } catch (error) {
    res.status(400).json({ success: false, message: error.code === 11000 ? "Coupon code already exists" : error.message });
  }
});

router.put("/:id", verifyToken, isAdmin, async (req, res) => {
  try {
    const updates = { ...req.body };
    if (updates.code) updates.code = String(updates.code).trim().toUpperCase();
    ["discountValue", "maxDiscount", "minimumOrderAmount", "usageLimit", "perCustomerLimit"].forEach((key) => {
      if (updates[key] !== undefined && updates[key] !== null && updates[key] !== "") updates[key] = Number(updates[key]);
    });
    const coupon = await Coupon.findByIdAndUpdate(req.params.id, updates, { new: true, runValidators: true });
    if (!coupon) return res.status(404).json({ success: false, message: "Coupon not found" });
    res.json({ success: true, coupon });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

router.delete("/:id", verifyToken, isAdmin, async (req, res) => {
  const coupon = await Coupon.findByIdAndDelete(req.params.id);
  if (!coupon) return res.status(404).json({ success: false, message: "Coupon not found" });
  res.json({ success: true });
});

module.exports = router;
