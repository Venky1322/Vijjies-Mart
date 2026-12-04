import { useEffect, useState } from "react";
import { apiUrl } from "../config/api";
import { Tag, X } from "lucide-react";

export default function CouponSection({ subtotal, onPricingChange }) {
  const [coupons, setCoupons] = useState([]);
  const [code, setCode] = useState(sessionStorage.getItem("applied-coupon") || "");
  const [message, setMessage] = useState("");

  const calculate = async (nextCode = "") => {
    try {
      const response = await fetch(apiUrl("/coupons/calculate"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${localStorage.getItem("token") || ""}`,
        },
        body: JSON.stringify({ subtotal, couponCode: nextCode }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Coupon is not applicable");
      setCode(result.couponCode || "");
      if (result.couponCode) sessionStorage.setItem("applied-coupon", result.couponCode);
      else sessionStorage.removeItem("applied-coupon");
      if (result.couponCode) setMessage("Coupon applied successfully");
      else if (result.firstOrderFreeDelivery) setMessage("You are eligible for free delivery on your first order");
      else setMessage("");
      onPricingChange?.(result);
    } catch (error) {
      setMessage(error.message);
      onPricingChange?.({ discount: 0, deliveryFee: 0, total: subtotal, couponCode: "", firstOrderFreeDelivery: false });
    }
  };

  useEffect(() => {
    let active = true;
    fetch(apiUrl(`/coupons/available?subtotal=${encodeURIComponent(subtotal)}`), {
      headers: { Authorization: `Bearer ${localStorage.getItem("token") || ""}` },
    })
      .then((response) => response.json())
      .then((result) => {
        if (active) setCoupons(result.coupons || []);
      })
      .catch(() => {
        if (active) setCoupons([]);
      });
    // Recalculate after subtotal or stored coupon changes.
    calculate(code);
    return () => { active = false; };
  }, [subtotal]);

  return (
    <div className="mt-5 rounded-2xl border border-emerald-100 bg-emerald-50/40 p-4">
      <div className="mb-3 flex items-center gap-2 font-bold text-gray-900">
        <Tag size={17} className="text-emerald-700" /> Apply Coupon
      </div>
      {code && (
        <div className="mb-3 flex items-center justify-between rounded-xl bg-emerald-700 px-3 py-2 text-sm font-bold text-white">
          <span>{code} applied</span>
          <button type="button" aria-label="Remove coupon" onClick={() => calculate("")}><X size={16} /></button>
        </div>
      )}
      <div className="space-y-2">
        {coupons.map((coupon) => (
          <div key={coupon.code} className="flex items-center justify-between gap-3 rounded-xl border border-emerald-100 bg-white p-3">
            <div className="min-w-0">
              <p className="font-bold text-emerald-800">{coupon.code}</p>
              <p className="text-xs text-gray-600">{coupon.description || (coupon.discountType === "percentage" ? `${coupon.discountValue}% off` : coupon.freeDelivery ? "Free delivery" : `₹${coupon.discountValue} off`)}</p>
              {coupon.minimumOrderAmount > 0 && <p className="text-xs text-gray-500">Minimum order ₹{coupon.minimumOrderAmount}</p>}
            </div>
            <button type="button" onClick={() => calculate(coupon.code)} className="rounded-lg border border-emerald-700 px-3 py-1.5 text-xs font-bold text-emerald-800">
              Apply
            </button>
          </div>
        ))}
        {!coupons.length && <p className="text-xs text-gray-500">No eligible coupons are available.</p>}
      </div>
      {message && <p className="mt-2 text-xs font-semibold text-gray-700">{message}</p>}
    </div>
  );
}
