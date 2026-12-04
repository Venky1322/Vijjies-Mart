const express = require("express");
const router = express.Router();
const ServiceArea = require("../models/ServiceArea");
const { verifyToken, isAdmin } = require("./authRoutes");

router.get("/public", async (req, res) => {
  const areas = await ServiceArea.find({ active: true }).select("name type center radiusMeters polygon").lean();
  res.json({ success: true, areas });
});

router.get("/", verifyToken, isAdmin, async (req, res) => {
  const areas = await ServiceArea.find().sort({ createdAt: -1 }).lean();
  res.json({ success: true, areas });
});

router.post("/", verifyToken, isAdmin, async (req, res) => {
  try {
    const area = await ServiceArea.create({
      name: String(req.body.name || "").trim(),
      type: req.body.type === "polygon" ? "polygon" : "circle",
      center: req.body.center || null,
      radiusMeters: req.body.radiusMeters == null ? null : Number(req.body.radiusMeters),
      polygon: Array.isArray(req.body.polygon) ? req.body.polygon : [],
      active: req.body.active !== false,
    });
    res.status(201).json({ success: true, area });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

router.put("/:id", verifyToken, isAdmin, async (req, res) => {
  const area = await ServiceArea.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
  if (!area) return res.status(404).json({ success: false, message: "Coverage area not found" });
  res.json({ success: true, area });
});

router.delete("/:id", verifyToken, isAdmin, async (req, res) => {
  const area = await ServiceArea.findByIdAndDelete(req.params.id);
  if (!area) return res.status(404).json({ success: false, message: "Coverage area not found" });
  res.json({ success: true });
});

module.exports = router;
