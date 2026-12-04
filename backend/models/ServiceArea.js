const mongoose = require("mongoose");

const serviceAreaSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    type: { type: String, enum: ["circle", "polygon"], default: "circle" },
    center: {
      lat: { type: Number, default: null },
      lng: { type: Number, default: null },
    },
    radiusMeters: { type: Number, default: null, min: 1 },
    polygon: [
      {
        lat: { type: Number, required: true },
        lng: { type: Number, required: true },
      },
    ],
    geometry: { type: mongoose.Schema.Types.Mixed, default: null },
    active: { type: Boolean, default: false },
  },
  { timestamps: true }
);

module.exports = mongoose.model("ServiceArea", serviceAreaSchema);
