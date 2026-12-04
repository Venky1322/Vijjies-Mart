const mongoose = require("mongoose");

const couponUsageSchema = new mongoose.Schema(
  {
    couponId: { type: mongoose.Schema.Types.ObjectId, ref: "Coupon", required: true },
    code: { type: String, required: true, uppercase: true, trim: true },
    userEmail: { type: String, required: true, lowercase: true, trim: true },
  },
  { timestamps: true }
);

couponUsageSchema.index({ couponId: 1, userEmail: 1 });

module.exports = mongoose.model("CouponUsage", couponUsageSchema);
