
import mongoose from "mongoose";

const { Schema } = mongoose;

const ref = (name, extra = {}) => ({
  type: Schema.Types.ObjectId,
  ref: name,
  ...extra,
});

const opts = {
  timestamps: true,
  versionKey: false,
};

const text = (maxlength, extra = {}) => ({
  type: String,
  trim: true,
  maxlength,
  ...extra,
});

export const PUBLIC_ROLES = [
  "driver", "mechanic", "fuel_owner",
];

export const ROLES = [...PUBLIC_ROLES, "admin"];

export const VEHICLES = [
  "Bike", "Car", "Auto", "Truck", "Bus", "Other",
];

export const FUELS = [
  "Petrol", "Diesel", "CNG", "EV Charging",
];

export const SERVICES = [
  "General Repair",
  "Tyre Puncture",
  "Battery Support",
  "Engine Repair",
  "Towing",
  "Electrical Repair",
];

export const REQUEST_STATES = [
  "pending", "accepted", "rejected",
  "in_progress", "completed", "cancelled",
];

export const ACTIVE_REQUESTS = [
  "pending", "accepted", "in_progress",
];

export const REVIEW_STATES = [
  "published", "hidden", "removed",
];

export const COMPLAINT_STATES = [
  "open", "investigating", "resolved",
];

export const VERIFY_STATES = [
  "pending", "approved", "rejected",
];

// 1. USER MODEL

const userSchema = new Schema({
  name: text(100, { required: true }),

  email: text(254, {
    required: true,
    lowercase: true,
    unique: true,
  }),

  phone: text(20, { default: "" }),

  role: {
    type: String,
    enum: ROLES,
    required: true,
    immutable: true,
  },

  status: {
    type: String,
    enum: ["active", "suspended", "deleted"],
    default: "active",
  },

  passwordHash: {
    type: String,
    required: true,
    select: false,
  },

  tokenVersion: {
    type: Number,
    default: 0,
    select: false,
  },
}, opts);

userSchema.index({
  role: 1,
  status: 1,
  createdAt: -1,
});

// 2. PROVIDER MODEL

const locationSchema = new Schema({
  state: text(80, { default: "Tamil Nadu" }),

  district: text(80, { required: true }),

  corporation: text(80, { default: "" }),

  municipality: text(80, { default: "" }),

  town: text(80, { default: "" }),

  village: text(80, { default: "" }),

  address: text(350, { required: true }),

  pincode: text(6, { default: "" }),

  latitude: {
    type: Number,
    min: -90,
    max: 90,
    default: null,
  },

  longitude: {
    type: Number,
    min: -180,
    max: 180,
    default: null,
  },
}, { _id: false });

const pointSchema = new Schema({
  type: {
    type: String,
    enum: ["Point"],
    required: true,
  },

  coordinates: {
    type: [Number],
    required: true,
    default: undefined,
  },
}, { _id: false });

const providerSchema = new Schema({
  ownerId: ref("User", {
    required: true,
    immutable: true,
  }),

  type: {
    type: String,
    enum: ["mechanic", "fuel_owner"],
    required: true,
    immutable: true,
  },

  name: text(120, { required: true }),

  description: text(1000, { default: "" }),

  phone: text(20, { required: true }),

  whatsapp: text(20, { default: "" }),

  vehicles: [{ type: String, enum: VEHICLES }],

  services: [{ type: String, enum: SERVICES }],

  fuels: [{ type: String, enum: FUELS }],

  available: {
    type: Boolean,
    default: true,
  },

  is24Hours: {
    type: Boolean,
    default: false,
  },

  roadsideSupport: {
    type: Boolean,
    default: false,
  },

  openingTime: text(5, { default: "09:00" }),

  closingTime: text(5, { default: "21:00" }),

  verificationStatus: {
    type: String,
    enum: VERIFY_STATES,
    default: "pending",
  },

  location: {
    type: locationSchema,
    required: true,
  },

  districtKey: {
    type: String,
    required: true,
  },

  geo: {
    type: pointSchema,
    default: undefined,
  },

  deleted: {
    type: Boolean,
    default: false,
  },
}, opts);

providerSchema.index(
  { ownerId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      deleted: false,
    },
  }
);

providerSchema.index({
  deleted: 1,
  verificationStatus: 1,
  type: 1,
  districtKey: 1,
});

providerSchema.index({
  deleted: 1,
  verificationStatus: 1,
  districtKey: 1,
});

providerSchema.index({
  geo: "2dsphere",
});

// 3. ASSISTANCE REQUEST MODEL

