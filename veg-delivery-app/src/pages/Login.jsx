import { useState } from "react";
import {
  useNavigate,
  Link,
} from "react-router-dom";
import { apiUrl } from "../config/api";
import { useNotification } from "../context/useNotification";

const Login = () => {
  const navigate = useNavigate();
  const { notify } = useNotification();

  const [form, setForm] = useState({
    login: "",
    password: "",
  });

  const [loading, setLoading] =
    useState(false);

  // ✅ EMAIL / MOBILE LOGIN
  const handleLogin = async () => {
    try {
      setLoading(true);

      const res = await fetch(
        apiUrl("/auth/login"),
        {
          method: "POST",
          headers: {
            "Content-Type":
              "application/json",
          },
          body: JSON.stringify({
            login: form.login,
            password: form.password,
          }),
        }
      );

      const data = await res.json();

      if (!res.ok) {
        notify(
          data.message ||
            "Login failed.",
          "error"
        );

        setLoading(false);
        return;
      }

      localStorage.setItem(
        "token",
        data.token
      );

      localStorage.setItem(
        "user",
        JSON.stringify(data.user)
      );

      if (data.user.role === "admin") {
        localStorage.setItem("admin", "true");
      } else {
        localStorage.removeItem("admin");
      }

      notify("Login successful.", "success");

      if (
        data.user.role === "admin"
      ) {
        navigate("/admin");
      } else {
        navigate("/");
      }

    } catch (err) {
      console.error(
        "❌ Login error:",
        err
      );

      notify("Server error - check backend.", "error");
    }

    setLoading(false);
  };

  return (
    <div
      className="
      vm-auth-page
      flex
      justify-center
      items-center
      min-h-screen
      bg-[#F7F8F5]
      text-[#1F2937]
    "
    >
      <div
        className="
        bg-white
        p-8
        rounded-3xl
        shadow-2xl
        w-[calc(100%-2rem)]
        max-w-sm
        border
        border-[#E5E7EB]
      "
      >
        <h2
          className="
          text-2xl
          font-bold
          mb-6
          text-center
          text-[#1F2937]
        "
        >
          🔐 Login
        </h2>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            void handleLogin();
          }}
        >
          <label htmlFor="login-identifier" className="sr-only">
            Email or mobile number
          </label>
          <input
            id="login-identifier"
            autoComplete="username"
            required
            placeholder="Email or Mobile Number"
            value={form.login}
            className="
          bg-white
          text-[#1F2937]
          placeholder-gray-500
          border
          border-[#E5E7EB]
          p-3
          w-full
          mb-4
          rounded-xl
          focus:outline-none
          focus:ring-2
          focus:ring-green-400
        "
            onChange={(e) =>
              setForm({
                ...form,
                login: e.target.value,
              })
            }
          />

          <label htmlFor="login-password" className="sr-only">
            Password
          </label>
          <input
            id="login-password"
            autoComplete="current-password"
            required
            placeholder="Password"
            type="password"
            value={form.password}
            className="
          bg-white
          text-[#1F2937]
          placeholder-gray-500
          border
          border-[#E5E7EB]
          p-3
          w-full
          mb-4
          rounded-xl
          focus:outline-none
          focus:ring-2
          focus:ring-green-400
        "
            onChange={(e) =>
              setForm({
                ...form,
                password:
                  e.target.value,
              })
            }
          />

          <button
            type="submit"
            disabled={loading}
            className="
          w-full
          py-3
          rounded-xl
          font-semibold
          bg-gradient-to-r
          from-green-400
          to-emerald-600
          hover:scale-105
          transition
          duration-300
          shadow-lg
        "
          >
            {loading
              ? "Processing..."
              : "Login"}
          </button>
        </form>

        {/* ✅ REGISTER */}
        <p
          className="
          text-sm
          mt-5
          text-center
          text-gray-600
        "
        >
          Don't have an account?{" "}
          <Link
            to="/register"
            className="
            text-green-700
            font-semibold
            hover:underline
          "
          >
            Register
          </Link>
        </p>
      </div>
    </div>
  );
};

export default Login;