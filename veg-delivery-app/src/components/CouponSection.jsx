import { useCallback, useEffect, useRef, useState } from "react";
import { apiUrl } from "../config/api";
import { Tag, X } from "lucide-react";

export default function CouponSection({ subtotal, items, onPricingChange }) {
  const [coupons, setCoupons] = useState([]);
  const [couponLoadError, setCouponLoadError] = useState("");
  const [code, setCode] = useState(sessionStorage.getItem("applied-coupon") || "");
  const [message, setMessage] = useState("");
  const appliedCode = useRef(code);
  const calculationRequest = useRef(0);

  const calculate = useCallback(async (nextCode = "") => {
    const requestId = ++calculationRequest.current;
    try {
      const response = await fetch(apiUrl("/coupons/calculate"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${localStorage.getItem("token") || ""}`,
        },
        body: JSON.stringify({ items, couponCode: nextCode }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Coupon is not applicable");
      if (requestId !== calculationRequest.current) return;
      setCode(result.couponCode || "");
      appliedCode.current = result.couponCode || "";
      if (result.couponCode) sessionStorage.setItem("applied-coupon", result.couponCode);
      else sessionStorage.removeItem("applied-coupon");
      if (result.couponCode) setMessage("Coupon applied successfully");
      else if (result.firstOrderFreeDelivery) setMessage("You are eligible for free delivery on your first order");
      else setMessage("");
      onPricingChange?.(result);
    } catch (error) {
      if (requestId !== calculationRequest.current) return;
      setMessage(error.message);
      setCode("");
      appliedCode.current = "";
      sessionStorage.removeItem("applied-coupon");
      onPricingChange?.(null);
    }
  }, [items, onPricingChange]);

  useEffect(() => {
    let active = true;
    setCouponLoadError("");
    fetch(apiUrl(`/coupons/available?subtotal=${encodeURIComponent(subtotal)}`), {
      headers: { Authorization: `Bearer ${localStorage.getItem("token") || ""}` },
    })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok || result.success !== true) {
          throw new Error(result.message || "Unable to load coupons");
        }
        if (active) setCoupons(result.coupons || []);
      })
      .catch((error) => {
        if (active) {
          setCoupons([]);
          setCouponLoadError(error.message);
        }
      });
    return () => { active = false; };
  }, [subtotal]);

  useEffect(() => {
    void calculate(appliedCode.current);
  }, [calculate]);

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
        {!coupons.length && !couponLoadError && <p className="text-xs text-gray-500">No eligible coupons are available.</p>}
      </div>
      {couponLoadError && <p role="alert" className="mt-2 text-xs font-semibold text-red-700">{couponLoadError}</p>}
      {message && <p role="status" aria-live="polite" className="mt-2 text-xs font-semibold text-gray-700">{message}</p>}
    </div>
  );
}
