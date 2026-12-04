const ServiceArea = require("../models/ServiceArea");

const DELIVERY_COVERAGE_UNAVAILABLE =
  "Delivery coverage is temporarily unavailable. Please try again later.";
const DELIVERY_LOCATION_OUTSIDE =
  "We do not deliver to this address yet. Please choose a location inside our service area.";

const isValidCoordinate = (point) =>
  point !== null &&
  typeof point === "object" &&
  typeof point.lat === "number" &&
  Number.isFinite(point.lat) &&
  point.lat >= -90 &&
  point.lat <= 90 &&
  typeof point.lng === "number" &&
  Number.isFinite(point.lng) &&
  point.lng >= -180 &&
  point.lng <= 180;

const distanceMeters = (lat1, lng1, lat2, lng2) => {
  const toRadians = (degrees) => (degrees * Math.PI) / 180;
  const earthRadius = 6371000;
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) ** 2;
  const boundedA = Math.min(1, Math.max(0, a));
  return (
    2 *
    earthRadius *
    Math.atan2(Math.sqrt(boundedA), Math.sqrt(1 - boundedA))
  );
};

const pointOnSegment = (point, start, end) => {
  const cross =
    (point.lat - start.lat) * (end.lng - start.lng) -
    (point.lng - start.lng) * (end.lat - start.lat);
  const tolerance = 1e-10;
  if (Math.abs(cross) > tolerance) return false;

  return (
    point.lat >= Math.min(start.lat, end.lat) - tolerance &&
    point.lat <= Math.max(start.lat, end.lat) + tolerance &&
    point.lng >= Math.min(start.lng, end.lng) - tolerance &&
    point.lng <= Math.max(start.lng, end.lng) + tolerance
  );
};

const orientation = (first, second, third) => {
  const value =
    (second.lng - first.lng) * (third.lat - second.lat) -
    (second.lat - first.lat) * (third.lng - second.lng);
  if (Math.abs(value) <= 1e-10) return 0;
  return value > 0 ? 1 : -1;
};

const segmentsIntersect = (firstStart, firstEnd, secondStart, secondEnd) => {
  const firstOrientation = orientation(firstStart, firstEnd, secondStart);
  const secondOrientation = orientation(firstStart, firstEnd, secondEnd);
  const thirdOrientation = orientation(secondStart, secondEnd, firstStart);
  const fourthOrientation = orientation(secondStart, secondEnd, firstEnd);

  if (
    firstOrientation !== 0 &&
    secondOrientation !== 0 &&
    thirdOrientation !== 0 &&
    fourthOrientation !== 0 &&
    firstOrientation !== secondOrientation &&
    thirdOrientation !== fourthOrientation
  ) {
    return true;
  }

  return (
    (firstOrientation === 0 && pointOnSegment(secondStart, firstStart, firstEnd)) ||
    (secondOrientation === 0 && pointOnSegment(secondEnd, firstStart, firstEnd)) ||
    (thirdOrientation === 0 && pointOnSegment(firstStart, secondStart, secondEnd)) ||
    (fourthOrientation === 0 && pointOnSegment(firstEnd, secondStart, secondEnd))
  );
};

const normalizePolygon = (polygon) => {
  if (!Array.isArray(polygon)) return null;

  const points = polygon.map((point) =>
    isValidCoordinate(point) ? { lat: point.lat, lng: point.lng } : null
  );
  if (points.some((point) => point === null)) return null;

  if (
    points.length > 3 &&
    points[0].lat === points[points.length - 1].lat &&
    points[0].lng === points[points.length - 1].lng
  ) {
    points.pop();
  }
  if (points.length < 3) return null;

  const uniquePoints = new Set(points.map(({ lat, lng }) => `${lat},${lng}`));
  if (uniquePoints.size < 3 || uniquePoints.size !== points.length) return null;

  let twiceArea = 0;
  for (let index = 0; index < points.length; index += 1) {
    const current = points[index];
    const next = points[(index + 1) % points.length];
    twiceArea += current.lng * next.lat - next.lng * current.lat;
  }
  if (Math.abs(twiceArea) <= 1e-12) return null;

  for (let first = 0; first < points.length; first += 1) {
    const firstNext = (first + 1) % points.length;
    for (let second = first + 1; second < points.length; second += 1) {
      const secondNext = (second + 1) % points.length;
      if (firstNext === second || secondNext === first) continue;
      if (
        segmentsIntersect(
          points[first],
          points[firstNext],
          points[second],
          points[secondNext]
        )
      ) {
        return null;
      }
    }
  }

  return points;
};

