const test = require("node:test");
const assert = require("node:assert/strict");
const Coupon = require("../models/Coupon");
const CouponUsage = require("../models/CouponUsage");
const {
  completeCouponUsage,
  reserveCouponUsage,
} = require("../services/couponUsageService");
const { OrderValidationError } = require("../services/orderPricing");

const restore = (target, key, original, t) => {
  t.after(() => {
    target[key] = original;
  });
};

test("reserves a coupon atomically and records the claim in the same session", async (t) => {
  const originalFindOneAndUpdate = Coupon.findOneAndUpdate;
  const originalCountDocuments = CouponUsage.countDocuments;
  const originalCreate = CouponUsage.create;
  restore(Coupon, "findOneAndUpdate", originalFindOneAndUpdate, t);
  restore(CouponUsage, "countDocuments", originalCountDocuments, t);
  restore(CouponUsage, "create", originalCreate, t);

  const session = { id: "checkout-session" };
  let couponUpdate;
  let usageCountQuery;
  let createdUsage;
  Coupon.findOneAndUpdate = async (filter, update, options) => {
    couponUpdate = { filter, update, options };
    return { _id: "coupon-id", perCustomerLimit: 2 };
  };
  CouponUsage.countDocuments = (filter) => {
    usageCountQuery = filter;
    return { session: async (passedSession) => {
      assert.equal(passedSession, session);
      return 0;
    } };
  };
  CouponUsage.create = async (records, options) => {
    createdUsage = { records, options };
  };

  await reserveCouponUsage({
    couponId: "coupon-id",
    code: "NEWYEAR20",
    userEmail: "customer@example.invalid",
    orderId: "order-id",
    session,
    status: "reserved",
  });

  assert.deepEqual(couponUpdate.update, { $inc: { reservedCount: 1 } });
  assert.equal(couponUpdate.options.session, session);
  assert.equal(couponUpdate.filter.active, true);
  assert.ok(couponUpdate.filter.$and[2].$or[2].$expr);
  assert.deepEqual(usageCountQuery, {
    couponId: "coupon-id",
    userEmail: "customer@example.invalid",
    status: { $ne: "released" },
  });
  assert.deepEqual(createdUsage.records, [{
    couponId: "coupon-id",
    code: "NEWYEAR20",
    userEmail: "customer@example.invalid",
    orderId: "order-id",
    status: "reserved",
  }]);
  assert.equal(createdUsage.options.session, session);
});

test("rejects a per-customer limit breach before recording a second claim", async (t) => {
  const originalFindOneAndUpdate = Coupon.findOneAndUpdate;
  const originalCountDocuments = CouponUsage.countDocuments;
  const originalCreate = CouponUsage.create;
  restore(Coupon, "findOneAndUpdate", originalFindOneAndUpdate, t);
  restore(CouponUsage, "countDocuments", originalCountDocuments, t);
  restore(CouponUsage, "create", originalCreate, t);

  let createCalled = false;
  Coupon.findOneAndUpdate = async () => ({ _id: "coupon-id", perCustomerLimit: 1 });
  CouponUsage.countDocuments = () => ({ session: async () => 1 });
  CouponUsage.create = async () => {
    createCalled = true;
  };

  await assert.rejects(
    reserveCouponUsage({
      couponId: "coupon-id",
      code: "NEWYEAR20",
      userEmail: "customer@example.invalid",
      orderId: "order-id",
      session: {},
      status: "reserved",
    }),
    (error) => error instanceof OrderValidationError && /already used/.test(error.message)
  );
  assert.equal(createCalled, false);
});

test("consumes reserved usage and decrements the reservation counter once", async (t) => {
  const originalFindOneAndUpdate = CouponUsage.findOneAndUpdate;
  const originalUpdateOne = Coupon.updateOne;
  restore(CouponUsage, "findOneAndUpdate", originalFindOneAndUpdate, t);
  restore(Coupon, "updateOne", originalUpdateOne, t);

  const session = { id: "payment-session" };
  let usageUpdate;
  let counterUpdate;
  CouponUsage.findOneAndUpdate = async (filter, update, options) => {
    usageUpdate = { filter, update, options };
    return { couponId: "coupon-id" };
  };
  Coupon.updateOne = async (filter, update, options) => {
    counterUpdate = { filter, update, options };
    return { matchedCount: 1 };
  };

  assert.equal(await completeCouponUsage({ orderId: "order-id", status: "consumed", session }), true);
  assert.deepEqual(usageUpdate.filter, { orderId: "order-id", status: "reserved" });
  assert.deepEqual(usageUpdate.update, { $set: { status: "consumed" } });
  assert.deepEqual(counterUpdate.update, { $inc: { reservedCount: -1, usedCount: 1 } });
  assert.equal(counterUpdate.options.session, session);
});

test("does not decrement counters when a reservation was already completed", async (t) => {
  const originalFindOneAndUpdate = CouponUsage.findOneAndUpdate;
  const originalUpdateOne = Coupon.updateOne;
  restore(CouponUsage, "findOneAndUpdate", originalFindOneAndUpdate, t);
  restore(Coupon, "updateOne", originalUpdateOne, t);

  CouponUsage.findOneAndUpdate = async () => null;
  Coupon.updateOne = async () => {
    assert.fail("A missing reservation must not change coupon counters");
  };

  assert.equal(await completeCouponUsage({ orderId: "order-id", status: "released", session: {} }), false);
});
