const mongoose = require("mongoose");

const couponSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    description: { type: String, default: "", trim: true },
    discountType: { type: String, enum: ["percentage", "fixed", "freeDelivery"], default: "percentage" },
    discountValue: { type: Number, default: 0, min: 0 },
    maxDiscount: { type: Number, default: null, min: 0 },
    minimumOrderAmount: { type: Number, default: null, min: 0 },
    startDate: { type: Date, default: null },
    expiryDate: { type: Date, default: null },
    usageLimit: { type: Number, default: null, min: 0 },
    usedCount: { type: Number, default: 0, min: 0 },
    reservedCount: { type: Number, default: 0, min: 0 },
    perCustomerLimit: { type: Number, default: 1, min: 0 },
    firstOrderOnly: { type: Boolean, default: false },
    freeDelivery: { type: Boolean, default: false },
    stackable: { type: Boolean, default: false },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Coupon", couponSchema);