const pointLocationInRing = (point, ring) => {
  let inside = false;
  for (
    let index = 0, previous = ring.length - 1;
    index < ring.length;
    previous = index++
  ) {
    const start = ring[previous];
    const end = ring[index];
    if (pointOnSegment(point, start, end)) return "boundary";

    const intersect =
      start.lat > point.lat !== end.lat > point.lat &&
      point.lng <
        ((end.lng - start.lng) * (point.lat - start.lat)) /
          (end.lat - start.lat) +
          start.lng;
    if (intersect) inside = !inside;
  }
  return inside ? "inside" : "outside";
};

const pointInPolygon = (point, polygon) =>
  pointLocationInRing(point, polygon) !== "outside";

const ringsIntersect = (firstRing, secondRing) => {
  for (let first = 0; first < firstRing.length; first += 1) {
    const firstNext = (first + 1) % firstRing.length;
    for (let second = 0; second < secondRing.length; second += 1) {
      const secondNext = (second + 1) % secondRing.length;
      if (
        segmentsIntersect(
          firstRing[first],
          firstRing[firstNext],
          secondRing[second],
          secondRing[secondNext]
        )
      ) {
        return true;
      }
    }
  }
  return false;
};

const normalizeGeoJSONGeometry = (geometry) => {
  if (
    !geometry ||
    typeof geometry !== "object" ||
    !["Polygon", "MultiPolygon"].includes(geometry.type)
  ) {
    return null;
  }

  const rawPolygons =
    geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  if (!Array.isArray(rawPolygons) || rawPolygons.length === 0) return null;

  const polygons = [];
  for (const rawRings of rawPolygons) {
    if (!Array.isArray(rawRings) || rawRings.length === 0) return null;
    const rings = [];

    for (const rawRing of rawRings) {
      if (!Array.isArray(rawRing) || rawRing.length < 4) return null;
      const positions = rawRing.map((position) => {
        if (
          !Array.isArray(position) ||
          position.length < 2 ||
          typeof position[0] !== "number" ||
          typeof position[1] !== "number"
        ) {
          return null;
        }
        return { lat: position[1], lng: position[0] };
      });
      if (positions.some((position) => position === null)) return null;
      if (
        positions[0].lat !== positions[positions.length - 1].lat ||
        positions[0].lng !== positions[positions.length - 1].lng
      ) {
        return null;
      }

      const ring = normalizePolygon(positions);
      if (!ring) return null;
      rings.push(ring);
    }

    const outerRing = rings[0];
    const holes = rings.slice(1);
    for (let index = 0; index < holes.length; index += 1) {
      const hole = holes[index];
      if (
        pointLocationInRing(hole[0], outerRing) !== "inside" ||
        ringsIntersect(hole, outerRing)
      ) {
        return null;
      }
      for (let previous = 0; previous < index; previous += 1) {
        const otherHole = holes[previous];
        if (
          ringsIntersect(hole, otherHole) ||
          pointLocationInRing(hole[0], otherHole) !== "outside" ||
          pointLocationInRing(otherHole[0], hole) !== "outside"
        ) {
          return null;
        }
      }
    }

    polygons.push(rings);
  }

  return { type: geometry.type, polygons };
};

