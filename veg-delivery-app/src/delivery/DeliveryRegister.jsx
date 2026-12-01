import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { apiUrl } from "../config/api";
import { useNotification } from "../context/useNotification";

const DeliveryRegister = () => {
  const navigate = useNavigate();
  const { notify } = useNotification();

  const [form, setForm] = useState({
    email: "",
    mobile: "",
    password: "",
    confirmPassword: "",
  });

  const handleRegister = async () => {
    try {
      // 🔐 Validation
      if (
        !form.email ||
        !form.mobile ||
        !form.password ||
        !form.confirmPassword
      ) {
        notify("All fields are required.", "warning");
        return;
      }

      if (form.password !== form.confirmPassword) {
        notify("Passwords do not match.", "warning");
        return;
      }

      const res = await fetch(apiUrl("/auth/register"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: form.email,
          mobile: form.mobile,
          password: form.password,
          role: "delivery",
        }),
      });

      const data = await res.json();

      console.log("Register response:", data);

      if (!res.ok) {
        notify(data.message || "Registration failed.", "error");
        return;
      }

      notify("Delivery partner registered successfully.", "success");

      navigate("/delivery-login");

    } catch (err) {
      console.error(err);
      notify("Server error.", "error");
    }
  };

  return (
    <div className="vm-auth-page flex justify-center items-center min-h-screen bg-[#F7F8F5]">
      <div className="bg-white border border-[#E5E7EB] p-6 rounded-2xl shadow-lg w-80">
        <h2 className="text-xl font-bold text-center mb-4">
          🚚 Delivery Register
        </h2>

        {/* Email */}
        <input
          type="email"
          placeholder="Email"
          className="border p-2 w-full mb-3 rounded"
          onChange={(e) =>
            setForm({ ...form, email: e.target.value })
          }
        />
        <input
          type="tel"
          placeholder="Mobile Number"
          className="border p-2 w-full mb-3 rounded"
          value={form.mobile}
          onChange={(e) =>
            setForm({
              ...form,
              mobile: e.target.value,
            })
          }
        />

        {/* Password */}
        <input
          type="password"
          placeholder="Password"
          className="border p-2 w-full mb-3 rounded"
          onChange={(e) =>
            setForm({ ...form, password: e.target.value })
          }
        />

        {/* Confirm Password */}
        <input
          type="password"
          placeholder="Confirm Password"
          className="border p-2 w-full mb-3 rounded"
          onChange={(e) =>
            setForm({ ...form, confirmPassword: e.target.value })
          }
        />

        {/* Register Button */}
        <button
          onClick={handleRegister}
          className="bg-blue-600 text-white w-full py-2 rounded-xl hover:bg-blue-700 transition"
        >
          Register
        </button>

        {/* Login Link */}
        <p className="text-center text-sm mt-3">
          Already registered?{" "}
          <Link to="/delivery-login" className="text-blue-600 font-semibold">
            Login
          </Link>
        </p>
      </div>
    </div>
  );
};

export default DeliveryRegister;