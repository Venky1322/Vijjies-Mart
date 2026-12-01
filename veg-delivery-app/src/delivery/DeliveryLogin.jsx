import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { apiUrl } from "../config/api";
import { useNotification } from "../context/useNotification";

const DeliveryLogin = () => {
const navigate = useNavigate();
const { notify } = useNotification();

const [form, setForm] = useState({
login: "",
password: "",
});

const handleLogin = async () => {
try {
if (!form.login || !form.password) {
notify("Email/mobile and password are required.", "warning");
return;
}


  const res = await fetch(apiUrl("/auth/login"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      login: form.login,
      password: form.password,
    }),
  });

  const data = await res.json();

  if (!res.ok) {
    notify(data.message || "Login failed.", "error");
    return;
  }

  if (data.user.role !== "delivery") {
    notify("This account is not a delivery partner.", "error");
    return;
  }

  localStorage.setItem("token", data.token);
  localStorage.setItem(
    "user",
    JSON.stringify(data.user)
  );

  notify("Delivery partner login successful.", "success");

  navigate("/delivery-dashboard");

} catch (err) {
  console.error("Login error:", err);
  notify("Server error.", "error");
}


};

return ( <div className="vm-auth-page flex justify-center items-center min-h-screen bg-[#F7F8F5]"> <div className="bg-white border border-[#E5E7EB] p-6 rounded-2xl shadow-lg w-80">


    <h2 className="text-xl font-bold text-center mb-4">
      🚚 Delivery Login
    </h2>

    {/* EMAIL OR MOBILE */}
    <input
      placeholder="Email or Mobile Number"
      className="border p-2 w-full mb-2 rounded"
      value={form.login}
      onChange={(e) =>
        setForm({
          ...form,
          login: e.target.value,
        })
      }
    />

    {/* PASSWORD */}
    <input
      type="password"
      placeholder="Password"
      className="border p-2 w-full mb-3 rounded"
      value={form.password}
      onChange={(e) =>
        setForm({
          ...form,
          password: e.target.value,
        })
      }
    />

    {/* LOGIN */}
    <button
      onClick={handleLogin}
      className="bg-blue-600 text-white w-full py-2 rounded-xl hover:bg-blue-700 transition"
    >
      Login
    </button>

    <p className="text-center text-sm mt-3">
      New?{" "}
      <Link
        to="/delivery-register"
        className="text-blue-600 font-semibold"
      >
        Register
      </Link>
    </p>

  </div>
</div>


);
};

export default DeliveryLogin;
