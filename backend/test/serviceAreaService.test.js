const test = require("node:test");
const assert = require("node:assert/strict");
const ServiceArea = require("../models/ServiceArea");
const { validateDeliveryLocation } = require("../services/serviceAreaService");

const withAreas = async (areas, run) => {
  const originalFind = ServiceArea.find;
  let query;
  ServiceArea.find = (filter) => {
    query = filter;
    return {
      lean: async () => areas.filter((area) => area?.active === filter.active),
    };
  };

  try {
    await run(() => query);
  } finally {
    ServiceArea.find = originalFind;
  }
};

test("no active coverage fails closed", async () => {
  await withAreas([], async (getQuery) => {
    const result = await validateDeliveryLocation({ lat: 16.8, lng: 80.8 });

    assert.deepEqual(getQuery(), { active: true });
    assert.equal(result.allowed, false);
    assert.equal(result.reason, "coverage-unavailable");
  });
});

test("disabled-only coverage fails closed", async () => {
  await withAreas(
    [
      {
        active: false,
        type: "circle",
        center: { lat: 16.8, lng: 80.8 },
        radiusMeters: 1000,
      },
    ],
    async (getQuery) => {
      const result = await validateDeliveryLocation({ lat: 16.8, lng: 80.8 });

      assert.deepEqual(getQuery(), { active: true });
      assert.equal(result.allowed, false);
      assert.equal(result.reason, "coverage-unavailable");
    }
  );
});

test("malformed active coverage fails closed", async () => {
  const areas = [
    { active: true, type: "circle", center: null, radiusMeters: 1000 },
    {
      active: true,
      type: "circle",
      center: { lat: 16.8, lng: 80.8 },
      radiusMeters: NaN,
    },
    {
      active: true,
      type: "polygon",
      polygon: [
        { lat: 16, lng: 80 },
        { lat: 16, lng: 81 },
      ],
    },
    {
      active: true,
      type: "polygon",
      polygon: [
        { lat: 16, lng: 80 },
        { lat: 17, lng: 81 },
        { lat: 16, lng: 81 },
        { lat: 17, lng: 80 },
      ],
    },
  ];

  await withAreas(areas, async () => {
    const result = await validateDeliveryLocation({ lat: 16.8, lng: 80.8 });

    assert.equal(result.allowed, false);
    assert.equal(result.reason, "coverage-unavailable");
  });
});

test("valid circle coverage preserves inside and outside checks", async () => {
  const area = {
    active: true,
    type: "circle",
    center: { lat: 16.8, lng: 80.8 },
    radiusMeters: 1000,
  };

  await withAreas([area], async () => {
    const inside = await validateDeliveryLocation({ lat: 16.8, lng: 80.8 });
    const outside = await validateDeliveryLocation({ lat: 17, lng: 81 });

    assert.equal(inside.allowed, true);
    assert.equal(inside.area, area);
    assert.equal(outside.allowed, false);
    assert.equal(outside.reason, "outside-coverage");
  });
});

test("valid polygon coverage preserves inside and outside checks and includes its boundary", async () => {
  const area = {
    active: true,
    type: "polygon",
    polygon: [
      { lat: 16, lng: 80 },
      { lat: 16, lng: 81 },
      { lat: 17, lng: 81 },
      { lat: 17, lng: 80 },
    ],
  };

  await withAreas([area], async () => {
    const inside = await validateDeliveryLocation({ lat: 16.5, lng: 80.5 });
    const outside = await validateDeliveryLocation({ lat: 17.5, lng: 80.5 });
    const boundary = await validateDeliveryLocation({ lat: 16, lng: 80.5 });

    assert.equal(inside.allowed, true);
    assert.equal(inside.area, area);
    assert.equal(outside.allowed, false);
    assert.equal(outside.reason, "outside-coverage");
    assert.equal(boundary.allowed, true);
  });
});

test("invalid customer coordinates never bypass coverage validation", async () => {
  await withAreas([], async () => {
    const result = await validateDeliveryLocation({ lat: NaN, lng: 80.8 });

    assert.equal(result.allowed, false);
    assert.equal(result.reason, "invalid-location");
  });
});
