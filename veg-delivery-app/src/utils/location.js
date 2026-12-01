const LOCATION_OPTIONS = {
  enableHighAccuracy: true,
  timeout: 12000,
  maximumAge: 0,
};

export const getCurrentDeviceCoordinates = () =>
  new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("Your browser does not support device location."));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const latitude = Number(coords.latitude);
        const longitude = Number(coords.longitude);
        if (
          !Number.isFinite(latitude) ||
          !Number.isFinite(longitude) ||
          latitude < -90 ||
          latitude > 90 ||
          longitude < -180 ||
          longitude > 180 ||
          (latitude === 0 && longitude === 0)
        ) {
          reject(new Error("Your device returned invalid location coordinates."));
          return;
        }

        resolve({ lat: latitude, lng: longitude });
      },
      (error) => {
        if (error.code === 1) {
          reject(new Error("Location permission was denied. Allow location access or enter your address manually."));
        } else if (error.code === 2) {
          reject(new Error("Your location is unavailable. Try again or enter your address manually."));
        } else if (error.code === 3) {
          reject(new Error("The location request timed out. Try again or enter your address manually."));
        } else {
          reject(new Error("We couldn't retrieve your location. Try again or enter your address manually."));
        }
      },
      LOCATION_OPTIONS
    );
  });

export const reverseGeocodeCoordinates = ({ lat, lng }) =>
  new Promise((resolve, reject) => {
    const Geocoder = window.google?.maps?.Geocoder;
    if (!Geocoder) {
      reject(new Error("Address lookup is unavailable. Enter your address manually."));
      return;
    }

    new Geocoder().geocode({ location: { lat, lng } }, (results, status) => {
      if (status === "OK" && results?.[0]?.formatted_address) {
        resolve(results[0].formatted_address);
      } else {
        reject(new Error("We couldn't find a readable address for your location. Enter it manually."));
      }
    });
  });

export const fetchAddressSuggestions = async ({
  input,
  origin,
  sessionToken,
}) => {
  const places = window.google?.maps?.places;
  if (!places?.AutocompleteSuggestion) {
    throw new Error("Address suggestions are unavailable. Enter the address manually.");
  }

  const activeSessionToken =
    sessionToken ||
    (places.AutocompleteSessionToken
      ? new places.AutocompleteSessionToken()
      : undefined);
  const response =
    await places.AutocompleteSuggestion.fetchAutocompleteSuggestions({
      input,
      ...(origin ? { origin } : {}),
      region: "in",
      ...(activeSessionToken ? { sessionToken: activeSessionToken } : {}),
    });

  return {
    suggestions: Array.isArray(response.suggestions) ? response.suggestions : [],
    sessionToken: activeSessionToken,
  };
};

export const resolveAddressPrediction = async (prediction) => {
  const place = prediction.toPlace();
  await place.fetchFields({
    fields: ["location", "formattedAddress", "displayName"],
  });
  if (!place.location) {
    throw new Error("The selected address did not include map coordinates.");
  }

  const lat = Number(place.location.lat());
  const lng = Number(place.location.lng());
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    (lat === 0 && lng === 0)
  ) {
    throw new Error("The selected address did not include valid coordinates.");
  }

  return {
    lat,
    lng,
    address:
      place.formattedAddress ||
      place.displayName ||
      prediction.text?.toString() ||
      "",
  };
};
