const Coupon = require("../models/Coupon");
const CouponUsage = require("../models/CouponUsage");
const { OrderValidationError } = require("./orderPricing");

const reserveCouponUsage = async ({
  couponId,
  code,
  userEmail,
  orderId,
  session,
  status,
}) => {
  if (!couponId) return;
  if (!["reserved", "consumed"].includes(status)) {
    throw new Error("Invalid coupon usage reservation status");
  }

  const now = new Date();
  const usageLimitCondition = {
    $or: [
      { usageLimit: null },
      { usageLimit: { $exists: false } },
      {
        $expr: {
          $lt: [
            {
              $add: [
                { $ifNull: ["$usedCount", 0] },
                { $ifNull: ["$reservedCount", 0] },
              ],
            },
            "$usageLimit",
          ],
        },
      },
    ],
  };
  const coupon = await Coupon.findOneAndUpdate(
    {
      _id: couponId,
      active: true,
      $and: [
        {
          $or: [
            { startDate: null },
            { startDate: { $exists: false } },
            { startDate: { $lte: now } },
          ],
        },
        {
          $or: [
            { expiryDate: null },
            { expiryDate: { $exists: false } },
            { expiryDate: { $gte: now } },
          ],
        },
        usageLimitCondition,
      ],
    },
    {
      $inc: status === "reserved"
        ? { reservedCount: 1 }
        : { usedCount: 1 },
    },
    { new: true, session }
  );
  if (!coupon) {
    throw new OrderValidationError("Coupon usage limit has been reached");
  }

  const usageCount = await CouponUsage.countDocuments({
    couponId,
    userEmail,
    status: { $ne: "released" },
  }).session(session);
  if (
    (coupon.perCustomerLimit != null &&
      usageCount >= coupon.perCustomerLimit) ||
    (coupon.firstOrderOnly && usageCount > 0)
  ) {
    throw new OrderValidationError("You have already used this coupon");
  }

  await CouponUsage.create(
    [{ couponId, code, userEmail, orderId, status }],
    { session }
  );
};

const completeCouponUsage = async ({ orderId, status, session }) => {
  if (!["consumed", "released"].includes(status)) {
    throw new Error("Invalid coupon usage completion status");
  }

  const usage = await CouponUsage.findOneAndUpdate(
    { orderId, status: "reserved" },
    { $set: { status } },
    { new: true, session }
  );
  if (!usage) return false;

  const increment = { reservedCount: -1 };
  if (status === "consumed") increment.usedCount = 1;
  const result = await Coupon.updateOne(
    { _id: usage.couponId, reservedCount: { $gt: 0 } },
    { $inc: increment },
    { session }
  );
  if (result.matchedCount !== 1) {
    throw new Error("Coupon reservation counter is inconsistent");
  }
  return true;
};

module.exports = { completeCouponUsage, reserveCouponUsage };
