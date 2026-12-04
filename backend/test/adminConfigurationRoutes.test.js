const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const Coupon = require("../models/Coupon");
const ServiceArea = require("../models/ServiceArea");
const couponRouter = require("../routes/couponRoutes");
const serviceAreaRouter = require("../routes/serviceAreaRoutes");
const { verifyToken, isAdmin } = require("../routes/authRoutes");

const mutationRoutes = [
  { router: couponRouter, method: "post", path: "/" },
  { router: couponRouter, method: "put", path: "/:id" },
  { router: couponRouter, method: "delete", path: "/:id" },
  { router: serviceAreaRouter, method: "post", path: "/" },
  { router: serviceAreaRouter, method: "put", path: "/:id" },
  { router: serviceAreaRouter, method: "delete", path: "/:id" },
];

test("coupon and service-area mutations retain authentication and admin authorization", () => {
  for (const { router, method, path } of mutationRoutes) {
    const layer = router.stack.find(
      (entry) => entry.route?.path === path && entry.route.methods[method]
    );
    assert.ok(layer, `Expected ${method.toUpperCase()} ${path}`);
    assert.equal(layer.route.stack[0].handle, verifyToken);
    assert.equal(layer.route.stack[1].handle, isAdmin);
  }
});

test("admin middleware accepts signed admin tokens and rejects customer tokens", (t) => {
  const originalSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "test-only-admin-route-secret";
  t.after(() => {
    if (originalSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalSecret;
  });

  const invoke = (role) => {
    const req = {
      headers: {
        authorization: `Bearer ${jwt.sign({ id: "test-user", role }, process.env.JWT_SECRET)}`,
      },
    };
    const res = {
      statusCode: 200,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(body) {
        this.body = body;
        return this;
      },
    };
    let tokenAccepted = false;
    let adminAccepted = false;
    verifyToken(req, res, () => {
      tokenAccepted = true;
    });
    isAdmin(req, res, () => {
      adminAccepted = true;
    });
    return { res, tokenAccepted, adminAccepted };
  };

  const admin = invoke("admin");
  const customer = invoke("user");
  assert.equal(admin.tokenAccepted, true);
  assert.equal(admin.adminAccepted, true);
  assert.equal(customer.tokenAccepted, true);
  assert.equal(customer.adminAccepted, false);
  assert.equal(customer.res.statusCode, 403);
});

test("NEWYEAR20 admin template creates a disabled coupon without guessed terms", async (t) => {
  const originalCreate = Coupon.create;
  t.after(() => {
    Coupon.create = originalCreate;
  });

  let createdCoupon;
  Coupon.create = async (data) => {
    createdCoupon = data;
    return { _id: "coupon-id", ...data };
  };
  const route = couponRouter.stack.find(
    (layer) => layer.route?.path === "/" && layer.route.methods.post
  );
  const handler = route.route.stack[route.route.stack.length - 1].handle;
  const res = {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };

  await handler({
    body: {
      code: "NEWYEAR20",
      discountType: "percentage",
      discountValue: 20,
    },
  }, res);

  assert.equal(res.statusCode, 201);
  assert.equal(createdCoupon.code, "NEWYEAR20");
  assert.equal(createdCoupon.discountValue, 20);
  assert.equal(createdCoupon.active, false);
  assert.equal(createdCoupon.startDate, null);
  assert.equal(createdCoupon.expiryDate, null);
  assert.equal(createdCoupon.minimumOrderAmount, null);
  assert.equal(createdCoupon.maxDiscount, null);
  assert.equal(createdCoupon.usageLimit, null);
  assert.equal(createdCoupon.perCustomerLimit, null);
});

test("admins can disable malformed legacy coverage but cannot enable it", async (t) => {
  const originals = {
    findById: ServiceArea.findById,
    findByIdAndUpdate: ServiceArea.findByIdAndUpdate,
  };
  t.after(() => {
    ServiceArea.findById = originals.findById;
    ServiceArea.findByIdAndUpdate = originals.findByIdAndUpdate;
  });

  const invalidArea = {
    _id: "area-id",
    name: "Legacy area",
    type: "polygon",
    geometry: { type: "Polygon", coordinates: [] },
    active: true,
    toObject() {
      return {
        _id: this._id,
        name: this.name,
        type: this.type,
        geometry: this.geometry,
        active: this.active,
      };
    },
  };
  let updateCalls = 0;
  ServiceArea.findById = async () => invalidArea;
  ServiceArea.findByIdAndUpdate = async (_id, updates) => {
    updateCalls += 1;
    return { ...invalidArea, ...updates };
  };
  const route = serviceAreaRouter.stack.find(
    (layer) => layer.route?.path === "/:id" && layer.route.methods.put
  );
  const handler = route.route.stack[route.route.stack.length - 1].handle;
  const invoke = async (active) => {
    const res = {
      statusCode: 200,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(body) {
        this.body = body;
        return this;
      },
    };
    await handler({ params: { id: "area-id" }, body: { active } }, res);
    return res;
  };

  const disabled = await invoke(false);
  const enabled = await invoke(true);
  assert.equal(disabled.statusCode, 200);
  assert.equal(updateCalls, 1);
  assert.equal(enabled.statusCode, 400);
});
