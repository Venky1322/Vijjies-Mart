const test = require("node:test");
const assert = require("node:assert/strict");

const User = require("../models/User");

test("normalizes usernames and retains registration address coordinates", async () => {
  const user = new User({
    username: "Fresh.Customer",
    email: "customer@example.com",
    password: "hashed-password",
    mobile: "1234567890",
    address: "Market Street",
    latitude: 17.4,
    longitude: 78.5,
  });

  await user.validate();
  assert.equal(user.username, "fresh.customer");
  assert.equal(user.address, "Market Street");
  assert.equal(user.latitude, 17.4);
  assert.equal(user.longitude, 78.5);
});

test("uses a sparse unique index so existing users may omit usernames", async () => {
  const usernameIndex = User.schema.indexes().find(
    ([fields]) => fields.username === 1
  );

  assert.ok(usernameIndex);
  assert.equal(usernameIndex[1].unique, true);
  assert.equal(usernameIndex[1].sparse, true);
  await new User({
    email: "legacy@example.com",
    password: "hashed-password",
  }).validate();
});
