const Coupon = require("../models/Coupon");
const CouponUsage = require("../models/CouponUsage");
const Order = require("../models/Order");
const { OrderValidationError, toPaise } = require("./orderPricing");

const successfulOrderFilter = (userEmail) => ({
  userEmail: String(userEmail).toLowerCase().trim(),
  $or: [
    { paymentMethod: "ONLINE", paymentStatus: "paid" },
    {
      paymentMethod: "COD",
      status: "Delivered",
      stockReservationStatus: { $ne: "released" },
    },
  ],
});

const countSuccessfulOrders = (userEmail) =>
  Order.countDocuments(successfulOrderFilter(userEmail));

const getEligibleCoupons = async (userEmail, subtotalPaise) => {
  const now = new Date();
  const email = String(userEmail).toLowerCase().trim();
  const usageCounts = await CouponUsage.aggregate([
    { $match: { userEmail: email, status: { $ne: "released" } } },
    { $group: { _id: "$couponId", count: { $sum: 1 } } },
  ]);
  const counts = new Map(usageCounts.map((entry) => [String(entry._id), entry.count]));
  const orderCount = await countSuccessfulOrders(email);
  const coupons = await Coupon.find({ active: true }).sort({ createdAt: -1 }).lean();

  return coupons
    .filter((coupon) => {
      if (coupon.freeDelivery || coupon.discountType === "freeDelivery") return false;
      if (coupon.startDate && now < new Date(coupon.startDate)) return false;
      if (coupon.expiryDate && now > new Date(coupon.expiryDate)) return false;
      if (subtotalPaise < toPaise(coupon.minimumOrderAmount || 0)) return false;
      if (
        coupon.usageLimit != null &&
        Number(coupon.usedCount || 0) + Number(coupon.reservedCount || 0) >=
          coupon.usageLimit
      ) return false;
      if (coupon.perCustomerLimit != null && (counts.get(String(coupon._id)) || 0) >= coupon.perCustomerLimit) return false;
      if (
        coupon.firstOrderOnly &&
        (orderCount > 0 || (counts.get(String(coupon._id)) || 0) > 0)
      ) return false;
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
      stackable: false,
    }));
};

const calculatePromotions = async ({ userEmail, subtotalPaise, couponCode }) => {
  let couponDiscountPaise = 0;
  let coupon = null;
  const email = String(userEmail).toLowerCase().trim();
  if (!Number.isSafeInteger(subtotalPaise) || subtotalPaise < 0) {
    throw new OrderValidationError("Order subtotal is invalid");
  }

  if (couponCode) {
    const code = String(couponCode).trim().toUpperCase();
    coupon = await Coupon.findOne({ code, active: true });
    if (!coupon) throw new OrderValidationError("Coupon is invalid or no longer available");

    const now = new Date();
    if (coupon.startDate && now < coupon.startDate) throw new OrderValidationError("Coupon is not active yet");
    if (coupon.expiryDate && now > coupon.expiryDate) throw new OrderValidationError("Coupon has expired");
    if (coupon.freeDelivery || coupon.discountType === "freeDelivery") {
      throw new OrderValidationError(
        "Free-delivery coupons are unavailable until delivery pricing is configured"
      );
    }
    if (subtotalPaise < toPaise(coupon.minimumOrderAmount || 0)) {
      throw new OrderValidationError(`Minimum order amount is ₹${coupon.minimumOrderAmount || 0}`);
    }
    if (
      coupon.usageLimit != null &&
      Number(coupon.usedCount || 0) + Number(coupon.reservedCount || 0) >=
        coupon.usageLimit
    ) {
      throw new OrderValidationError("Coupon usage limit has been reached");
    }

    const usageCount = await CouponUsage.countDocuments({
      couponId: coupon._id,
      userEmail: email,
      status: { $ne: "released" },
    });
    if (
      (coupon.perCustomerLimit != null && usageCount >= coupon.perCustomerLimit) ||
      (coupon.firstOrderOnly && usageCount > 0)
    ) {
      throw new OrderValidationError("You have already used this coupon");
    }

    if (coupon.firstOrderOnly) {
      const orderCount = await countSuccessfulOrders(email);
      if (orderCount > 0) {
        throw new OrderValidationError("This coupon is eligible only for your first order");
      }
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

  const firstOrderFreeDelivery = false;
  let deliveryFeePaise = 0;
  const totalPaise = Math.max(0, subtotalPaise - couponDiscountPaise + deliveryFeePaise);
  if (!Number.isSafeInteger(totalPaise)) {
    throw new OrderValidationError("Order total exceeds the supported amount");
  }
  return {
    subtotalPaise,
    discountPaise: couponDiscountPaise,
    deliveryFeePaise,
    totalPaise,
    couponCode: coupon?.code || "",
    firstOrderFreeDelivery,
    couponId: coupon?._id || null,
  };
};

module.exports = {
  calculatePromotions,
  countSuccessfulOrders,
  getEligibleCoupons,
  successfulOrderFilter,
};
