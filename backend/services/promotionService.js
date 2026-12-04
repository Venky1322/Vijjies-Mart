const mongoose = require("mongoose");
const Coupon = require("../models/Coupon");
const CouponUsage = require("../models/CouponUsage");
const Order = require("../models/Order");
const User = require("../models/User");
const { OrderValidationError, toPaise, fromPaise } = require("./orderPricing");

const getEligibleCoupons = async (userEmail, subtotalPaise) => {
  const now = new Date();
  const email = String(userEmail).toLowerCase().trim();
  const usageCounts = await CouponUsage.aggregate([
    { $match: { userEmail: email } },
    { $group: { _id: "$couponId", count: { $sum: 1 } } },
  ]);
  const counts = new Map(usageCounts.map((entry) => [String(entry._id), entry.count]));
  const orderCount = await Order.countDocuments({ userEmail: email });
  const coupons = await Coupon.find({ active: true }).sort({ createdAt: -1 }).lean();

  return coupons
    .filter((coupon) => {
      if (coupon.startDate && now < new Date(coupon.startDate)) return false;
      if (coupon.expiryDate && now > new Date(coupon.expiryDate)) return false;
      if (subtotalPaise < toPaise(coupon.minimumOrderAmount || 0)) return false;
      if (coupon.usageLimit != null && coupon.usedCount >= coupon.usageLimit) return false;
      if (coupon.perCustomerLimit != null && (counts.get(String(coupon._id)) || 0) >= coupon.perCustomerLimit) return false;
      if (coupon.firstOrderOnly && orderCount > 0) return false;
      return true;
    })
    .map((coupon) => ({
      id: coupon._id,
      code: coupon.code,
      description: coupon.description,
      discountType: coupon.discountType,
      discountValue: coupon.discountValue,
      maxDiscount: coupon.maxDiscount,
      minimumOrderAmount: coupon.minimumOrderAmount,
      startDate: coupon.startDate,
      expiryDate: coupon.expiryDate,
      freeDelivery: coupon.freeDelivery,
      firstOrderOnly: coupon.firstOrderOnly,
    }));
};

const calculatePromotions = async ({ userEmail, userId, subtotalPaise, couponCode, claimFreeDelivery = true }) => {
  let couponDiscountPaise = 0;
  let coupon = null;
  const email = String(userEmail).toLowerCase().trim();

  if (couponCode) {
    const code = String(couponCode).trim().toUpperCase();
    coupon = await Coupon.findOne({ code, active: true });
    if (!coupon) throw new OrderValidationError("Coupon is invalid or no longer available");

    const now = new Date();
    if (coupon.startDate && now < coupon.startDate) throw new OrderValidationError("Coupon is not active yet");
    if (coupon.expiryDate && now > coupon.expiryDate) throw new OrderValidationError("Coupon has expired");
    if (subtotalPaise < toPaise(coupon.minimumOrderAmount || 0)) {
      throw new OrderValidationError(`Minimum order amount is ₹${coupon.minimumOrderAmount || 0}`);
    }
    if (coupon.usageLimit != null && coupon.usedCount >= coupon.usageLimit) {
      throw new OrderValidationError("Coupon usage limit has been reached");
    }

    const usageCount = await CouponUsage.countDocuments({ couponId: coupon._id, userEmail: email });
    if (coupon.perCustomerLimit != null && usageCount >= coupon.perCustomerLimit) {
      throw new OrderValidationError("You have already used this coupon");
    }

    const orderCount = await Order.countDocuments({ userEmail: email });
    if (coupon.firstOrderOnly && orderCount > 0) {
      throw new OrderValidationError("This coupon is eligible only for your first order");
    }

    if (coupon.discountType === "percentage") {
      couponDiscountPaise = Math.round(subtotalPaise * (Number(coupon.discountValue) / 100));
      if (coupon.maxDiscount != null) {
        couponDiscountPaise = Math.min(couponDiscountPaise, toPaise(coupon.maxDiscount));
      }
    } else if (coupon.discountType === "fixed") {
      couponDiscountPaise = toPaise(coupon.discountValue);
    }
    couponDiscountPaise = Math.min(couponDiscountPaise, subtotalPaise);
  }

  let firstOrderFreeDelivery = false;
  let deliveryFeePaise = 0;
  if (!coupon?.freeDelivery && claimFreeDelivery) {
    const previousOrderCount = await Order.countDocuments({ userEmail: email });
    const user = userId && mongooseObjectIdUserExists(userId)
      ? await User.findById(userId).select("firstOrderFreeDeliveryClaimed").lean()
      : null;
    if (previousOrderCount === 0 && !user?.firstOrderFreeDeliveryClaimed) {
      firstOrderFreeDelivery = true;
    }
  } else if (coupon?.freeDelivery) {
    firstOrderFreeDelivery = true;
  }

  const totalPaise = Math.max(0, subtotalPaise - couponDiscountPaise + deliveryFeePaise);
  return {
    subtotalPaise,
    discountPaise: couponDiscountPaise,
    deliveryFeePaise,
    totalPaise,
    couponCode: coupon?.code || "",
    firstOrderFreeDelivery,
  };
};

const mongooseObjectIdUserExists = (id) => /^[a-f\d]{24}$/i.test(String(id));

module.exports = { getEligibleCoupons, calculatePromotions };
