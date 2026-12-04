export const toPaise = (amount) =>
  Math.round((Number(amount) || 0) * 100);

export const fromPaise = (amount) => amount / 100;

export const roundMoney = (amount) => fromPaise(toPaise(amount));

export const priceForWeight = (pricePerKg, weight) =>
  roundMoney((Number(pricePerKg) || 0) * (Number(weight) || 0));

export const calculateCartPricing = (subtotal) => {
  const subtotalPaise = Math.max(0, toPaise(subtotal));
  return {
    subtotal: fromPaise(subtotalPaise),
    discount: 0,
    gst: 0,
    total: fromPaise(subtotalPaise),
  };
};
