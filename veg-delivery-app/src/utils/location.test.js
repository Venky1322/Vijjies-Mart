import test from "node:test";
import assert from "node:assert/strict";

import {
  fetchAddressSuggestions,
  getCurrentDeviceCoordinates,
  resolveAddressPrediction,
  reverseGeocodeCoordinates,
} from "./location.js";

const replaceGlobal = (name, value, testContext) => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, {
    configurable: true,
    value,
  });
  testContext.after(() => {
    if (descriptor) {
      Object.defineProperty(globalThis, name, descriptor);
    } else {
      delete globalThis[name];
    }
  });
};

test("retrieves and validates device coordinates", async (context) => {
  replaceGlobal(
    "navigator",
    {
      geolocation: {
        getCurrentPosition(success) {
          success({ coords: { latitude: 17.4, longitude: 78.5 } });
        },
      },
    },
    context
  );

  assert.deepEqual(await getCurrentDeviceCoordinates(), {
    lat: 17.4,
    lng: 78.5,
  });
});

test("reports unsupported browsers", async (context) => {
  replaceGlobal("navigator", {}, context);
  await assert.rejects(
    getCurrentDeviceCoordinates(),
    /does not support device location/
  );
});

test("reports distinct geolocation failures", async (context) => {
  let failureCode;
  replaceGlobal(
    "navigator",
    {
      geolocation: {
        getCurrentPosition(_success, failure) {
          failure({ code: failureCode });
        },
      },
    },
    context
  );
  for (const [code, message] of [
    [1, /permission was denied/],
    [2, /location is unavailable/],
    [3, /request timed out/],
  ]) {
    failureCode = code;
    await assert.rejects(getCurrentDeviceCoordinates(), message);
  }
});

test("reverse geocodes coordinates through the configured Maps service", async (context) => {
  let receivedCoordinates;
  replaceGlobal(
    "window",
    {
      google: {
        maps: {
          Geocoder: class {
            geocode(request, callback) {
              receivedCoordinates = request.location;
              callback([{ formatted_address: "Market Street" }], "OK");
            }
          },
        },
      },
    },
    context
  );

  assert.equal(
    await reverseGeocodeCoordinates({ lat: 17.4, lng: 78.5 }),
    "Market Street"
  );
  assert.deepEqual(receivedCoordinates, { lat: 17.4, lng: 78.5 });
});

test("fetches Places suggestions with a reusable session token", async (context) => {
  let request;
  const suggestions = [{ placePrediction: { placeId: "place-1" } }];
  replaceGlobal(
    "window",
    {
      google: {
        maps: {
          places: {
            AutocompleteSessionToken: class {},
            AutocompleteSuggestion: {
              async fetchAutocompleteSuggestions(value) {
                request = value;
                return { suggestions };
              },
            },
          },
        },
      },
    },
    context
  );

  const first = await fetchAddressSuggestions({ input: "Market" });
  const second = await fetchAddressSuggestions({
    input: "Market Street",
    sessionToken: first.sessionToken,
  });

  assert.deepEqual(first.suggestions, suggestions);
  assert.equal(second.sessionToken, first.sessionToken);
  assert.equal(request.sessionToken, first.sessionToken);
  assert.equal(request.input, "Market Street");
});

test("resolves a Places prediction into an address and GPS coordinates", async (context) => {
  let requestedFields;
  replaceGlobal(
    "window",
    {
      google: {
        maps: {
          places: {},
        },
      },
    },
    context
  );
  const prediction = {
    text: { toString: () => "Market Street" },
    toPlace() {
      return {
        location: {
          lat: () => 17.4,
          lng: () => 78.5,
        },
        formattedAddress: "Market Street, City",
        async fetchFields({ fields }) {
          requestedFields = fields;
        },
      };
    },
  };

  assert.deepEqual(await resolveAddressPrediction(prediction), {
    lat: 17.4,
    lng: 78.5,
    address: "Market Street, City",
  });
  assert.deepEqual(requestedFields, [
    "location",
    "formattedAddress",
    "displayName",
  ]);
});
