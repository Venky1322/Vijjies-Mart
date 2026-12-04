const test = require("node:test");
const assert = require("node:assert/strict");
const ServiceArea = require("../models/ServiceArea");

const existingKeyId = process.env.RAZORPAY_KEY_ID;
if (!existingKeyId) process.env.RAZORPAY_KEY_ID = "test-key-id";
const paymentRouter = require("../routes/paymentRoutes");
if (!existingKeyId) delete process.env.RAZORPAY_KEY_ID;

const orderRouter = require("../routes/orderRoutes");

const getPostHandler = (router, path) => {
  const layer = router.stack.find(
    (entry) => entry.route?.path === path && entry.route.methods.post
  );
  assert.ok(layer, `Expected POST ${path} route`);
  return layer.route.stack[layer.route.stack.length - 1].handle;
};

const invokeCheckoutRoute = async (handler, body) => {
  const req = {
    body,
    user: { role: "user", email: "coverage-test@example.invalid" },
    get: (name) => (name === "Idempotency-Key" ? "coverage-test-request-0001" : undefined),
  };
  const res = {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.payload = payload;
      return this;
    },
  };

  await handler(req, res);
  return res;
};

test("COD and Razorpay reject checkout identically when coverage is unavailable", async () => {
  const originalFind = ServiceArea.find;
  ServiceArea.find = () => ({ lean: async () => [] });

  try {
    const codResponse = await invokeCheckoutRoute(
      getPostHandler(orderRouter, "/"),
      {
        paymentMethod: "COD",
        customerLocation: { lat: 16.8, lng: 80.8 },
      }
    );
    const onlineResponse = await invokeCheckoutRoute(
      getPostHandler(paymentRouter, "/create-order"),
      { customerLocation: { lat: 16.8, lng: 80.8 } }
    );

    assert.equal(codResponse.statusCode, 503);
    assert.equal(onlineResponse.statusCode, 503);
    assert.deepEqual(codResponse.payload, onlineResponse.payload);
    assert.equal(
      codResponse.payload.message,
      "Delivery coverage is temporarily unavailable. Please try again later."
    );
  } finally {
    ServiceArea.find = originalFind;
  }
});

test("COD and Razorpay reject invalid coordinates before coverage lookup", async () => {
  const originalFind = ServiceArea.find;
  ServiceArea.find = () => {
    throw new Error("Coverage lookup should not run for invalid coordinates");
  };

  try {
    const codResponse = await invokeCheckoutRoute(getPostHandler(orderRouter, "/"), {
      paymentMethod: "COD",
      customerLocation: { lat: NaN, lng: 80.8 },
    });
    const onlineResponse = await invokeCheckoutRoute(
      getPostHandler(paymentRouter, "/create-order"),
      { customerLocation: { lat: NaN, lng: 80.8 } }
    );

    assert.equal(codResponse.statusCode, 400);
    assert.equal(onlineResponse.statusCode, 400);
    assert.deepEqual(codResponse.payload, onlineResponse.payload);
    assert.equal(codResponse.payload.message, "Valid customer location is required");
  } finally {
    ServiceArea.find = originalFind;
  }
});
