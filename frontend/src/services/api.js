
import axios from "axios";

const BASE_URL = (
  import.meta.env.VITE_API_URL || "/api"
).replace(/\/$/, "");

const http = axios.create({
  baseURL: BASE_URL,
  withCredentials: true,
  timeout: 25000,
});

http.interceptors.response.use(
  (response) => response,

  (error) => {
    const status = error.response?.status;
    const url = error.config?.url || "";

    if (
      status === 401 &&
      ![
        "/auth/login",
        "/auth/register",
        "/users/me",
      ].includes(url)
    ) {
      window.dispatchEvent(
        new Event("helpers-hub:session-expired")
      );
    }

    const messages = {
      429: "Too many requests. Please wait and try again.",
      503: "Server is busy. Please try again shortly.",
    };

    const converted = new Error(
      error.response?.data?.message ||
      messages[status] ||
      (
        error.code === "ECONNABORTED"
          ? "Request timed out. Refresh before retrying."
          : "Unable to connect to Helpers Hub."
      )
    );

    converted.status = status;

    converted.retryAfter =
      error.response?.headers?.["retry-after"];

    return Promise.reject(converted);
  }
);

// APPLICATION CONSTANTS

export const ROLES = {
  DRIVER: "driver",
  MECHANIC: "mechanic",
  FUEL_OWNER: "fuel_owner",
  ADMIN: "admin",
};

export const ROLE_LABELS = {
  driver: "Driver / Traveller",
  mechanic: "Mechanic",
  fuel_owner: "Fuel Station Owner",
  admin: "Administrator",
};

export const VEHICLES = [
  "Bike",
  "Car",
  "Auto",
  "Truck",
  "Bus",
  "Other",
];

export const FUELS = [
  "Petrol",
  "Diesel",
  "CNG",
  "EV Charging",
];

export const SERVICES = [
  "General Repair",
  "Tyre Puncture",
  "Battery Support",
  "Engine Repair",
  "Towing",
  "Electrical Repair",
];

export const emptyLocation = {
  state: "Tamil Nadu",
  district: "",
  corporation: "",
  municipality: "",
  town: "",
  village: "",
  address: "",
  pincode: "",
  latitude: null,
  longitude: null,
};

// CHECK PROVIDER OPERATING HOURS

export function isOpen(provider) {
  if (!provider.available) return false;

  if (provider.is24Hours) return true;

  const time = new Intl.DateTimeFormat(
    "en-GB",
    {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }
  ).format(new Date());

  const start = provider.openingTime;
  const end = provider.closingTime;

  if (!start || !end || start === end) {
    return false;
  }

  return start < end
    ? time >= start && time < end
    : time >= start || time < end;
}

// GPS LOCATION

export function locate() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      return reject(
        new Error("GPS is unavailable on this device.")
      );
    }

    navigator.geolocation.getCurrentPosition(
      ({ coords }) =>
        resolve({
          latitude: coords.latitude,
          longitude: coords.longitude,
        }),

      () =>
        reject(
          new Error(
            "Unable to access GPS. Check permissions or search manually."
          )
        ),

      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 30000,
      }
    );
  });
}

// CENTRAL HTTP REQUEST FUNCTION

async function request(
  method,
  url,
  data,
  params
) {
  const response = await http.request({
    method,
    url,
    data,
    params,
  });

  return response.data;
}

// API METHODS

export const api = {
  mockMode: false,

  get: (url, params) =>
    request("GET", url, undefined, params),

  post: (url, data) =>
    request("POST", url, data),

  put: (url, data) =>
    request("PUT", url, data),

  patch: (url, data) =>
    request("PATCH", url, data),

  delete: (url) =>
    request("DELETE", url),

  login: (data) =>
    request("POST", "/auth/login", data),

  register: (data) =>
    request("POST", "/auth/register", data),

  logout: () =>
    request("POST", "/auth/logout"),

  me: () =>
    request("GET", "/users/me"),

  searchProviders: (filters) =>
    request(
      "GET",
      "/providers",
      undefined,
      filters
    ),

  async page(url, params = {}, signal) {
    const response = await http.get(url, {
      params,
      signal,
    });

    return {
      rows: response.data,

      hasMore:
        response.headers["x-has-more"] === "true",

      page: Number(
        response.headers["x-page"] ||
        params.page ||
        1
      ),
    };
  },

  reportURL: (collection) =>
    `${BASE_URL}/admin/reports/${
      encodeURIComponent(collection)
    }`,
};
