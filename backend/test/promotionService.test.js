const test = require("node:test");
const assert = require("node:assert/strict");
const Coupon = require("../models/Coupon");
const CouponUsage = require("../models/CouponUsage");
const Order = require("../models/Order");
const {
  calculatePromotions,
  countSuccessfulOrders,
  successfulOrderFilter,
} = require("../services/promotionService");
const { OrderValidationError } = require("../services/orderPricing");

test("calculates a capped coupon discount without adding delivery or GST", async (t) => {
  const originals = {
    findOne: Coupon.findOne,
    countDocuments: CouponUsage.countDocuments,
    orderCountDocuments: Order.countDocuments,
  };
  t.after(() => {
    Coupon.findOne = originals.findOne;
    CouponUsage.countDocuments = originals.countDocuments;
    Order.countDocuments = originals.orderCountDocuments;
  });

  Coupon.findOne = async () => ({
    _id: "coupon-id",
    code: "NEWYEAR20",
    discountType: "percentage",
    discountValue: 20,
    maxDiscount: 15,
    minimumOrderAmount: 0,
    usageLimit: null,
    perCustomerLimit: null,
    firstOrderOnly: false,
    freeDelivery: false,
  });
  CouponUsage.countDocuments = async () => 0;
  Order.countDocuments = async () => 0;

  const result = await calculatePromotions({
    userEmail: "customer@example.invalid",
    subtotalPaise: 10000,
    couponCode: "newyear20",
  });

  assert.equal(result.subtotalPaise, 10000);
  assert.equal(result.discountPaise, 1500);
  assert.equal(result.deliveryFeePaise, 0);
  assert.equal(result.totalPaise, 8500);
  assert.equal(result.firstOrderFreeDelivery, false);
});

test("rejects free-delivery coupons while no delivery charge is configured", async (t) => {
  const originalFindOne = Coupon.findOne;
  t.after(() => {
    Coupon.findOne = originalFindOne;
  });
  Coupon.findOne = async () => ({
    _id: "coupon-id",
    code: "FREESHIP",
    discountType: "freeDelivery",
    freeDelivery: true,
  });

  await assert.rejects(
    calculatePromotions({
      userEmail: "customer@example.invalid",
      subtotalPaise: 10000,
      couponCode: "FREESHIP",
    }),
    (error) => error instanceof OrderValidationError && /delivery pricing is configured/.test(error.message)
  );
});

test("first-order eligibility only counts paid online and delivered COD orders", async (t) => {
  const originalCountDocuments = Order.countDocuments;
  let receivedFilter;
  Order.countDocuments = async (filter) => {
    receivedFilter = filter;
    return 2;
  };
  t.after(() => {
    Order.countDocuments = originalCountDocuments;
  });

  assert.equal(await countSuccessfulOrders("Customer@Example.invalid"), 2);
  assert.deepEqual(receivedFilter, successfulOrderFilter("Customer@Example.invalid"));
  assert.equal(receivedFilter.userEmail, "customer@example.invalid");
  assert.deepEqual(receivedFilter.$or, [
    { paymentMethod: "ONLINE", paymentStatus: "paid" },
    {
      paymentMethod: "COD",
      status: "Delivered",
      stockReservationStatus: { $ne: "released" },
    },
  ]);
});

test("first-order coupons are rejected only after a successful order", async (t) => {
  const originals = {
    findOne: Coupon.findOne,
    countUsage: CouponUsage.countDocuments,
    countOrders: Order.countDocuments,
  };
  t.after(() => {
    Coupon.findOne = originals.findOne;
    CouponUsage.countDocuments = originals.countUsage;
    Order.countDocuments = originals.countOrders;
  });

  Coupon.findOne = async () => ({
    _id: "first-order-coupon",
    code: "FIRST20",
    discountType: "percentage",
    discountValue: 20,
    minimumOrderAmount: 0,
    usageLimit: null,
    perCustomerLimit: null,
    firstOrderOnly: true,
    freeDelivery: false,
  });
  CouponUsage.countDocuments = async () => 0;
  let successfulOrders = 0;
  Order.countDocuments = async () => successfulOrders;

  const firstOrder = await calculatePromotions({
    userEmail: "customer@example.invalid",
    subtotalPaise: 10000,
    couponCode: "FIRST20",
  });
  assert.equal(firstOrder.discountPaise, 2000);

  successfulOrders = 1;
  await assert.rejects(
    calculatePromotions({
      userEmail: "customer@example.invalid",
      subtotalPaise: 10000,
      couponCode: "FIRST20",
    }),
    (error) => error instanceof OrderValidationError && /first order/.test(error.message)
  );
});
