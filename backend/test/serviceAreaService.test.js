const test = require("node:test");
const assert = require("node:assert/strict");
const ServiceArea = require("../models/ServiceArea");
const {
  normalizeGeoJSONGeometry,
  pointInGeometry,
  validateDeliveryLocation,
} = require("../services/serviceAreaService");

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

test("GeoJSON Polygon holes exclude points and their boundaries", () => {
  const geometry = normalizeGeoJSONGeometry({
    type: "Polygon",
    coordinates: [
      [
        [80, 16],
        [81, 16],
        [81, 17],
        [80, 17],
        [80, 16],
      ],
      [
        [80.4, 16.4],
        [80.6, 16.4],
        [80.6, 16.6],
        [80.4, 16.6],
        [80.4, 16.4],
      ],
    ],
  });

  assert.ok(geometry);
  assert.equal(pointInGeometry({ lat: 16.2, lng: 80.2 }, geometry), true);
  assert.equal(pointInGeometry({ lat: 16.5, lng: 80.5 }, geometry), false);
  assert.equal(pointInGeometry({ lat: 16.4, lng: 80.5 }, geometry), false);
  assert.equal(pointInGeometry({ lat: 16, lng: 80.5 }, geometry), true);
});

test("GeoJSON MultiPolygon coverage includes each polygon and rejects malformed geometry", () => {
  const geometry = normalizeGeoJSONGeometry({
    type: "MultiPolygon",
    coordinates: [
      [
        [
          [80, 16],
          [80.2, 16],
          [80.2, 16.2],
          [80, 16.2],
          [80, 16],
        ],
      ],
      [
        [
          [81, 17],
          [81.2, 17],
          [81.2, 17.2],
          [81, 17.2],
          [81, 17],
        ],
      ],
    ],
  });
  const selfIntersectingGeometry = normalizeGeoJSONGeometry({
    type: "Polygon",
    coordinates: [
      [
        [80, 16],
        [81, 17],
        [80, 17],
        [81, 16],
        [80, 16],
      ],
    ],
  });

  assert.ok(geometry);
  assert.equal(pointInGeometry({ lat: 16.1, lng: 80.1 }, geometry), true);
  assert.equal(pointInGeometry({ lat: 17.1, lng: 81.1 }, geometry), true);
  assert.equal(pointInGeometry({ lat: 16.5, lng: 80.5 }, geometry), false);
  assert.equal(selfIntersectingGeometry, null);
});

test("invalid customer coordinates never bypass coverage validation", async () => {
  await withAreas([], async () => {
    const result = await validateDeliveryLocation({ lat: NaN, lng: 80.8 });

    assert.equal(result.allowed, false);
    assert.equal(result.reason, "invalid-location");
  });
});
