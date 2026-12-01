const express = require("express");
const router = express.Router();

const User = require("../models/User");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");



// 🔍 TEST ROUTE
router.get("/test", (req, res) => {
  res.send("Auth route working ✅");
});


// 🔐 VERIFY TOKEN (IMPROVED)
const verifyToken = (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      success: false,
      message: "No token provided",
    });
  }

  const token = authHeader.split(" ")[1];

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    req.user = decoded;
    next();
  } catch (err) {
    console.error("TOKEN ERROR:", err.message);

    return res.status(401).json({
      success: false,
      message: "Invalid token",
    });
  }
};


// 🧑‍💼 ADMIN ONLY
const isAdmin = (req, res, next) => {
  console.log("USER ROLE:", req.user?.role);

  if (req.user.role !== "admin") {
    return res.status(403).json({
      success: false,
      message: "Access denied (Admin only)",
    });
  }
  next();
};


// 🚚 DELIVERY ONLY
const isDelivery = (req, res, next) => {
  if (req.user.role !== "delivery") {
    return res.status(403).json({
      success: false,
      message: "Access denied (Delivery only)",
    });
  }
  next();
};

// ==============================
// ✅ REGISTER (CUSTOMER OR DELIVERY)
// ==============================
router.post("/register", async (req, res) => {
  try {
    let { username, email, mobile, password, role } = req.body;
    const assignedRole = role || "user";
    if (!["user", "delivery"].includes(assignedRole)) {
      return res.status(400).json({
        success: false,
        message: "Invalid account role",
      });
    }

    username = typeof username === "string" ? username.trim().toLowerCase() : "";
    if (!email || !mobile || !password || (assignedRole === "user" && !username)) {
      return res.status(400).json({
        success: false,
        message:
          assignedRole === "user"
            ? "Username, email, mobile and password required"
            : "Email, mobile and password required",
      });
    }

    if (
      assignedRole === "user" &&
      !/^[a-zA-Z0-9._-]{3,30}$/.test(username)
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Username must be 3–30 characters and use only letters, numbers, dots, underscores, or hyphens",
      });
    }

    email = email.toLowerCase().trim();
    mobile = mobile.trim();

    const { address = "", latitude, longitude } = req.body;
    const hasLatitude =
      latitude !== undefined && latitude !== null && String(latitude).trim() !== "";
    const hasLongitude =
      longitude !== undefined && longitude !== null && String(longitude).trim() !== "";
    if (hasLatitude !== hasLongitude) {
      return res.status(400).json({
        success: false,
        message: "Both latitude and longitude are required when providing coordinates",
      });
    }

    let savedLatitude = null;
    let savedLongitude = null;
    if (hasLatitude && hasLongitude) {
      savedLatitude = Number(latitude);
      savedLongitude = Number(longitude);
      if (
        !Number.isFinite(savedLatitude) ||
        !Number.isFinite(savedLongitude) ||
        savedLatitude < -90 ||
        savedLatitude > 90 ||
        savedLongitude < -180 ||
        savedLongitude > 180 ||
        (savedLatitude === 0 && savedLongitude === 0)
      ) {
        return res.status(400).json({
          success: false,
          message: "Valid latitude and longitude are required",
        });
      }
    }

    const duplicateChecks = [{ email }, { mobile }];
    if (assignedRole === "user") duplicateChecks.push({ username });
    const existingUser = await User.findOne({ $or: duplicateChecks });

    if (existingUser) {
      const usernameTaken =
        assignedRole === "user" && existingUser.username === username;
      return res.status(usernameTaken ? 409 : 400).json({
        success: false,
        message: usernameTaken
          ? "Username already taken"
          : "Email or mobile already registered",
      });
    }

    const hashedPassword =
      await bcrypt.hash(
        password,
        10
      );

    const user = new User({
      ...(assignedRole === "user" ? { username } : {}),
      email,
      mobile,
      password:
        hashedPassword,
      role: assignedRole,
      address: typeof address === "string" ? address.trim() : "",
      latitude: savedLatitude,
      longitude: savedLongitude,
    });

    await user.save();

    res.status(201).json({
      success: true,
      message:
        "User registered successfully",
    });

  } catch (err) {

    if (err.code === 11000) {
      const duplicateField = Object.keys(err.keyPattern || {})[0];
      return res.status(409).json({
        success: false,
        message: duplicateField === "username"
          ? "Username already taken"
          : "Email or mobile already registered",
      });
    }

    console.error(
      "Register error:",
      err
    );

    res.status(500).json({
      success: false,
      message:
        "Server error",
    });
  }
});


// ==============================
// ✅ LOGIN (EMAIL OR MOBILE)
// ==============================
router.post("/login", async (req, res) => {
  try {
    let { login, password } = req.body;

    if (!login || !password) {
      return res.status(400).json({
        success: false,
        message: "All fields required",
      });
    }

    login = login.trim();

    // 🔐 ADMIN LOGIN
    if (
      login.toLowerCase() === process.env.ADMIN_EMAIL &&
      password === process.env.ADMIN_PASSWORD
    ) {
      const token = jwt.sign(
        {
          id: "admin-fixed-id",
          role: "admin",
          email: login,
        },
        process.env.JWT_SECRET,
        { expiresIn: "7d" }
      );

      return res.json({
        success: true,
        token,
        user: {
          id: "admin-fixed-id",
          email: login,
          role: "admin",
        },
      });
    }

    // ✅ FIND USER BY EMAIL OR MOBILE
    const user = await User.findOne({
      $or: [
        { email: login.toLowerCase() },
        { mobile: login }
      ]
    });

    if (!user) {
      return res.status(400).json({
        success: false,
        message: "User not found",
      });
    }

    const isMatch = await bcrypt.compare(
      password,
      user.password
    );

    if (!isMatch) {
      return res.status(400).json({
        success: false,
        message: "Wrong password",
      });
    }

    const token = jwt.sign(
      {
        id: user._id,
        role: user.role,
        email: user.email,
      },
      process.env.JWT_SECRET,
      { expiresIn: "7d" }
    );

    res.json({
      success: true,
      token,
      user,
    });

  } catch (err) {
    console.error("Login error:", err);

    res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
});


// ==============================
// ✅ GET DELIVERY PARTNERS
// ==============================
router.get("/delivery-partners", verifyToken, isAdmin, async (req, res) => {
  try {
    const partners = await User.find({ role: "delivery" })
      .select("_id email")
      .lean();

    res.json({
      success: true,
      partners,
    });

  } catch (err) {
    console.error("Fetch partners error:", err);
    res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
});


// 🔐 GET CURRENT USER
router.get("/me", verifyToken, async (req, res) => {
  try {
    const user = await User.findById(req.user.id)
      .select("-password")
      .lean();

    res.json({
      success: true,
      user,
    });

  } catch (err) {
    console.error("Fetch user error:", err);
    res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
});


module.exports = router;

// 🔥 EXPORT MIDDLEWARE
module.exports.verifyToken = verifyToken;
module.exports.isAdmin = isAdmin;
module.exports.isDelivery = isDelivery;