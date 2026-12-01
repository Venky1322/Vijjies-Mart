import {
  useEffect,
  useRef,
  useState,
} from "react";

import {
  useNavigate,
  Link,
} from "react-router-dom";

import {
  Mail,
  Lock,
  Phone,
  MapPin,
  UserPlus,
  AtSign,
} from "lucide-react";
import { apiUrl } from "../config/api";
import {
  fetchAddressSuggestions,
  getCurrentDeviceCoordinates,
  resolveAddressPrediction,
  reverseGeocodeCoordinates,
} from "../utils/location";
import { LoadScript } from "@react-google-maps/api";
import { useNotification } from "../context/useNotification";

const libraries = ["places"];

const Register = () => {

  const navigate =
    useNavigate();
  const { notify } = useNotification();
  const addressSessionTokenRef = useRef(null);
  const [locationError, setLocationError] = useState("");
  const [locationLoading, setLocationLoading] = useState(false);
  const [formError, setFormError] = useState("");
  const [mapsReady, setMapsReady] = useState(false);
  const [addressSearchQuery, setAddressSearchQuery] = useState("");
  const [addressSuggestions, setAddressSuggestions] = useState([]);
  const [isSearchingAddress, setIsSearchingAddress] = useState(false);

  const [form, setForm] =
    useState({

      username: "",

      email: "",

      password: "",

      mobile: "",

      address: "",
    });


  // =====================================
  // 📝 REGISTER FUNCTION
  // =====================================

  const handleRegister =
    async () => {

      const username = form.username.trim();
      if (!/^[a-zA-Z0-9._-]{3,30}$/.test(username)) {
        setFormError("Username must be 3–30 characters and use only letters, numbers, dots, underscores, or hyphens.");
        return;
      }

      setFormError("");
      try {

        const res =
          await fetch(
            apiUrl("/auth/register"),
            {
              method: "POST",

              headers: {
                "Content-Type":
                  "application/json",
              },

              body: JSON.stringify(
                {
                  ...form,
                  username,
                }
              ),
            }
          );

        const data =
          await res.json();

        if (!res.ok) {

          notify(data.message || "Registration failed.", "error");

          return;
        }

        notify("Registered successfully.", "success");


        // ✅ REDIRECT TO LOGIN

        navigate("/login");

      } catch (err) {

        console.log(err);

        notify("Server error.", "error");
      }
    };

  useEffect(() => {
    if (!mapsReady || addressSearchQuery.trim().length < 3) {
      setAddressSuggestions([]);
      setIsSearchingAddress(false);
      return undefined;
    }

    let active = true;
    const timer = setTimeout(async () => {
      setIsSearchingAddress(true);
      try {
        const result = await fetchAddressSuggestions({
          input: addressSearchQuery.trim(),
          sessionToken: addressSessionTokenRef.current,
        });
        if (active) {
          addressSessionTokenRef.current = result.sessionToken;
          setAddressSuggestions(result.suggestions);
          setLocationError("");
        }
      } catch (error) {
        console.error("Registration address suggestions failed:", error);
        if (active) {
          setAddressSuggestions([]);
          setLocationError(error.message);
        }
      } finally {
        if (active) setIsSearchingAddress(false);
      }
    }, 350);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [addressSearchQuery, mapsReady]);

  const selectSuggestedAddress = async (prediction) => {
    try {
      const location = await resolveAddressPrediction(prediction);
      setForm((current) => ({
        ...current,
        address: location.address,
        latitude: location.lat,
        longitude: location.lng,
      }));
      setAddressSearchQuery("");
      setAddressSuggestions([]);
      addressSessionTokenRef.current = null;
      setLocationError("");
    } catch (error) {
      console.error("Unable to select registration address:", error);
      setLocationError("We couldn't verify that address. Choose another suggestion or enter it manually.");
    }
  };

  const addressInput = (
    <div>
      <label htmlFor="register-address" className="sr-only">Delivery address</label>
      <input
        id="register-address"
        type="text"
        placeholder="Search your Address"
        value={form.address}
        autoComplete="street-address"
        className="w-full bg-white border border-[#E5E7EB] text-[#1F2937] pl-12 pr-4 py-4 rounded-2xl outline-none focus:border-emerald-600 focus:shadow-[0_0_0_3px_rgba(34,136,56,0.14)] transition-all"
        onChange={(event) =>
          {
            const value = event.target.value;
            setForm((current) => ({
              ...current,
              address: value,
              latitude: undefined,
              longitude: undefined,
            }));
            setAddressSearchQuery(value);
            setAddressSuggestions([]);
            setLocationError("");
          }
        }
      />
    </div>
  );

  return (
    <>
    <LoadScript
      googleMapsApiKey={import.meta.env.VITE_GOOGLE_MAPS_API_KEY}
      libraries={libraries}
      onLoad={() => setMapsReady(true)}
      onError={() => {
        setMapsReady(false);
        setLocationError("Address search couldn't be loaded. You can enter an address manually.");
      }}
    />
      <div className="
      vm-auth-page
      min-h-screen
      flex
      justify-center
      items-center
      bg-[#F7F8F5]
      text-[#1F2937]
      px-4
      py-10
    ">


      {/* ===================================== */}
      {/* MAIN CARD */}
      {/* ===================================== */}

      <div className="
        w-full
        max-w-md
        bg-white
        border
        border-[#E5E7EB]
        rounded-[35px]
        shadow-[0_0_40px_rgba(255,255,255,0.08)]
        overflow-hidden
      ">


        {/* ===================================== */}
        {/* HEADER */}
        {/* ===================================== */}

        <div className="
          bg-[#F1F8F3]
          border-b border-[#E5E7EB]
          p-8
          text-center
        ">

          <div className="
            flex
            justify-center
            mb-4
          ">

            <div className="
              bg-white
              p-4
              rounded-full
              shadow-lg
            ">

              <UserPlus
                size={40}
                className="text-green-700"
              />

            </div>

          </div>

          <h2 className="
            text-4xl
            font-black
            text-[#1F2937]
            tracking-wide
          ">

            Register

          </h2>

          <p className="
            text-gray-600
            mt-3
          ">

            Create your fresh account 🍅

          </p>

        </div>


        {/* ===================================== */}
        {/* FORM */}
        {/* ===================================== */}

        <form
          className="p-8 space-y-5"
          onSubmit={(event) => {
            event.preventDefault();
            void handleRegister();
          }}
        >

          {/* USERNAME */}
          <div className="relative">
            <AtSign
              className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400"
              size={20}
              aria-hidden="true"
            />
            <label htmlFor="register-username" className="sr-only">Username</label>
            <input
              id="register-username"
              name="username"
              placeholder="Username"
              type="text"
              autoComplete="username"
              required
              minLength={3}
              maxLength={30}
              pattern="[A-Za-z0-9._\x2d]{3,30}"
              title="Use 3–30 letters, numbers, dots, underscores, or hyphens."
              value={form.username}
              className="w-full bg-white border border-[#E5E7EB] text-[#1F2937] pl-12 pr-4 py-4 rounded-2xl outline-none focus:border-emerald-600 focus:shadow-[0_0_0_3px_rgba(34,136,56,0.14)] transition-all"
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  username: event.target.value,
                }))
              }
            />
          </div>

          {/* EMAIL */}

          <div className="relative">

            <Mail
              className="
                absolute
                left-4
                top-1/2
                -translate-y-1/2
                text-gray-400
              "
              size={20}
            />

            <label htmlFor="register-email" className="sr-only">Email address</label>
            <input
              id="register-email"
              placeholder="Email Address"
              type="email"
              autoComplete="email"
              required
              className="
                w-full
                bg-white
                border
                border-[#E5E7EB]
                text-[#1F2937]
                pl-12
                pr-4
                py-4
                rounded-2xl
                outline-none
                focus:border-emerald-600
                focus:shadow-[0_0_0_3px_rgba(34,136,56,0.14)]
                transition-all
              "
              onChange={(e) =>
                setForm({
                  ...form,
                  email:
                    e.target.value,
                })
              }
            />

          </div>


          {/* PASSWORD */}

          <div className="relative">

            <Lock
              className="
                absolute
                left-4
                top-1/2
                -translate-y-1/2
                text-gray-400
              "
              size={20}
            />

            <label htmlFor="register-password" className="sr-only">Password</label>
            <input
              id="register-password"
              placeholder="Password"
              type="password"
              autoComplete="new-password"
              required
              className="
                w-full
                bg-white
                border
                border-[#E5E7EB]
                text-[#1F2937]
                pl-12
                pr-4
                py-4
                rounded-2xl
                outline-none
                focus:border-emerald-600
                focus:shadow-[0_0_0_3px_rgba(34,136,56,0.14)]
                transition-all
              "
              onChange={(e) =>
                setForm({
                  ...form,
                  password:
                    e.target.value,
                })
              }
            />

          </div>


          {/* MOBILE NUMBER */}

          <div className="relative">

            <Phone
              className="
                absolute
                left-4
                top-1/2
                -translate-y-1/2
                text-gray-400
              "
              size={20}
            />

            <label htmlFor="register-mobile" className="sr-only">Mobile number</label>
            <input
              id="register-mobile"
              placeholder="Mobile Number"
              type="tel"
              autoComplete="tel"
              required
              className="
                w-full
                bg-white
                border
                border-[#E5E7EB]
                text-[#1F2937]
                pl-12
                pr-4
                py-4
                rounded-2xl
                outline-none
                focus:border-emerald-600
                focus:shadow-[0_0_0_3px_rgba(34,136,56,0.14)]
                transition-all
              "
              onChange={(e) =>
                setForm({
                  ...form,
                  mobile:
                    e.target.value,
                })
              }
            />

          </div>


          {/* ADDRESS */}

          <div className="relative">

            <MapPin
              className="
      absolute
      left-4
      top-5
      text-gray-400
      z-10
    "
              size={20}
            />

            {addressInput}
            {mapsReady && (addressSuggestions.length > 0 || isSearchingAddress) && (
                <div
                  role="listbox"
                  aria-label="Address suggestions"
                  className="mt-2 max-h-48 overflow-y-auto rounded-xl border border-gray-200 bg-white shadow-sm"
                >
                  {isSearchingAddress && (
                    <p className="px-3 py-2 text-sm text-gray-600">Searching addresses...</p>
                  )}
                  {addressSuggestions.map((suggestion, index) => {
                    const prediction = suggestion.placePrediction;
                    if (!prediction) return null;
                    return (
                      <button
                        key={prediction.placeId || index}
                        type="button"
                        role="option"
                        onClick={() => selectSuggestedAddress(prediction)}
                        className="block w-full border-b border-gray-100 px-3 py-2 text-left text-sm text-gray-800 last:border-0 hover:bg-emerald-50"
                      >
                        {prediction.text?.toString() || "Select this address"}
                      </button>
                    );
                  })}
                </div>
              )}

            <button
              type="button"
              disabled={locationLoading}
              onClick={async () => {
                setLocationLoading(true);
                setLocationError("");
                try {
                  const coordinates = await getCurrentDeviceCoordinates();
                  setForm((current) => ({
                    ...current,
                    ...coordinates,
                    address: "",
                  }));
                  setAddressSearchQuery("");
                  setAddressSuggestions([]);
                  addressSessionTokenRef.current = null;
                  try {
                    const address = await reverseGeocodeCoordinates(coordinates);
                    setForm((current) => ({ ...current, address }));
                  } catch (error) {
                    setLocationError(`${error.message} Your GPS coordinates were saved.`);
                  }
                } catch (error) {
                  setLocationError(error.message);
                } finally {
                  setLocationLoading(false);
                }
              }}
              className="
      mt-3
      w-full
      bg-green-600
      hover:bg-green-700
      text-white
      py-3
      rounded-xl
      font-bold
      transition
    "
            >
              {locationLoading ? "Getting current location..." : "📍 Use Current Location"}
            </button>
            {locationError && (
              <p role="alert" className="mt-2 text-sm text-red-700">
                {locationError}
              </p>
            )}

          </div>

          {formError && (
            <p role="alert" className="text-sm text-red-700">
              {formError}
            </p>
          )}

          {/* REGISTER BUTTON */}

          <button
            type="submit"
            className="
              w-full
              bg-gradient-to-r
              from-emerald-600
              to-green-700
              hover:from-emerald-700
              hover:to-green-800
              text-white
              py-4
              rounded-2xl
              font-black
              text-lg
              shadow-[0_0_25px_rgba(34,120,67,0.2)]
              hover:shadow-[0_0_40px_rgba(34,120,67,0.3)]
              transition-all
              duration-300
              hover:scale-[1.02]
            "
          >

            Register Now 🚀

          </button>


          {/* LOGIN LINK */}

          <p className="
            text-center
            text-gray-300
            mt-6
          ">

            Already have an account?{" "}

            <Link
              to="/login"
              className="
                text-green-700
                hover:text-green-800
                font-bold
                transition-all
              "
            >

              Login

            </Link>

          </p>

        </form>

      </div>

      </div>
    </>
  );
};

export default Register;