const normalizeAreaGeometry = (area) => {
  if (area.geometry) return normalizeGeoJSONGeometry(area.geometry);
  if (!Array.isArray(area.polygon)) return null;

  const ring = normalizePolygon(area.polygon);
  return ring ? { type: "Polygon", polygons: [[ring]] } : null;
};

const pointInGeometry = (point, geometry) =>
  geometry.polygons.some((rings) => {
    const outerLocation = pointLocationInRing(point, rings[0]);
    if (outerLocation === "outside") return false;
    if (outerLocation === "boundary") return true;
    return !rings.slice(1).some(
      (hole) => pointLocationInRing(point, hole) !== "outside"
    );
  });

const isValidServiceArea = (area) => {
  if (!area || typeof area !== "object") return false;
  if (area.type === "circle") {
    return (
      isValidCoordinate(area.center) &&
      typeof area.radiusMeters === "number" &&
      Number.isFinite(area.radiusMeters) &&
      area.radiusMeters > 0
    );
  }
  return area.type === "polygon" && normalizeAreaGeometry(area) !== null;
};

const validateServiceArea = (area) => {
  if (!area || typeof area !== "object") {
    return "A valid delivery area is required";
  }
  if (typeof area.name !== "string" || !area.name.trim()) {
    return "Area name is required";
  }
  if (area.type === "circle") {
    if (!isValidCoordinate(area.center)) {
      return "Circle center must contain valid latitude and longitude coordinates";
    }
    if (
      typeof area.radiusMeters !== "number" ||
      !Number.isFinite(area.radiusMeters) ||
      area.radiusMeters <= 0
    ) {
      return "Circle radius must be a positive number of meters";
    }
    return null;
  }
  if (area.type !== "polygon" || !normalizeAreaGeometry(area)) {
    return "Polygon must contain valid GeoJSON Polygon or MultiPolygon geometry";
  }
  return null;
};

const validateDeliveryLocation = async (location) => {
  if (!isValidCoordinate(location)) {
    return { allowed: false, area: null, reason: "invalid-location" };
  }

  const areas = await ServiceArea.find({ active: true }).lean();
  const validAreas = [];

  for (const area of areas) {
    if (isValidServiceArea(area) && area.type === "circle") {
      validAreas.push({ area, type: "circle" });
      continue;
    }

    if (isValidServiceArea(area) && area.type === "polygon") {
      const geometry = normalizeAreaGeometry(area);
      validAreas.push({ area, type: "polygon", geometry });
    }
  }

  if (validAreas.length === 0) {
    return { allowed: false, area: null, reason: "coverage-unavailable" };
  }

  for (const coverage of validAreas) {
    if (
      coverage.type === "circle" &&
      distanceMeters(
        location.lat,
        location.lng,
        coverage.area.center.lat,
        coverage.area.center.lng
      ) <= coverage.area.radiusMeters
    ) {
      return { allowed: true, area: coverage.area, reason: null };
    }
    if (
      coverage.type === "polygon" &&
      pointInGeometry(location, coverage.geometry)
    ) {
      return { allowed: true, area: coverage.area, reason: null };
    }
  }

  return { allowed: false, area: null, reason: "outside-coverage" };
};

const getDeliveryCoverageFailure = (result) => {
  if (result.reason === "coverage-unavailable") {
    return { statusCode: 503, message: DELIVERY_COVERAGE_UNAVAILABLE };
  }
  if (result.reason === "invalid-location") {
    return { statusCode: 400, message: "Valid customer location is required." };
  }
  return { statusCode: 422, message: DELIVERY_LOCATION_OUTSIDE };
};

module.exports = {
  DELIVERY_COVERAGE_UNAVAILABLE,
  DELIVERY_LOCATION_OUTSIDE,
  distanceMeters,
  getDeliveryCoverageFailure,
  isValidServiceArea,
  normalizeAreaGeometry,
  normalizeGeoJSONGeometry,
  normalizePolygon,
  pointInPolygon,
  pointInGeometry,
  validateServiceArea,
  validateDeliveryLocation,
};
