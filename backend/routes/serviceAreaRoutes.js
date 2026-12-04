const express = require("express");
const router = express.Router();
const ServiceArea = require("../models/ServiceArea");
const { verifyToken, isAdmin } = require("./authRoutes");
const { validateServiceArea } = require("../services/serviceAreaService");

const handleServiceAreaError = (res, error, action) => {
  if (error.name === "ValidationError" || error.name === "CastError") {
    return res.status(400).json({ success: false, message: error.message });
  }
  if (error.code === 11000) {
    return res.status(409).json({ success: false, message: "A coverage area with these details already exists" });
  }
  console.error(`${action} failed:`, error);
  return res.status(500).json({ success: false, message: `Unable to ${action.toLowerCase()}` });
};

router.get("/public", async (req, res) => {
  const areas = await ServiceArea.find({ active: true })
    .select("name type center radiusMeters polygon geometry")
    .lean();
  res.json({ success: true, areas });
});

router.get("/", verifyToken, isAdmin, async (req, res) => {
  const areas = await ServiceArea.find().sort({ createdAt: -1 }).lean();
  res.json({ success: true, areas });
});

router.post("/", verifyToken, isAdmin, async (req, res) => {
  try {
    const type = req.body.type || "circle";
    if (!["circle", "polygon"].includes(type)) {
      return res.status(400).json({ success: false, message: "Invalid coverage type" });
    }

    const areaData = {
      name: req.body.name,
      type,
      center: req.body.center || null,
      radiusMeters: req.body.radiusMeters ?? null,
      polygon: Array.isArray(req.body.polygon) ? req.body.polygon : [],
      geometry: req.body.geometry ?? null,
      active: req.body.active === true,
    };
    const validationError = validateServiceArea(areaData);
    if (validationError) {
      return res.status(400).json({ success: false, message: validationError });
    }

    const area = await ServiceArea.create(areaData);
    res.status(201).json({ success: true, area });
  } catch (error) {
    return handleServiceAreaError(res, error, "Create coverage area");
  }
});

router.put("/:id", verifyToken, isAdmin, async (req, res) => {
  try {
    const existingArea = await ServiceArea.findById(req.params.id);
    if (!existingArea) {
      return res.status(404).json({ success: false, message: "Coverage area not found" });
    }

    const allowedFields = [
      "name",
      "type",
      "center",
      "radiusMeters",
      "polygon",
      "geometry",
      "active",
    ];
    const updates = Object.fromEntries(
      allowedFields
        .filter((field) => Object.prototype.hasOwnProperty.call(req.body, field))
        .map((field) => [field, req.body[field]])
    );
    const candidate = { ...existingArea.toObject(), ...updates };
    const onlyDisablingArea =
      updates.active === false && Object.keys(updates).every((field) => field === "active");
    const validationError = onlyDisablingArea
      ? null
      : validateServiceArea(candidate);
    if (validationError) {
      return res.status(400).json({ success: false, message: validationError });
    }

    const area = await ServiceArea.findByIdAndUpdate(req.params.id, updates, {
      new: true,
      runValidators: true,
    });
    if (!area) {
      return res.status(404).json({ success: false, message: "Coverage area not found" });
    }
    res.json({ success: true, area });
  } catch (error) {
    return handleServiceAreaError(res, error, "Update coverage area");
  }
});

router.delete("/:id", verifyToken, isAdmin, async (req, res) => {
  try {
    const area = await ServiceArea.findByIdAndDelete(req.params.id);
    if (!area) return res.status(404).json({ success: false, message: "Coverage area not found" });
    res.json({ success: true });
  } catch (error) {
    return handleServiceAreaError(res, error, "Delete coverage area");
  }
});

module.exports = router;
