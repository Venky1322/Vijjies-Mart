import { motion as Motion } from "framer-motion";
import { useNavigate } from "react-router-dom";

const SelectLogin = () => {
  const navigate = useNavigate();

  return (
    <div className="vm-auth-page min-h-screen flex justify-center items-center
    bg-[#F7F8F5] text-[#1F2937]">

      <Motion.div
        initial={{ scale: 0.8, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        className="bg-white border border-[#E5E7EB] p-10 rounded-2xl shadow-lg w-[320px] text-center"
      >
        <h2 className="text-2xl font-bold mb-6">
          🔐 Choose Login Type
        </h2>

        {/* CUSTOMER */}
        <button
          onClick={() => navigate("/login")}
          className="w-full bg-green-500 hover:bg-green-600 py-3 rounded-lg mb-4 font-semibold transition"
        >
          👤 Customer Login
        </button>

      </Motion.div>
    </div>
  );
};

export default SelectLogin;