const ServiceArea = require("../models/ServiceArea");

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
  return 2 * earthRadius * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

const pointInPolygon = (point, polygon) => {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].lng;
    const yi = polygon[i].lat;
    const xj = polygon[j].lng;
    const yj = polygon[j].lat;
    const intersect =
      yi > point.lat !== yj > point.lat &&
      point.lng < ((xj - xi) * (point.lat - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
};

const validateDeliveryLocation = async (location) => {
  const areas = await ServiceArea.find({ active: true }).lean();
  if (!areas.length) {
    return { allowed: true, area: null };
  }

  for (const area of areas) {
    if (area.type === "circle" && area.center?.lat != null && area.center?.lng != null) {
      if (
        distanceMeters(location.lat, location.lng, area.center.lat, area.center.lng) <=
        Number(area.radiusMeters)
      ) {
        return { allowed: true, area };
      }
    }
    if (area.type === "polygon" && Array.isArray(area.polygon) && area.polygon.length >= 3) {
      if (pointInPolygon(location, area.polygon)) return { allowed: true, area };
    }
  }

  return { allowed: false, area: null };
};

module.exports = { validateDeliveryLocation, distanceMeters };
