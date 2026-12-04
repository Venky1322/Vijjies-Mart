import { useCallback, useEffect, useState, useRef } from "react";
import { motion as Motion } from "framer-motion";
import jsPDF from "jspdf";
import { useNavigate } from "react-router-dom";
import { apiUrl } from "../config/api";
import { useNotification } from "../context/useNotification";
import CoveragePreview from "../components/CoveragePreview";

const parseVoiceProducts = (text) => {
  if (typeof text !== "string" || !text.trim()) {
    return [];
  }

  const ignoredWords = new Set([
    "kg",
    "kilo",
    "kilos",
    "rupee",
    "rupees",
    "rs",
    "per",
  ]);
  const prices = text.matchAll(/\d+(?:\.\d+)?/g);
  const parsedProducts = [];
  let previousPriceEnd = 0;

  for (const priceMatch of prices) {
    const price = Number(priceMatch[0]);
    const productName = text
      .slice(previousPriceEnd, priceMatch.index)
      .replace(/[^a-zA-Z\s'-]/g, " ")
      .split(/\s+/)
      .filter((word) => word && !ignoredWords.has(word.toLowerCase()))
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
      .join(" ");

    if (productName && Number.isFinite(price) && price > 0) {
      parsedProducts.push({
        name: productName,
        pricePerKg: price,
      });
    }

    previousPriceEnd = priceMatch.index + priceMatch[0].length;
  }

  return parsedProducts;
};

const filterRecentOrders = (ordersData = []) => {
  const now = Date.now();
  const thirtyMinutes = 30 * 60 * 1000;

  return ordersData.filter((order) => {
    const createdTime = new Date(order.createdAt).getTime();
    if (!Number.isFinite(createdTime)) return false;
    const age = now - createdTime;
    return age >= 0 && age <= thirtyMinutes;
  });
};

const initialCouponForm = {
  code: "NEWYEAR20",
  description: "New Year 20% offer",
  discountType: "percentage",
  discountValue: 20,
  maxDiscount: "",
  minimumOrderAmount: "",
  startDate: "",
  expiryDate: "",
  usageLimit: "",
  perCustomerLimit: "",
  firstOrderOnly: false,
  freeDelivery: false,
  stackable: false,
  active: false,
};

const initialAreaForm = {
  name: "",
  type: "circle",
  lat: "",
  lng: "",
  radiusMeters: "",
  geometryJson: "",
  active: false,
};

const geometryForServiceArea = (area) => {
  if (area.geometry) return area.geometry;
  if (!Array.isArray(area.polygon) || area.polygon.length < 3) return null;

  const ring = area.polygon.map(({ lat, lng }) => [lng, lat]);
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    ring.push([...first]);
  }
  return { type: "Polygon", coordinates: [ring] };
};

const AdminDashboard = () => {

  const navigate = useNavigate();
  const { notify } = useNotification();

  const [orders, setOrders] = useState([]);
  const [products, setProducts] = useState([]);
  const [partners, setPartners] = useState([]);

  const [newProduct, setNewProduct] = useState({
    name: "",
    pricePerKg: "",
    stock: 10,
  });

  const [selectedFile, setSelectedFile] =
    useState(null);

  const [editingId, setEditingId] =
    useState(null);

  const [editData, setEditData] =
    useState({});

  const [selectedPartners, setSelectedPartners] =
    useState({});

  const [isListening, setIsListening] = useState(false);
  const [voiceText, setVoiceText] = useState("");
  const [parsedProducts, setParsedProducts] = useState([]);
  const [hasParsedVoice, setHasParsedVoice] = useState(false);
  const [voiceComparison, setVoiceComparison] = useState([]);
  const [hasComparedVoice, setHasComparedVoice] = useState(false);
  const [voiceProductImages, setVoiceProductImages] = useState({});
  const [isApplyingChanges, setIsApplyingChanges] = useState(false);
  const [changeMessage, setChangeMessage] = useState("");
  const [coupons, setCoupons] = useState([]);
  const [serviceAreas, setServiceAreas] = useState([]);
  const [couponForm, setCouponForm] = useState(initialCouponForm);
  const [areaForm, setAreaForm] = useState(initialAreaForm);
  const [editingCouponId, setEditingCouponId] = useState(null);
  const [editingServiceAreaId, setEditingServiceAreaId] = useState(null);

  // ✅ refresh flag
  const isManualRefresh = useRef(false);

  const fetchOrders = useCallback(async () => {
    try {
      const res = await fetch(apiUrl("/orders"), {
        headers: {
          Authorization: `Bearer ${localStorage.getItem("token") || ""}`,
        },
      });

      if (!res.ok) {
        throw new Error(`Orders request failed with status ${res.status}`);
      }

      const data = await res.json().catch(() => ({}));
      setOrders(filterRecentOrders(Array.isArray(data.orders) ? data.orders : []));
    } catch (err) {
      console.error("Fetch orders error:", err);
      setOrders([]);
    }
  }, []);

  useEffect(() => {
    void fetchOrders();
    fetchProducts();
    fetchPartners();

    // 🔄 Auto refresh every 10 seconds
    const interval = setInterval(() => {
      void fetchOrders();
    }, 10000);

    // 🧹 Cleanup when component closes
    return () => clearInterval(interval);
  }, [fetchOrders]);

  useEffect(() => {
    const token = localStorage.getItem("token") || "";
    Promise.all([
      fetch(apiUrl("/coupons"), { headers: { Authorization: `Bearer ${token}` } }).then((res) => res.json()),
      fetch(apiUrl("/service-areas"), { headers: { Authorization: `Bearer ${token}` } }).then((res) => res.json()),
    ]).then(([couponData, areaData]) => {
      setCoupons(couponData.coupons || []);
      setServiceAreas(areaData.areas || []);
    }).catch((error) => console.error("Unable to load admin settings:", error));
  }, []);


  // ✅ FETCH PRODUCTS
  const fetchProducts = async () => {
    try {
      const res = await fetch(apiUrl("/products"));

      if (!res.ok) {
        throw new Error(`Products request failed with status ${res.status}`);
      }

      const data = await res.json().catch(() => ({}));
      setProducts(Array.isArray(data.products) ? data.products : []);
    } catch (err) {
      console.error("Fetch products error:", err);
      setProducts([]);
    }
  };

  // ✅ FETCH PARTNERS
  const fetchPartners = async () => {
    try {
      const token = localStorage.getItem("token");

      const res = await fetch(apiUrl("/auth/delivery-partners"), {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!res.ok) {
        throw new Error(`Delivery partners request failed with status ${res.status}`);
      }

      const data = await res.json().catch(() => ({}));
      setPartners(Array.isArray(data.partners) ? data.partners : []);
    } catch (err) {
      console.error("Fetch partners error:", err);
      setPartners([]);
    }
  };
  // 📍 OPEN CUSTOMER LOCATION IN GOOGLE MAPS
  const openCustomerLocation = (location) => {
    if (
      !location ||
      typeof location.lat !== "number" ||
      typeof location.lng !== "number" ||
      (location.lat === 0 && location.lng === 0)
    ) {
      notify("Customer location is not available.", "warning");
      return;
    }
    const googleMapsUrl =
      `https://www.google.com/maps?q=${location.lat},${location.lng}`;
    window.open(googleMapsUrl, "_blank");
  };

  // 📍 OPEN DELIVERY PARTNER LIVE LOCATION
  const openDeliveryLocation = (partner) => {
    const location = partner?.liveLocation;

    if (
      !location ||
      typeof location.lat !== "number" ||
      typeof location.lng !== "number"
    ) {
      notify("Live location is not available yet.", "warning");
      return;
    }

    const googleMapsUrl =
      `https://www.google.com/maps?q=${location.lat},${location.lng}`;

    window.open(googleMapsUrl, "_blank");
  };

  // ✅ REFRESH BUTTON
  const handleRefresh = async () => {
    try {
      isManualRefresh.current = true;
      const res = await fetch(apiUrl("/orders"), {
        headers: {
          Authorization: `Bearer ${localStorage.getItem("token") || ""}`,
        },
      });
      const data = await res.json();
      setOrders(filterRecentOrders(data.orders || []));
      setTimeout(() => { isManualRefresh.current = false; }, 2000);
    } catch (err) {
      console.error("Refresh error:", err);
    }
  };

  // ✅ ADD PRODUCT
  const addProduct = async () => {
    const pricePerKg = Number(newProduct.pricePerKg);
    const stock = Number(newProduct.stock);

    if (!newProduct.name.trim()) {
      notify("Product name is required.", "warning");
      return;
    }

    if (!Number.isFinite(pricePerKg) || pricePerKg <= 0) {
      notify("Price must be greater than 0.", "warning");
      return;
    }

    if (String(newProduct.stock).trim() === "" || !Number.isFinite(stock) || stock < 0) {
      notify("Stock must be 0 or greater.", "warning");
      return;
    }

    if (!selectedFile) {
      notify("Product image is required.", "warning");
      return;
    }

    const formData = new FormData();

    formData.append(
      "name",
      newProduct.name
    );

    formData.append(
      "pricePerKg",
      newProduct.pricePerKg
    );

    formData.append("stock", newProduct.stock);

    formData.append(
      "image",
      selectedFile
    );

    await fetch(apiUrl("/products"), {

      method: "POST",

      body: formData,
    });

    fetchProducts();
  };

  // ✅ DELETE PRODUCT
  const deleteProduct = async (id) => {

    await fetch(
      apiUrl(`/products/${id}`),
      {
        method: "DELETE",
      }
    );

    fetchProducts();
  };

  // ✅ START EDIT
  const startEdit = (p) => {

    setEditingId(p._id);

    setEditData({
      name: p.name,
      pricePerKg: p.pricePerKg,
      stock: p.stock ?? 0,
    });
  };

  // ✅ SAVE EDIT
  const saveEdit = async (id) => {
    const pricePerKg = Number(editData.pricePerKg);
    const stock = Number(editData.stock);

    if (!editData.name?.trim()) {
      notify("Product name is required.", "warning");
      return;
    }

    if (!Number.isFinite(pricePerKg) || pricePerKg <= 0) {
      notify("Price must be greater than 0.", "warning");
      return;
    }

    if (String(editData.stock).trim() === "" || !Number.isFinite(stock) || stock < 0) {
      notify("Stock must be 0 or greater.", "warning");
      return;
    }

    await fetch(
      apiUrl(`/products/${id}`),
      {

        method: "PUT",

        headers: {
          "Content-Type":
            "application/json",
        },

        body: JSON.stringify({
          name: editData.name,
          pricePerKg,
          stock,
        }),
      }
    );

    setEditingId(null);

    fetchProducts();
  };

  // ✅ ASSIGN DELIVERY
  const assignPartner = async (orderId) => {

    const partnerId =
      selectedPartners[orderId];

    if (!partnerId) {
      notify("Select a delivery partner.", "warning");
      return;
    }

    await fetch(
      apiUrl(`/orders/${orderId}/assign`),
      {

        method: "PUT",

        headers: {
          "Content-Type":
            "application/json",
          Authorization: `Bearer ${localStorage.getItem("token") || ""}`,
        },

        body: JSON.stringify({
          partnerId,
          earning: 50,
        }),
      }
    );

    fetchOrders();
  };

  // ✅ GENERATE PDF
  const generateInvoicePDF = (order) => {

    const doc = new jsPDF();

    let y = 20;

    // =========================
    // HEADER
    // =========================
    doc.setFontSize(22);
    doc.setTextColor(0, 128, 0);

    doc.text(
      "FreshVeg Invoice",
      70,
      y
    );

    y += 15;

    doc.setTextColor(0, 0, 0);
    doc.setFontSize(12);

    doc.text(
      `Customer: ${order.userEmail}`,
      15,
      y
    );

    y += 8;

    doc.text(
      `Order ID: ${order._id}`,
      15,
      y
    );

    y += 8;

    doc.text(
      `Date: ${new Date(order.createdAt).toLocaleString()}`,
      15,
      y
    );

    y += 15;

    // =========================
    // TABLE HEADER
    // =========================
    doc.setFillColor(
      34,
      197,
      94
    );

    doc.rect(
      10,
      y - 6,
      190,
      10,
      "F"
    );

    doc.setTextColor(
      255,
      255,
      255
    );

    doc.text(
      "Product",
      15,
      y
    );

    doc.text(
      "Weight",
      70,
      y
    );

    doc.text(
      "Price/Kg",
      110,
      y
    );

    doc.text(
      "Total",
      160,
      y
    );

    y += 12;

    doc.setTextColor(
      0,
      0,
      0
    );

    let grandTotal = 0;

    // =========================
    // ITEMS
    // =========================
    order.items?.forEach((item) => {

      const itemName =
        item.name ||
        item.productId?.name ||
        "Vegetable";

      const weight = parseFloat(
        item.weight || 1
      );

      // ✅ PRODUCT ID
      const productId =
        item.productId?._id ||
        item.productId ||
        item.id;

      // ✅ MATCH BY PRODUCT ID
      let matchedProduct =
        products.find(
          (product) =>
            String(product._id) ===
            String(productId)
        );

      // ✅ FALLBACK MATCH BY NAME
      if (!matchedProduct) {

        matchedProduct =
          products.find(
            (product) =>
              product.name
                ?.toLowerCase()
                .trim() ===
              itemName
                ?.toLowerCase()
                .trim()
          );
      }

      console.log(
        "Matched Product:",
        matchedProduct
      );

      // ✅ PRICE PER KG
      const pricePerKg = parseFloat(
        matchedProduct?.pricePerKg ??
        item.productId?.pricePerKg ??
        item.pricePerKg ??
        0
      );

      // ✅ TOTAL COST
      const itemTotal =
        pricePerKg * weight;

      grandTotal += itemTotal;

      doc.text(
        itemName,
        15,
        y
      );

      doc.text(
        `${weight} Kg`,
        70,
        y
      );

      doc.text(
        `₹${pricePerKg.toFixed(2)}`,
        110,
        y
      );

      doc.text(
        `₹${itemTotal.toFixed(2)}`,
        160,
        y
      );

      y += 10;

      // =========================
      // PAGE BREAK
      // =========================
      if (y > 270) {

        doc.addPage();

        y = 20;

        doc.setFillColor(
          34,
          197,
          94
        );

        doc.rect(
          10,
          y - 6,
          190,
          10,
          "F"
        );

        doc.setTextColor(
          255,
          255,
          255
        );

        doc.text(
          "Product",
          15,
          y
        );

        doc.text(
          "Weight",
          70,
          y
        );

        doc.text(
          "Price/Kg",
          110,
          y
        );

        doc.text(
          "Total",
          160,
          y
        );

        y += 12;

        doc.setTextColor(
          0,
          0,
          0
        );
      }
    });

    // =========================
    // GST removed: final amount is the trusted order total
    const finalAmount =
      grandTotal;

    y += 10;

    doc.line(
      10,
      y,
      190,
      y
    );

    y += 12;

    doc.setFontSize(12);

    doc.text(
      `Subtotal : ₹${grandTotal.toFixed(2)}`,
      120,
      y
    );

    y += 10;


    doc.setFontSize(15);

    doc.setTextColor(
      0,
      128,
      0
    );

    doc.text(
      `Grand Total : ₹${finalAmount.toFixed(2)}`,
      105,
      y
    );

    // =========================
    // FOOTER
    // =========================
    y += 20;

    doc.setFontSize(11);

    doc.setTextColor(
      0,
      0,
      0
    );

    doc.text(
      "Thank you for shopping with FreshVeg ❤️",
      45,
      y
    );

    y += 8;

    doc.text(
      "Fresh Vegetables Delivered Fast 🚚",
      55,
      y
    );

    return doc;
  };
  // ✅ DOWNLOAD INVOICE ONLY
  const downloadInvoice = (order) => {

    try {

      const doc =
        generateInvoicePDF(order);

      // ✅ DOWNLOAD PDF
      doc.save(
        `Invoice-${order._id}.pdf`
      );

      notify("Invoice downloaded successfully.", "success");

    } catch (err) {

      console.log(err);

      notify("Failed to download invoice.", "error");
    }
  };
  const shareCustomerLocation = async (location) => {
    if (
      !location ||
      typeof location.lat !== "number" ||
      typeof location.lng !== "number"
    ) {
      notify("Customer location is not available.", "warning");
      return;
    }

    const googleMapsUrl =
      `https://www.google.com/maps?q=${location.lat},${location.lng}`;

    try {
      if (navigator.share) {
        await navigator.share({
          title: "Customer Location",
          text: "Open customer location in Google Maps",
          url: googleMapsUrl,
        });
      } else {
        await navigator.clipboard.writeText(
          googleMapsUrl
        );

        notify("Location link copied successfully.", "success");
      }
    } catch (error) {
      console.log("Share error:", error);
    }
  };

  const startVoiceRecognition = () => {
    const SpeechRecognition =
      window.SpeechRecognition ||
      window.webkitSpeechRecognition;

    if (!SpeechRecognition) {
      notify("Speech recognition is not supported by this browser.", "warning");
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = "en-IN";
    recognition.continuous = false;
    recognition.interimResults = false;

    recognition.onstart = () => {
      setIsListening(true);
    };

    recognition.onresult = (event) => {
      const result = event?.results?.[0]?.[0];
      const transcript = result?.transcript?.trim();

      if (!transcript) {
        setChangeMessage("Voice input was not captured. Please try again.");
        return;
      }

      setVoiceText(transcript);
      setParsedProducts([]);
      setHasParsedVoice(false);
      setVoiceComparison([]);
      setHasComparedVoice(false);
      setVoiceProductImages({});
      setChangeMessage("");
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognition.onerror = (event) => {
      setIsListening(false);
      setChangeMessage(
        event?.error === "no-speech"
          ? "No speech was detected. Please try again."
          : "Speech recognition failed. Please try again."
      );
    };

    recognition.start();
  };

  const handleParseVoice = () => {
    if (!voiceText.trim()) {
      setChangeMessage("Please record or type a voice note before parsing it.");
      return;
    }

    setParsedProducts(parseVoiceProducts(voiceText));
    setHasParsedVoice(true);
    setVoiceComparison([]);
    setHasComparedVoice(false);
    setVoiceProductImages({});
    setChangeMessage("");
  };

  const handleCompareVoice = () => {
    const comparison = parsedProducts.map((voiceProduct) => {
      const existingProduct = products.find(
        (product) =>
          product.name?.trim().toLowerCase() ===
          voiceProduct.name.trim().toLowerCase()
      );

      if (!existingProduct) {
        return {
          ...voiceProduct,
          status: "NEW",
        };
      }

      const existingPricePerKg = Number(existingProduct.pricePerKg);

      return {
        ...voiceProduct,
        existingProduct,
        existingPricePerKg,
        status:
          existingPricePerKg === voiceProduct.pricePerKg
            ? "NO CHANGE"
            : "UPDATE",
      };
    });

    setVoiceComparison(comparison);
    setHasComparedVoice(true);
    setVoiceProductImages({});
    setChangeMessage("");
  };

  const cancelVoiceChanges = () => {
    setVoiceComparison([]);
    setHasComparedVoice(false);
    setVoiceProductImages({});
    setParsedProducts([]);
    setHasParsedVoice(false);
    setVoiceText("");
    setChangeMessage("");
  };

  const missingVoiceImageProducts = voiceComparison.filter(
    (product) =>
      product.status === "NEW" &&
      !voiceProductImages[product.name.trim().toLowerCase()]
  );

  const applyVoiceChanges = async () => {
    if (isApplyingChanges || !hasComparedVoice) {
      return;
    }

    if (missingVoiceImageProducts.length > 0) {
      setChangeMessage(
        `Please upload images for all new products before confirming. Image required for: ${missingVoiceImageProducts
          .map((product) => product.name)
          .join(", ")}.`
      );
      return;
    }

    setIsApplyingChanges(true);
    setChangeMessage("");

    const appliedChanges = [];
    const failedChanges = [];
    const failedProducts = [];

    try {
      for (const product of voiceComparison) {
        if (product.status === "NO CHANGE") {
          continue;
        }

        try {
          let response;

          if (product.status === "UPDATE") {
            const existingProduct = product.existingProduct;

            if (!existingProduct?._id) {
              throw new Error("The existing product could not be identified.");
            }

            response = await fetch(apiUrl(`/products/${existingProduct._id}`), {
              method: "PUT",
              headers: {
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                name: existingProduct.name,
                pricePerKg: product.pricePerKg,
                stock: existingProduct.stock,
              }),
            });
          } else if (product.status === "NEW") {
            const formData = new FormData();
            formData.append("name", product.name);
            formData.append("pricePerKg", String(product.pricePerKg));
            formData.append("stock", "10");
            formData.append(
              "image",
              voiceProductImages[product.name.trim().toLowerCase()]
            );

            response = await fetch(apiUrl("/products"), {
              method: "POST",
              body: formData,
            });
          } else {
            continue;
          }

          if (!response.ok) {
            throw new Error(`Request failed with status ${response.status}.`);
          }

          appliedChanges.push(product.name);
        } catch (error) {
          console.error(`Failed to apply voice product change for ${product.name}:`, error);
          failedChanges.push(
            `Failed to ${product.status === "UPDATE" ? "update" : "add"} ${product.name}.`
          );
          failedProducts.push(product);
        }
      }

      if (appliedChanges.length > 0) {
        try {
          await fetchProducts();
        } catch (error) {
          console.error("Failed to refresh products after voice changes:", error);
          failedChanges.push("The product list could not be refreshed.");
        }
      }

      if (failedChanges.length > 0 && appliedChanges.length > 0) {
        setChangeMessage(
          `Changes completed with ${failedChanges.length} failure${
            failedChanges.length === 1 ? "" : "s"
          }. ${failedChanges.join(" ")}`
        );
      } else if (failedChanges.length > 0) {
        setChangeMessage(
          `No voice product changes were applied. ${failedChanges.join(" ")}`
        );
      } else if (appliedChanges.length > 0) {
        setChangeMessage("Voice product changes applied successfully.");
      } else {
        setChangeMessage("No changes were needed.");
      }

      if (failedChanges.length === 0) {
        setVoiceText("");
        setParsedProducts([]);
        setHasParsedVoice(false);
        setVoiceComparison([]);
        setHasComparedVoice(false);
        setVoiceProductImages({});
      } else {
        setVoiceComparison(failedProducts);
        setVoiceProductImages((currentImages) =>
          Object.fromEntries(
            failedProducts
              .filter((product) => product.status === "NEW")
              .map((product) => {
                const imageKey = product.name.trim().toLowerCase();
                return [imageKey, currentImages[imageKey]];
              })
              .filter(([, image]) => image)
          )
        );
        setHasComparedVoice(failedProducts.length > 0);
      }

    } catch (error) {
      console.error("Failed to apply voice product changes:", error);
      setChangeMessage(
        appliedChanges.length > 0
          ? "Changes were applied, but an unexpected error occurred while finishing. Check the product list before retrying."
          : "The voice product changes could not be completed. Check the error and try again."
      );
      setVoiceComparison([]);
      setHasComparedVoice(false);
      setVoiceProductImages({});
    } finally {
      setIsApplyingChanges(false);
    }
  };

  const hasMissingVoiceImages = missingVoiceImageProducts.length > 0;

  const refreshCouponAndAreas = async () => {
    const token = localStorage.getItem("token") || "";
    const [couponsRes, areasRes] = await Promise.all([
      fetch(apiUrl("/coupons"), { headers: { Authorization: `Bearer ${token}` } }),
      fetch(apiUrl("/service-areas"), { headers: { Authorization: `Bearer ${token}` } }),
    ]);
    if (!couponsRes.ok || !areasRes.ok) {
      throw new Error("Unable to refresh admin settings");
    }
    const couponsData = await couponsRes.json();
    const areasData = await areasRes.json();
    setCoupons(couponsData.coupons || []);
    setServiceAreas(areasData.areas || []);
  };

  const createCoupon = async (event) => {
    event.preventDefault();
    const token = localStorage.getItem("token") || "";
    try {
      const response = await fetch(apiUrl(editingCouponId ? `/coupons/${editingCouponId}` : "/coupons"), {
        method: editingCouponId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ ...couponForm, stackable: false, freeDelivery: false }),
      });
      const data = await response.json();
      if (!response.ok) {
        return notify(data.message || "Unable to save coupon", "error");
      }
      notify(
        data.coupon?.active
          ? "Coupon updated."
          : "Coupon saved disabled. Review its settings before enabling it.",
        "success"
      );
      setEditingCouponId(null);
      setCouponForm(initialCouponForm);
      await refreshCouponAndAreas();
    } catch (error) {
      console.error("Unable to save coupon:", error);
      notify("Unable to save coupon. Check the connection and try again.", "error");
    }
  };

  const toggleCoupon = async (coupon) => {
    const token = localStorage.getItem("token") || "";
    try {
      const response = await fetch(apiUrl(`/coupons/${coupon._id}`), {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ active: !coupon.active }),
      });
      const data = await response.json();
      if (!response.ok) {
        return notify(data.message || "Unable to update coupon", "error");
      }
      await refreshCouponAndAreas();
    } catch (error) {
      console.error("Unable to update coupon:", error);
      notify("Unable to update coupon. Check the connection and try again.", "error");
    }
  };

  const editCoupon = (coupon) => {
    setEditingCouponId(coupon._id);
    setCouponForm({
      code: coupon.code,
      description: coupon.description || "",
      discountType: coupon.discountType,
      discountValue: coupon.discountValue,
      maxDiscount: coupon.maxDiscount ?? "",
      minimumOrderAmount: coupon.minimumOrderAmount ?? "",
      startDate: coupon.startDate ? new Date(coupon.startDate).toISOString().slice(0, 10) : "",
      expiryDate: coupon.expiryDate ? new Date(coupon.expiryDate).toISOString().slice(0, 10) : "",
      usageLimit: coupon.usageLimit ?? "",
      perCustomerLimit: coupon.perCustomerLimit ?? "",
      firstOrderOnly: Boolean(coupon.firstOrderOnly),
      freeDelivery: false,
      stackable: false,
      active: Boolean(coupon.active),
    });
  };

  const deleteCoupon = async (coupon) => {
    if (!window.confirm(`Delete coupon ${coupon.code}?`)) return;
    const token = localStorage.getItem("token") || "";
    try {
      const response = await fetch(apiUrl(`/coupons/${coupon._id}`), {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (!response.ok) {
        return notify(data.message || "Unable to delete coupon", "error");
      }
      await refreshCouponAndAreas();
    } catch (error) {
      console.error("Unable to delete coupon:", error);
      notify("Unable to delete coupon. Check the connection and try again.", "error");
    }
  };

  const createServiceArea = async (event) => {
    event.preventDefault();
    const token = localStorage.getItem("token") || "";
    let geometry = null;
    if (areaForm.type === "polygon") {
      try {
        geometry = JSON.parse(areaForm.geometryJson);
      } catch {
        return notify("Enter valid GeoJSON geometry before saving.", "error");
      }
    }

    const body = {
      name: areaForm.name,
      type: areaForm.type,
      center: areaForm.type === "circle"
        ? { lat: Number(areaForm.lat), lng: Number(areaForm.lng) }
        : null,
      radiusMeters: areaForm.type === "circle" ? Number(areaForm.radiusMeters) : null,
      polygon: [],
      geometry,
      active: areaForm.active,
    };

    try {
      const response = await fetch(
        apiUrl(editingServiceAreaId ? `/service-areas/${editingServiceAreaId}` : "/service-areas"),
        {
          method: editingServiceAreaId ? "PUT" : "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify(body),
        }
      );
      const data = await response.json();
      if (!response.ok) {
        return notify(data.message || "Unable to save coverage area", "error");
      }
      notify("Coverage area saved.", "success");
      setEditingServiceAreaId(null);
      setAreaForm(initialAreaForm);
      await refreshCouponAndAreas();
    } catch (error) {
      console.error("Unable to save coverage area:", error);
      notify("Unable to save coverage area. Check the connection and try again.", "error");
    }
  };

  const toggleServiceArea = async (area) => {
    const token = localStorage.getItem("token") || "";
    try {
      const response = await fetch(apiUrl(`/service-areas/${area._id}`), {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ active: !area.active }),
      });
      const data = await response.json();
      if (!response.ok) {
        return notify(data.message || "Unable to update coverage area", "error");
      }
      await refreshCouponAndAreas();
    } catch (error) {
      console.error("Unable to update coverage area:", error);
      notify("Unable to update coverage area. Check the connection and try again.", "error");
    }
  };

  const deleteServiceArea = async (area) => {
    if (!window.confirm(`Remove coverage area ${area.name}?`)) return;
    const token = localStorage.getItem("token") || "";
    try {
      const response = await fetch(apiUrl(`/service-areas/${area._id}`), {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (!response.ok) {
        return notify(data.message || "Unable to remove coverage area", "error");
      }
      await refreshCouponAndAreas();
    } catch (error) {
      console.error("Unable to remove coverage area:", error);
      notify("Unable to remove coverage area. Check the connection and try again.", "error");
    }
  };

  const editServiceArea = (area) => {
    setEditingServiceAreaId(area._id);
    setAreaForm({
      name: area.name,
      type: area.type,
      lat: area.center?.lat ?? "",
      lng: area.center?.lng ?? "",
      radiusMeters: area.radiusMeters ?? "",
      geometryJson: area.type === "polygon"
        ? JSON.stringify(geometryForServiceArea(area) || {}, null, 2)
        : "",
      active: Boolean(area.active),
    });
  };

  return (
    <div className="vm-ops-page min-h-screen p-6 bg-[#F7F8F5] text-[#1F2937]">

      <h1 className="text-3xl text-center font-bold mb-6">
        Admin Dashboard
      </h1>

      <section className="mb-6 rounded-2xl border border-[#E5E7EB] bg-white p-5">
        <h2 className="mb-4 text-xl font-bold">Coupon Management</h2>
        <form onSubmit={createCoupon} className="grid gap-3 md:grid-cols-4">
          {[
            ["code", "Coupon code", "text"],
            ["description", "Description", "text"],
            ["discountValue", "Discount value", "number", true],
            ["maxDiscount", "Maximum discount (blank = none)", "number"],
            ["minimumOrderAmount", "Minimum order (blank = none)", "number"],
            ["usageLimit", "Global usage limit (blank = unlimited)", "number"],
            ["perCustomerLimit", "Per-customer limit (blank = unlimited)", "number"],
            ["startDate", "Start date", "date"],
            ["expiryDate", "Expiry date", "date"],
          ].map(([key, label, type, required = false]) => (
            <label key={key} className="text-xs font-semibold text-gray-700">
              {label}
              <input
                type={type}
                min={type === "number" ? "0" : undefined}
                required={required}
                value={couponForm[key]}
                onChange={(event) => setCouponForm((current) => ({ ...current, [key]: event.target.value }))}
                className="mt-1 w-full rounded-lg border border-gray-300 p-2"
              />
            </label>
          ))}
          <label className="text-xs font-semibold text-gray-700">
            Discount type
            <select value={couponForm.discountType} onChange={(event) => setCouponForm((current) => ({ ...current, discountType: event.target.value }))} className="mt-1 w-full rounded-lg border border-gray-300 p-2">
              <option value="percentage">Percentage</option>
              <option value="fixed">Fixed amount</option>
            </select>
          </label>
          {["firstOrderOnly", "active"].map((key) => (
            <label key={key} className="flex items-center gap-2 text-xs font-semibold text-gray-700">
              <input type="checkbox" checked={couponForm[key]} onChange={(event) => setCouponForm((current) => ({ ...current, [key]: event.target.checked }))} />
              {key === "firstOrderOnly" ? "First successful order only" : "Enable coupon"}
            </label>
          ))}
          <div className="md:col-span-4 rounded-lg bg-amber-50 p-3 text-xs text-amber-900">
            Coupon stacking and free-delivery coupons are disabled until their business rules and delivery charges are configured. New coupons start disabled.
          </div>
          <button type="submit" className="rounded-lg bg-emerald-700 px-4 py-2 font-bold text-white">
            {editingCouponId ? "Save Coupon" : "Create Coupon"}
          </button>
          {editingCouponId && (
            <button
              type="button"
              onClick={() => {
                setEditingCouponId(null);
                setCouponForm(initialCouponForm);
              }}
              className="rounded-lg border border-gray-300 px-4 py-2 font-bold text-gray-700"
            >
              Cancel Edit
            </button>
          )}
        </form>
        <div className="mt-4 space-y-2">
          {coupons.map((coupon) => (
            <div key={coupon._id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 p-3">
              <div>
                <p className="font-bold">{coupon.code} <span className="text-xs font-normal text-gray-500">{coupon.active ? "Active" : "Disabled"} · used {coupon.usageCount || 0} · reserved {coupon.reservedUsageCount || 0}</span></p>
                <p className="text-xs text-gray-600">{coupon.description || `${coupon.discountType}: ${coupon.discountValue}`}</p>
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => editCoupon(coupon)} className="rounded-lg border border-blue-300 px-3 py-1.5 text-xs font-bold text-blue-700">Edit</button>
                <button type="button" onClick={() => toggleCoupon(coupon)} className="rounded-lg border border-emerald-700 px-3 py-1.5 text-xs font-bold text-emerald-800">{coupon.active ? "Disable" : "Enable"}</button>
                <button type="button" onClick={() => deleteCoupon(coupon)} className="rounded-lg border border-red-300 px-3 py-1.5 text-xs font-bold text-red-700">Delete</button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="mb-6 rounded-2xl border border-[#E5E7EB] bg-white p-5">
        <h2 className="mb-4 text-xl font-bold">Delivery Service Area</h2>
        <p className="mb-4 text-sm text-gray-600">
          {serviceAreas.length} configured area(s), {serviceAreas.filter((area) => area.active).length} enabled.
          No Nuzvid boundary is preloaded; use verified GeoJSON only.
        </p>
        <form onSubmit={createServiceArea} className="grid gap-3 md:grid-cols-2">
          <label className="text-xs font-semibold text-gray-700">
            Area name
            <input
              value={areaForm.name}
              onChange={(event) => setAreaForm((current) => ({ ...current, name: event.target.value }))}
              className="mt-1 w-full rounded-lg border border-gray-300 p-2"
              required
            />
          </label>
          <label className="text-xs font-semibold text-gray-700">
            Coverage type
            <select
              value={areaForm.type}
              onChange={(event) => setAreaForm((current) => ({ ...current, type: event.target.value }))}
              className="mt-1 w-full rounded-lg border border-gray-300 p-2"
            >
              <option value="circle">Radius circle</option>
              <option value="polygon">GeoJSON Polygon / MultiPolygon</option>
            </select>
          </label>
          {areaForm.type === "circle" ? (
            <>
              <label className="text-xs font-semibold text-gray-700">
                Center latitude
                <input
                  type="number"
                  step="any"
                  value={areaForm.lat}
                  onChange={(event) => setAreaForm((current) => ({ ...current, lat: event.target.value }))}
                  className="mt-1 w-full rounded-lg border border-gray-300 p-2"
                  required
                />
              </label>
              <label className="text-xs font-semibold text-gray-700">
                Center longitude
                <input
                  type="number"
                  step="any"
                  value={areaForm.lng}
                  onChange={(event) => setAreaForm((current) => ({ ...current, lng: event.target.value }))}
                  className="mt-1 w-full rounded-lg border border-gray-300 p-2"
                  required
                />
              </label>
              <label className="text-xs font-semibold text-gray-700">
                Radius (meters)
                <input
                  type="number"
                  min="1"
                  value={areaForm.radiusMeters}
                  onChange={(event) => setAreaForm((current) => ({ ...current, radiusMeters: event.target.value }))}
                  className="mt-1 w-full rounded-lg border border-gray-300 p-2"
                  required
                />
              </label>
            </>
          ) : (
            <div className="space-y-2 md:col-span-2">
              <label className="block text-xs font-semibold text-gray-700">
                GeoJSON geometry (WGS84; coordinate order is [longitude, latitude])
                <textarea
                  value={areaForm.geometryJson}
                  onChange={(event) => setAreaForm((current) => ({ ...current, geometryJson: event.target.value }))}
                  rows={8}
                  spellCheck="false"
                  className="mt-1 w-full rounded-lg border border-gray-300 p-2 font-mono text-xs"
                  placeholder={'{"type":"Polygon","coordinates":[...]} or {"type":"MultiPolygon","coordinates":[...]}'}
                  required
                />
              </label>
              <CoveragePreview geometryText={areaForm.geometryJson} />
            </div>
          )}
          <label className="flex items-center gap-2 text-xs font-semibold text-gray-700">
            <input
              type="checkbox"
              checked={areaForm.active}
              onChange={(event) => setAreaForm((current) => ({ ...current, active: event.target.checked }))}
            />
            Enable this area after saving
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="rounded-lg bg-emerald-700 px-4 py-2 font-bold text-white">
              {editingServiceAreaId ? "Save Coverage Area" : "Add Coverage Area"}
            </button>
            {editingServiceAreaId && (
              <button
                type="button"
                onClick={() => {
                  setEditingServiceAreaId(null);
                  setAreaForm(initialAreaForm);
                }}
                className="rounded-lg border border-gray-300 px-4 py-2 font-bold text-gray-700"
              >
                Cancel Edit
              </button>
            )}
          </div>
        </form>
        <div className="mt-4 space-y-2">
          {serviceAreas.map((area) => (
            <div key={area._id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 p-3">
              <div>
                <p className="font-bold">{area.name}</p>
                <p className="text-xs text-gray-600">
                  {area.active ? "Enabled" : "Disabled"} · {area.type === "circle" ? `${area.radiusMeters} m radius` : area.geometry?.type || "Legacy polygon"}
                </p>
                {area.type === "polygon" && (
                  <div className="mt-2 max-w-md">
                    <CoveragePreview
                      geometry={geometryForServiceArea(area)}
                      label={`${area.name} coverage boundary`}
                    />
                  </div>
                )}
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => editServiceArea(area)} className="rounded-lg border border-blue-300 px-3 py-1.5 text-xs font-bold text-blue-700">Edit</button>
                <button type="button" onClick={() => toggleServiceArea(area)} className="rounded-lg border border-emerald-700 px-3 py-1.5 text-xs font-bold text-emerald-800">{area.active ? "Disable" : "Enable"}</button>
                <button type="button" onClick={() => deleteServiceArea(area)} className="rounded-lg border border-red-300 px-3 py-1.5 text-xs font-bold text-red-700">Remove</button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="bg-[#F1F8F3] border border-[#E5E7EB] p-4 rounded mb-6">
        <button
          onClick={startVoiceRecognition}
          disabled={isListening || isApplyingChanges}
          className="bg-green-600 px-4 py-2 rounded disabled:opacity-50"
        >
          {isListening ? "🎙️ Listening..." : "🎤 Start Voice"}
        </button>
        {voiceText && (
          <p className="mt-3">
            <strong>You said:</strong> {voiceText}
          </p>
        )}
        <button
          onClick={handleParseVoice}
          disabled={isApplyingChanges}
          className="bg-green-600 px-4 py-2 mt-3 rounded"
        >
          Parse Voice
        </button>
        <div className="mt-4">
          <h2 className="font-semibold">Parsed Products</h2>
          {!voiceText ? (
            <p className="mt-2 text-gray-600">
              No voice input available.
            </p>
          ) : !hasParsedVoice ? (
            <p className="mt-2 text-gray-600">
              Click Parse Voice to extract products.
            </p>
          ) : parsedProducts.length === 0 ? (
            <p className="mt-2 text-gray-600">
              No valid product and price found.
            </p>
          ) : (
            <ul className="mt-2 space-y-1">
              {parsedProducts.map((product, index) => (
                <li key={`${product.name}-${index}`}>
                  {product.name} — ₹{product.pricePerKg}/kg
                </li>
              ))}
            </ul>
          )}
        </div>
        {hasParsedVoice && parsedProducts.length > 0 && (
          <div className="mt-4">
            <button
              onClick={handleCompareVoice}
              disabled={isApplyingChanges}
              className="bg-blue-600 px-4 py-2 rounded"
            >
              Compare with Existing Products
            </button>
            <h2 className="font-semibold mt-4">Comparison Results</h2>
            {!hasComparedVoice ? (
              <p className="mt-2 text-gray-600">
                Compare the parsed products with the loaded catalog.
              </p>
            ) : (
              <ul className="mt-2 space-y-2">
                {voiceComparison.map((product, index) => (
                  <li
                    key={`${product.name}-${index}`}
                    className="bg-white border border-[#E5E7EB] p-2 rounded"
                  >
                    <span className="font-semibold">{product.status}</span>
                    {" — "}
                    {product.name}{" "}
                    {product.status === "UPDATE" ? (
                      <>
                        ₹{product.existingPricePerKg}/kg → ₹{product.pricePerKg}/kg
                      </>
                    ) : product.status === "NEW" ? (
                      <>₹{product.pricePerKg}/kg</>
                    ) : (
                      <>
                        ₹{product.existingPricePerKg}/kg (no change)
                      </>
                    )}
                    {product.status === "NEW" && (
                      <div className="mt-2">
                        <p className="text-sm">Product image required</p>
                        <input
                          type="file"
                          accept="image/*"
                          disabled={isApplyingChanges}
                          onChange={(event) => {
                            const imageFile = event.target.files?.[0];
                            if (!imageFile) {
                              return;
                            }
                            if (!imageFile.type.startsWith("image/")) {
                              setChangeMessage("Please select an image file.");
                              event.target.value = "";
                              return;
                            }

                            const imageKey = product.name.trim().toLowerCase();
                            setVoiceProductImages((currentImages) => ({
                              ...currentImages,
                              [imageKey]: imageFile,
                            }));
                            setChangeMessage("");
                          }}
                          className="mt-1 block"
                        />
                        <p className="text-sm text-gray-600">
                          {voiceProductImages[
                            product.name.trim().toLowerCase()
                          ] ? (
                            <>
                              Image selected:{" "}
                              {
                                voiceProductImages[
                                  product.name.trim().toLowerCase()
                                ].name
                              }{" "}
                              ✓
                            </>
                          ) : (
                            "No image selected"
                          )}
                        </p>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {hasComparedVoice && (
              <>
                <h3 className="font-semibold mt-4">Review Changes</h3>
                {hasMissingVoiceImages && (
                  <p className="mt-2 text-yellow-800">
                    Please upload images for all new products before confirming.
                    Image required for:{" "}
                    {missingVoiceImageProducts
                      .map((product) => product.name)
                      .join(", ")}.
                  </p>
                )}
                <div className="flex gap-2 mt-3">
                  <button
                    onClick={applyVoiceChanges}
                    disabled={isApplyingChanges || hasMissingVoiceImages}
                    className="bg-green-600 px-4 py-2 rounded disabled:opacity-50"
                  >
                    {isApplyingChanges ? "Applying Changes..." : "Confirm Changes"}
                  </button>
                  <button
                    onClick={cancelVoiceChanges}
                    disabled={isApplyingChanges}
                    className="bg-gray-500 px-4 py-2 rounded disabled:opacity-50"
                  >
                    Cancel
                  </button>
                </div>
              </>
            )}
          </div>
        )}
        {changeMessage && (
          <p className="mt-3" role="status">
            {changeMessage}
          </p>
        )}
      </div>

      {/* ADD PRODUCT */}
      <div className="bg-white border border-[#E5E7EB] p-4 rounded mb-6 shadow-sm">

        <h2>Add Product</h2>

        <input
          placeholder="Name"
          className="w-full p-2 mb-2 bg-white text-[#1F2937] border border-[#E5E7EB]"
          onChange={(e) =>
            setNewProduct({
              ...newProduct,
              name: e.target.value,
            })
          }
        />

        <input
          placeholder="Price"
          className="w-full p-2 mb-2 bg-white text-[#1F2937] border border-[#E5E7EB]"
          onChange={(e) =>
            setNewProduct({
              ...newProduct,
              pricePerKg:
                e.target.value,
            })
          }
        />

        <input
          type="number"
          min="0"
          placeholder="Stock Quantity"
          className="w-full p-2 mb-2 bg-white text-[#1F2937] border border-[#E5E7EB]"
          value={newProduct.stock}
          onChange={(e) =>
            setNewProduct({
              ...newProduct,
              stock: e.target.value,
            })
          }
        />

        <input
          type="file"
          onChange={(e) =>
            setSelectedFile(
              e.target.files[0]
            )
          }
        />

        <button
          onClick={addProduct}
          className="bg-green-600 px-4 py-2 mt-2 rounded"
        >
          Add Product
        </button>

      </div>

      {/* ORDERS */}
      <div className="flex justify-between items-center mb-4">

        <h2>
          Orders (Last 30 Minutes)
        </h2>

        <button
          onClick={handleRefresh}
          className="bg-yellow-500 px-4 py-2 rounded"
        >
          Refresh Orders
        </button>


      </div>

      {/* ORDERS GRID */}
      <div className="grid md:grid-cols-3 gap-4">

        {orders.map((o) => (

          <div
            key={o._id}
            className="bg-white border border-[#E5E7EB] p-4 rounded shadow-sm"
          >

            <p>{o.userEmail}</p>

            <p>{o.status}</p>

            <p className="text-green-700">
              Payment :
              {" "}
              {o.paymentStatus}
            </p>

            {/* PDF BUTTON */}
            <button
              onClick={() =>
                downloadInvoice(o)
              }
              className="bg-purple-500 w-full mt-2 py-2 rounded"
            >
              Download Invoice PDF 📄
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                openCustomerLocation(o.customerLocation);
              }}
              className="bg-purple-500 w-full mt-2 py-2 rounded"
            >
              📍 Customer Location
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                shareCustomerLocation(o.customerLocation);
              }}
              className="bg-blue-600 w-full mt-2 py-2 rounded"
            >
              📤 Share Customer Location
            </button>

            <select
              className="w-full mt-2 p-2 bg-white text-[#1F2937] border border-[#E5E7EB]"
              onChange={(e) =>
                setSelectedPartners({
                  ...selectedPartners,
                  [o._id]:
                    e.target.value,
                })
              }
            >

              <option value="">
                Select Delivery Boy
              </option>

              {partners.map((p) => (

                <option
                  key={p._id}
                  value={p._id}
                >
                  {p.email}
                </option>

              ))}

            </select>

            <button
              onClick={() =>
                assignPartner(o._id)
              }
              className="bg-blue-600 w-full mt-2 py-1 rounded"
            >
              Assign Delivery 🚚
            </button>
            {o.deliveryPartnerId && (
              <button
                onClick={(e) => {
                  e.stopPropagation();

                  const partner = partners.find(
                    (p) =>
                      String(p._id) ===
                      String(o.deliveryPartnerId)
                  );

                  openDeliveryLocation(partner);
                }}
                className="bg-green-600 w-full mt-2 py-2 rounded"
              >
                📍 Track Delivery Partner
              </button>
            )}

          </div>

        ))}

      </div>

      {/* PRODUCTS */}
      <h2 className="text-xl mt-6 mb-4">
        Products
      </h2>

      <div className="grid md:grid-cols-3 gap-4">

        {products.map((p) => (

          <Motion.div
            key={p._id}
            className="bg-white border border-[#E5E7EB] p-4 rounded shadow-sm"
          >

            {editingId === p._id ? (

              <>

                <input
                  value={editData.name}
                  onChange={(e) =>
                    setEditData({
                      ...editData,
                      name:
                        e.target.value,
                    })
                  }
                  className="w-full mb-2 p-2 bg-white text-[#1F2937] border border-[#E5E7EB]"
                />

                <input
                  value={
                    editData.pricePerKg
                  }
                  onChange={(e) =>
                    setEditData({
                      ...editData,
                      pricePerKg:
                        e.target.value,
                    })
                  }
                  className="w-full mb-2 p-2 bg-white text-[#1F2937] border border-[#E5E7EB]"
                />

                <input
                  type="number"
                  min="0"
                  value={editData.stock ?? 0}
                  onChange={(e) =>
                    setEditData({
                      ...editData,
                      stock: e.target.value,
                    })
                  }
                  className="w-full mb-2 p-2 bg-white text-[#1F2937] border border-[#E5E7EB]"
                  placeholder="Stock Quantity"
                />

                <button
                  onClick={() =>
                    saveEdit(p._id)
                  }
                  className="bg-green-600 w-full mt-2 py-1 rounded"
                >
                  Save
                </button>

              </>

            ) : (

              <>

                <img
                  src={p.image}
                  className="h-28 w-full object-cover"
                />

                <p>{p.name}</p>

                <p>
                  ₹{p.pricePerKg}
                </p>

                <p>
                  Stock: {p.stock ?? 0}
                </p>

                <button
                  onClick={() =>
                    startEdit(p)
                  }
                  className="bg-yellow-500 w-full mt-2 py-1 rounded"
                >
                  Edit
                </button>

              </>

            )}

            <button
              onClick={() =>
                deleteProduct(p._id)
              }
              className="bg-red-500 w-full mt-2 py-1 rounded"
            >
              Delete
            </button>

          </Motion.div>

        ))}

      </div>

      {/* LOGOUT */}
      <button
        onClick={() => {

          localStorage.clear();

          navigate("/login");

        }}
        className="bg-red-600 w-full mt-6 py-2 rounded"
      >
        Logout
      </button>

    </div>
  );
};

export default AdminDashboard;