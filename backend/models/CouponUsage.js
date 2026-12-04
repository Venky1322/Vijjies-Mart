const mongoose = require("mongoose");

const couponUsageSchema = new mongoose.Schema(
  {
    couponId: { type: mongoose.Schema.Types.ObjectId, ref: "Coupon", required: true },
    code: { type: String, required: true, uppercase: true, trim: true },
    userEmail: { type: String, required: true, lowercase: true, trim: true },
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: "Order", default: null },
    status: {
      type: String,
      enum: ["reserved", "consumed", "released"],
      default: "consumed",
    },
  },
  { timestamps: true }
);

couponUsageSchema.index({ couponId: 1, userEmail: 1 });
couponUsageSchema.index({ orderId: 1 }, { unique: true, sparse: true });

module.exports = mongoose.model("CouponUsage", couponUsageSchema);
