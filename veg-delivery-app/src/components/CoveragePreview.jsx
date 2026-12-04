const VIEW_WIDTH = 480;
const VIEW_HEIGHT = 240;
const PADDING = 16;

const getPolygons = (geometry) => {
  if (geometry?.type === "Polygon") return [geometry.coordinates];
  if (geometry?.type === "MultiPolygon") return geometry.coordinates;
  return null;
};

const CoveragePreview = ({ geometryText, geometry, label = "Coverage boundary preview" }) => {
  let parsedGeometry = geometry;
  if (geometryText !== undefined) {
    try {
      parsedGeometry = JSON.parse(geometryText);
    } catch {
      parsedGeometry = null;
    }
  }

  const polygons = getPolygons(parsedGeometry);
  if (
    !polygons?.length ||
    polygons.some(
      (rings) =>
        !Array.isArray(rings) ||
        rings.length === 0 ||
        rings.some((ring) => !Array.isArray(ring) || ring.length < 4)
    )
  ) {
    return (
      <p className="rounded-lg border border-dashed border-gray-300 p-3 text-xs text-gray-500">
        Enter valid GeoJSON Polygon or MultiPolygon coordinates to preview the boundary.
      </p>
    );
  }

  const positions = polygons.flatMap((rings) => rings.flat());
  if (
    !positions.length ||
    positions.some(
      (position) =>
        !Array.isArray(position) ||
        position.length < 2 ||
        !Number.isFinite(position[0]) ||
        !Number.isFinite(position[1])
    )
  ) {
    return (
      <p className="rounded-lg border border-dashed border-amber-300 p-3 text-xs text-amber-800">
        The GeoJSON coordinates are malformed and cannot be previewed.
      </p>
    );
  }

  const longitudes = positions.map((position) => position[0]);
  const latitudes = positions.map((position) => position[1]);
  const minLongitude = Math.min(...longitudes);
  const maxLongitude = Math.max(...longitudes);
  const minLatitude = Math.min(...latitudes);
  const maxLatitude = Math.max(...latitudes);
  const longitudeSpan = Math.max(maxLongitude - minLongitude, 1e-12);
  const latitudeSpan = Math.max(maxLatitude - minLatitude, 1e-12);
  const scale = Math.min(
    (VIEW_WIDTH - PADDING * 2) / longitudeSpan,
    (VIEW_HEIGHT - PADDING * 2) / latitudeSpan
  );
  const contentWidth = longitudeSpan * scale;
  const contentHeight = latitudeSpan * scale;
  const offsetX = (VIEW_WIDTH - contentWidth) / 2;
  const offsetY = (VIEW_HEIGHT - contentHeight) / 2;
  const toPoint = ([longitude, latitude]) => [
    offsetX + (longitude - minLongitude) * scale,
    VIEW_HEIGHT - offsetY - (latitude - minLatitude) * scale,
  ];
  const pathData = polygons
    .flatMap((rings) =>
      rings.map((ring) => {
        const points = ring.map(toPoint);
        return points
          .map(
            ([x, y], index) =>
              `${index === 0 ? "M" : "L"}${x.toFixed(2)},${y.toFixed(2)}`
          )
          .join(" ") + " Z";
      })
    )
    .join(" ");

  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
      className="max-h-60 w-full rounded-lg border border-gray-200 bg-slate-50"
    >
      <path
        d={pathData}
        fill="#10b981"
        fillOpacity="0.22"
        fillRule="evenodd"
        stroke="#047857"
        strokeWidth="2"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
};

export default CoveragePreview;