const requestSchema = new Schema({
  driverId: ref("User", { required: true }),

  driverName: text(100, { required: true }),

  driverPhone: text(20, { default: "" }),

  providerId: ref("Provider", { required: true }),

  ownerId: ref("User", { required: true }),

  providerName: text(120, { required: true }),

  issue: text(1000, { required: true }),

  address: text(500, { required: true }),

  status: {
    type: String,
    enum: REQUEST_STATES,
    default: "pending",
  },

  activeKey: {
    type: String,
    default: undefined,
    select: false,
  },
}, opts);

requestSchema.index({
  driverId: 1,
  createdAt: -1,
});

requestSchema.index({
  ownerId: 1,
  createdAt: -1,
});

requestSchema.index({
  providerId: 1,
  status: 1,
});

requestSchema.index({
  status: 1,
  createdAt: -1,
});

requestSchema.index(
  { activeKey: 1 },
  { unique: true, sparse: true }
);

// 4. REVIEW MODEL

const reviewSchema = new Schema({
  requestId: ref("Request", {
    required: true,
    unique: true,
  }),

  userId: ref("User", { required: true }),

  userName: text(100, { required: true }),

  providerId: ref("Provider", { required: true }),

  providerName: text(120, { required: true }),

  rating: {
    type: Number,
    min: 1,
    max: 5,
    required: true,
    validate: Number.isInteger,
  },

  comment: text(1000, { default: "" }),

  status: {
    type: String,
    enum: REVIEW_STATES,
    default: "published",
  },

  removedByUser: {
    type: Boolean,
    default: false,
  },
}, opts);

reviewSchema.index({
  providerId: 1,
  status: 1,
  createdAt: -1,
});

reviewSchema.index({
  userId: 1,
  createdAt: -1,
});

reviewSchema.index({ status: 1 });

// 5. COMPLAINT MODEL

const complaintSchema = new Schema({
  userId: ref("User", { required: true }),

  userName: text(100, { required: true }),

  providerId: ref("Provider", { required: true }),

  providerName: text(120, { required: true }),

  reason: text(1500, { required: true }),

  status: {
    type: String,
    enum: COMPLAINT_STATES,
    default: "open",
  },

  resolution: text(1500, { default: "" }),
}, opts);

complaintSchema.index({
  userId: 1,
  createdAt: -1,
});

complaintSchema.index({
  status: 1,
  createdAt: -1,
});

// 6. NOTIFICATION MODEL

const notificationSchema = new Schema({
  userId: ref("User", { required: true }),

  message: text(500, { required: true }),

  read: {
    type: Boolean,
    default: false,
  },
}, opts);

notificationSchema.index({
  userId: 1,
  createdAt: -1,
});

notificationSchema.index({
  userId: 1,
  read: 1,
});

// 7. FAVORITE MODEL

const favoriteSchema = new Schema({
  userId: ref("User", { required: true }),

  providerId: ref("Provider", { required: true }),
}, opts);

favoriteSchema.index(
  { userId: 1, providerId: 1 },
  { unique: true }
);

favoriteSchema.index({
  providerId: 1,
  userId: 1,
});

favoriteSchema.index({
  userId: 1,
  createdAt: -1,
});

// 8. ADMIN AUDIT LOG MODEL

const auditSchema = new Schema({
  adminId: ref("User", { required: true }),

  adminName: text(100, { required: true }),

  action: text(250, { required: true }),

  targetId: {
    type: Schema.Types.ObjectId,
    required: true,
  },
}, opts);

auditSchema.index({
  createdAt: -1,
});

// EXPORT ALL MODELS

export const User = mongoose.model(
  "User", userSchema, "users"
);

export const Provider = mongoose.model(
  "Provider", providerSchema, "providers"
);

export const Request = mongoose.model(
  "Request", requestSchema, "requests"
);

export const Review = mongoose.model(
  "Review", reviewSchema, "reviews"
);

export const Complaint = mongoose.model(
  "Complaint", complaintSchema, "complaints"
);

export const Notification = mongoose.model(
  "Notification", notificationSchema, "notifications"
);

export const Favorite = mongoose.model(
  "Favorite", favoriteSchema, "favorites"
);

export const AuditLog = mongoose.model(
  "AuditLog", auditSchema, "auditlogs"
);

export const MODELS = [
  User,
  Provider,
  Request,
  Review,
  Complaint,
  Notification,
  Favorite,
  AuditLog,
];

export const USER_FIELDS =
  "_id name email phone role status createdAt updatedAt";

export const PROVIDER_FIELDS =
  "-geo -districtKey -deleted";

export const REQUEST_FIELDS =
  "-activeKey";
