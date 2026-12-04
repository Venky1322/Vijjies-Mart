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

const pointInPolygon = (point, polygon) => {
  let inside = false;
  for (
    let index = 0, previous = polygon.length - 1;
    index < polygon.length;
    previous = index++
  ) {
    const start = polygon[previous];
    const end = polygon[index];
    if (pointOnSegment(point, start, end)) return true;

    const intersect =
      start.lat > point.lat !== end.lat > point.lat &&
      point.lng <
        ((end.lng - start.lng) * (point.lat - start.lat)) /
          (end.lat - start.lat) +
          start.lng;
    if (intersect) inside = !inside;
  }
  return inside;
};

const validateDeliveryLocation = async (location) => {
  if (!isValidCoordinate(location)) {
    return { allowed: false, area: null, reason: "invalid-location" };
  }

  const areas = await ServiceArea.find({ active: true }).lean();
  const validAreas = [];

  for (const area of areas) {
    if (!area || typeof area !== "object") continue;

    if (
      area.type === "circle" &&
      isValidCoordinate(area.center) &&
      typeof area.radiusMeters === "number" &&
      Number.isFinite(area.radiusMeters) &&
      area.radiusMeters > 0
    ) {
      validAreas.push({ area, type: "circle" });
      continue;
    }

    if (area.type === "polygon") {
      const polygon = normalizePolygon(area.polygon);
      if (polygon) validAreas.push({ area, type: "polygon", polygon });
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
      pointInPolygon(location, coverage.polygon)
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
  normalizePolygon,
  pointInPolygon,
  validateDeliveryLocation,
};
