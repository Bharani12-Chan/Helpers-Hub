
import { Router } from "express";
import mongoose from "mongoose";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

import {
  User, Provider, Request, Review,
  Complaint, Notification, Favorite, AuditLog,
  PUBLIC_ROLES, VEHICLES, SERVICES, FUELS,
  ACTIVE_REQUESTS, REVIEW_STATES,
  COMPLAINT_STATES, VERIFY_STATES,
  USER_FIELDS, PROVIDER_FIELDS, REQUEST_FIELDS,
} from "./models.js";

import {
  fail, str, emailValue, passwordValue,
  phoneValue, publicUser, authSlot,
  hashPassword, comparePassword,
  setSession, clearSession, requireAuth,
  authIpLimiter, loginAccountLimiter,
} from "./security.js";

const router = Router();

const admin = requireAuth("admin");
const driver = requireAuth("driver");

const owner = requireAuth(
  "mechanic", "fuel_owner"
);

const customer = requireAuth(
  "driver", "mechanic", "fuel_owner"
);

const signedIn = requireAuth();

const OID = mongoose.Types.ObjectId;

const tx = (fn) =>
  mongoose.connection.transaction(fn);

// VALIDATION HELPERS

function id(value, field = "ID") {
  if (
    typeof value !== "string" ||
    !/^[0-9a-f]{24}$/i.test(value)
  ) {
    fail(400, `Invalid ${field}.`);
  }

  return new OID(value);
}

function body(req) {
  if (
    !req.body ||
    typeof req.body !== "object" ||
    Array.isArray(req.body)
  ) {
    fail(400, "Invalid request body.");
  }

  return req.body;
}

function found(value, message = "Record not found.") {
  if (!value) fail(404, message);
  return value;
}

function choice(value, values, label) {
  if (!values.includes(value)) {
    fail(400, `Invalid ${label}.`);
  }

  return value;
}

function queryString(value, label, max = 100) {
  return value == null
    ? ""
    : str(value, label, max, false);
}

function queryBool(value, label) {
  if (value === undefined || value === "false") {
    return false;
  }

  if (value === "true") return true;

  fail(400, `Invalid ${label}.`);
}

function flag(value, label, fallback = false) {
  if (value === undefined) return fallback;

  if (typeof value !== "boolean") {
    fail(400, `Invalid ${label}.`);
  }

  return value;
}

function list(value, values, label) {
  if (
    !Array.isArray(value) ||
    value.length > values.length ||
    value.some((v) => !values.includes(v))
  ) {
    fail(400, `Invalid ${label}.`);
  }

  return [...new Set(value)];
}

function coord(value, bound, label) {
  if (
    value === null ||
    value === undefined ||
    value === ""
  ) return null;

  if (
    !["string", "number"].includes(typeof value) ||
    (typeof value === "string" && !value.trim()) ||
    !Number.isFinite(Number(value)) ||
    Math.abs(Number(value)) > bound
  ) {
    fail(400, `Invalid ${label}.`);
  }

  return Number(value);
}

function timeValue(value, label) {
  if (
    typeof value !== "string" ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)
  ) {
    fail(400, `Invalid ${label}.`);
  }

  return value;
}

function ratingValue(value) {
  if (
    !Number.isInteger(value) ||
    value < 1 ||
    value > 5
  ) {
    fail(400, "Rating must be 1 to 5.");
  }

  return value;
}

function regex(value, prefix = false, insensitive = true) {
  const escaped = value.replace(
    /[.*+?^${}()|[\]\\]/g,
    "\\$&"
  );

  return new RegExp(
    (prefix ? "^" : "") + escaped,
    insensitive ? "i" : ""
  );
}

// DATABASE PAGINATION

function paging(req) {
  const page = Number(req.query.page ?? 1);
  const limit = Number(req.query.limit ?? 100);

  if (
    !Number.isInteger(page) ||
    page < 1 ||
    page > 1000 ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 200
  ) {
    fail(400, "Use page 1–1000 and limit 1–200.");
  }

  return {
    page,
    limit,
    skip: (page - 1) * limit,
  };
}

function sendPage(res, rows, { page, limit }) {
  res.set("X-Page", String(page));
  res.set("X-Page-Size", String(limit));
  res.set("X-Has-More", String(rows.length > limit));

  res.json(rows.slice(0, limit));
}

async function readPage(
  req, res, model, filter = {}, fields = null
) {
  const p = paging(req);

  let query = model.find(filter)
    .sort({ createdAt: -1, _id: -1 })
    .skip(p.skip)
    .limit(p.limit + 1)
    .maxTimeMS(5000)
    .lean();

  if (fields) {
    query = query.select(fields);
  }

  sendPage(res, await query, p);
}

function searchFilter(req, fields, idFields = []) {
  const q = queryString(req.query.q, "search", 100);

  if (!q) return {};

  const or = fields.map((field) => ({
    [field]: regex(q),
  }));

  if (/^[0-9a-f]{24}$/i.test(q)) {
    for (const field of ["_id", ...idFields]) {
      or.push({ [field]: new OID(q) });
    }
  }

  return { $or: or };
}

// NOTIFICATIONS AND AUDIT LOGS

async function notification(session, userId, message) {
  await Notification.create(
    [{ userId, message }],
    { session }
  );
}

async function audit(session, user, action, targetId) {
  await AuditLog.create(
    [{
      adminId: user._id,
      adminName: user.name,
      action,
      targetId,
    }],
    { session }
  );
}

function providerView(value) {
  const doc = value?.toObject
    ? value.toObject()
    : { ...value };

  delete doc.geo;
  delete doc.districtKey;
  delete doc.deleted;

  return doc;
}

function requestView(value) {
  const doc = value?.toObject
    ? value.toObject()
    : { ...value };

  delete doc.activeKey;

  return doc;
}

function profileData(data) {
  const result = {};

  if ("name" in data) {
    result.name = str(data.name, "name", 100);
  }

  if ("phone" in data) {
    result.phone = phoneValue(data.phone);
  }

  if (!Object.keys(result).length) {
    fail(400, "No profile fields supplied.");
  }

  return result;
}

// PROVIDER DATA VALIDATION

function providerData(data, type) {
  const loc = data.location;

  if (
    !loc ||
    typeof loc !== "object" ||
    Array.isArray(loc)
  ) {
    fail(400, "Business location is required.");
  }

  const location = {
    state: str(loc.state || "Tamil Nadu", "state", 80),
    district: str(loc.district, "district", 80),
    corporation: str(loc.corporation, "corporation", 80, false),
    municipality: str(loc.municipality, "municipality", 80, false),
    town: str(loc.town, "town", 80, false),
    village: str(loc.village, "village", 80, false),
    address: str(loc.address, "address", 350),
    pincode: str(loc.pincode, "PIN code", 6, false),
    latitude: coord(loc.latitude, 90, "latitude"),
    longitude: coord(loc.longitude, 180, "longitude"),
  };

  if (
    !location.corporation &&
    !location.municipality &&
    !location.town &&
    !location.village
  ) {
    fail(
      400,
      "Enter a corporation, municipality, town or village."
    );
  }

  if (
    location.pincode &&
    !/^\d{6}$/.test(location.pincode)
  ) {
    fail(400, "Enter a six-digit PIN code.");
  }

  if (
    (location.latitude === null) !==
    (location.longitude === null)
  ) {
    fail(400, "Enter both GPS coordinates or neither.");
  }

  const vehicles = list(
    data.vehicles ?? [], VEHICLES, "vehicle types"
  );

  const services = type === "mechanic"
    ? list(data.services ?? [], SERVICES, "services")
    : [];

  const fuels = type === "fuel_owner"
    ? list(data.fuels ?? [], FUELS, "fuel types")
    : [];

  if (
    !vehicles.length ||
    !(type === "mechanic" ? services.length : fuels.length)
  ) {
    fail(400, "Select vehicles and services or fuel types.");
  }

  const is24Hours = flag(data.is24Hours, "24-hour status");

  const openingTime = timeValue(
    data.openingTime ?? "09:00", "opening time"
  );

  const closingTime = timeValue(
    data.closingTime ?? "21:00", "closing time"
  );

  if (!is24Hours && openingTime === closingTime) {
    fail(400, "Opening and closing time must differ.");
  }

  const whatsapp = phoneValue(data.whatsapp);

  if (whatsapp && !whatsapp.startsWith("+")) {
    fail(400, "WhatsApp must include country code, e.g. +91.");
  }

  return {
    name: str(data.name, "business name", 120),
    description: str(data.description, "description", 1000, false),

    phone: phoneValue(data.phone, true),
    whatsapp,

    vehicles,
    services,
    fuels,

    available: flag(data.available, "availability", true),
    is24Hours,

    roadsideSupport: flag(
      data.roadsideSupport, "roadside support"
    ),

    openingTime,
    closingTime,
    location,

    districtKey: location.district.toLowerCase(),

    ...(location.latitude === null ? {} : {
      geo: {
        type: "Point",
        coordinates: [
          location.longitude,
          location.latitude,
        ],
      },
    }),
  };
}

function nowIndia() {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date());
}

function openNow(p) {
  if (!p.available) return false;
  if (p.is24Hours) return true;

  const time = nowIndia();

  return p.openingTime < p.closingTime
    ? time >= p.openingTime && time < p.closingTime
    : p.openingTime > p.closingTime &&
      (time >= p.openingTime || time < p.closingTime);
}

function openQuery() {
  const time = nowIndia();

  return {
    available: true,
    $or: [
      { is24Hours: true },
      {
        $expr: {
          $or: [
            {
              $and: [
                { $lt: ["$openingTime", "$closingTime"] },
                { $lte: ["$openingTime", time] },
                { $gt: ["$closingTime", time] },
              ],
            },
            {
              $and: [
                { $gt: ["$openingTime", "$closingTime"] },
                {
                  $or: [
                    { $lte: ["$openingTime", time] },
                    { $gt: ["$closingTime", time] },
                  ],
                },
              ],
            },
          ],
        },
      },
    ],
  };
}

const publicFilter = {
  deleted: false,
  verificationStatus: "approved",
};

async function publicListing(providerId, session) {
  const p = await Provider.findOne({
    _id: providerId,
    ...publicFilter,
  }).session(session || null).lean();

  if (
    !p ||
    !(await User.exists({
      _id: p.ownerId,
      status: "active",
    }).session(session || null))
  ) {
    fail(404, "Provider is not available in public search.");
  }

  return p;
}

// OPTIMIZED GEOGRAPHICAL SEARCH

async function publicSearch(
  req, res, providerId = null,
  favoriteUserId = null, favoriteOnly = false
) {
  const p = providerId
    ? { page: 1, limit: 1, skip: 0 }
    : paging(req);

  const q = req.query;

  const conditions = [{
    ...publicFilter,
    ...(providerId ? { _id: providerId } : {}),
  }];

  if (q.type) {
    conditions.push({
      type: choice(
        q.type, ["mechanic", "fuel_owner"], "service type"
      ),
    });
  }

  const district = queryString(q.district, "district", 80);

  if (district) {
    conditions.push({
      districtKey: regex(
        district.toLowerCase(), true, false
      ),
    });
  }

  for (const field of [
    "corporation", "municipality", "town", "village",
  ]) {
    const value = queryString(q[field], field, 80);

    if (value) {
      conditions.push({
        [`location.${field}`]: regex(value),
      });
    }
  }

  const search = queryString(q.q, "search", 100);

  if (search) {
    conditions.push({
      $or: [
        "name", "location.state", "location.district",
        "location.corporation", "location.municipality",
        "location.town", "location.village",
        "location.address", "location.pincode",
        "services", "fuels",
      ].map((field) => ({
        [field]: regex(search),
      })),
    });
  }

  if (q.vehicle) {
    conditions.push({
      vehicles: choice(q.vehicle, VEHICLES, "vehicle"),
    });
  }

  if (q.fuel) {
    conditions.push({
      fuels: choice(q.fuel, FUELS, "fuel"),
    });
  }

  if (queryBool(q.openNow, "open now")) {
    conditions.push(openQuery());
  }

  if (queryBool(q.is24Hours, "24 hours")) {
    conditions.push({ is24Hours: true });
  }

  if (queryBool(q.roadsideSupport, "roadside support")) {
    conditions.push({ roadsideSupport: true });
  }

  const latitude = coord(q.latitude, 90, "latitude");
  const longitude = coord(q.longitude, 180, "longitude");

  if ((latitude === null) !== (longitude === null)) {
    fail(400, "Supply both GPS coordinates.");
  }

  const gps = latitude !== null;
  const filter = { $and: conditions };

  const stages = [
    gps
      ? {
          $geoNear: {
            near: {
              type: "Point",
              coordinates: [longitude, latitude],
            },
            key: "geo",
            distanceField: "distance",
            distanceMultiplier: 0.001,
            spherical: true,
            query: filter,
          },
        }
      : { $match: filter },
  ];

  stages.push(
    {
      $lookup: {
        from: "users",
        localField: "ownerId",
        foreignField: "_id",
        pipeline: [
          { $match: { status: "active" } },
          { $project: { _id: 1 } },
        ],
        as: "activeOwner",
      },
    },
    {
      $match: {
        "activeOwner.0": { $exists: true },
      },
    }
  );

  if (favoriteUserId) {
    stages.push({
      $lookup: {
        from: "favorites",
        localField: "_id",
        foreignField: "providerId",
        pipeline: [
          { $match: { userId: favoriteUserId } },
          { $project: { _id: 1 } },
        ],
        as: "saved",
      },
    });

    if (favoriteOnly) {
      stages.push({
        $match: {
          "saved.0": { $exists: true },
        },
      });
    }

    stages.push({
      $set: {
        favoriteId: {
          $ifNull: [
            { $arrayElemAt: ["$saved._id", 0] },
            null,
          ],
        },
      },
    });
  }

  if (!gps) {
    stages.push(
      { $sort: { createdAt: -1, _id: -1 } },
      { $set: { distance: null } }
    );
  }

  stages.push(
    { $skip: p.skip },
    { $limit: p.limit + 1 },
    {
      $project: {
        activeOwner: 0,
        saved: 0,
        geo: 0,
        districtKey: 0,
        deleted: 0,
      },
    }
  );

  const rows = await Provider.aggregate(stages)
    .option({ maxTimeMS: 5000 });

  const ratings = rows.length
    ? await Review.aggregate([
        {
          $match: {
            providerId: {
              $in: rows.map((r) => r._id),
            },
            status: "published",
          },
        },
        {
          $group: {
            _id: "$providerId",
            rating: { $avg: "$rating" },
            reviewCount: { $sum: 1 },
          },
        },
      ]).option({ maxTimeMS: 5000 })
    : [];

  const map = new Map(
    ratings.map((r) => [String(r._id), r])
  );

  const results = rows.map((row) => ({
    ...row,

    rating:
      map.get(String(row._id))?.rating ?? null,

    reviewCount:
      map.get(String(row._id))?.reviewCount ?? 0,
  }));

  if (providerId) {
    return res.json(found(results[0], "Provider not found."));
  }

  sendPage(res, results, p);
}

// USER REGISTRATION

router.post(
  "/auth/register",
  authIpLimiter,
  async (req, res) => {
    const data = body(req);

    const email = emailValue(data.email);
    const name = str(data.name, "name", 100);
    const phone = phoneValue(data.phone, true);

    const role = choice(
      data.role, PUBLIC_ROLES, "registration role"
    );

    const password = passwordValue(data.password);

    const account = await authSlot(async () => {
      if (await User.exists({ email })) {
        fail(409, "Email is already registered.");
      }

      return User.create({
        name,
        email,
        phone,
        role,
        passwordHash: await hashPassword(password),
      });
    });

    setSession(res, account);

    res.status(201).json(publicUser(account));
  }
);

// USER LOGIN

router.post(
  "/auth/login",
  authIpLimiter,
  loginAccountLimiter,
  async (req, res) => {
    const data = body(req);

    const email = emailValue(data.email);
    const password = passwordValue(data.password);

    const account = await authSlot(async () => {
      const u = await User.findOne({ email })
        .select("+passwordHash +tokenVersion")
        .lean();

      const valid = await comparePassword(
        password, u?.passwordHash
      );

      if (!u || !valid || u.status !== "active") {
        fail(401, "Invalid credentials or inactive account.");
      }

      return u;
    });

    setSession(res, account);

    res.json(publicUser(account));
  }
);

// LOGOUT

router.post("/auth/logout", (req, res) => {
  clearSession(res);
  res.json({ success: true });
});

// CURRENT USER PROFILE

router.get("/users/me", signedIn, (req, res) => {
  res.json(publicUser(req.user));
});

// DASHBOARD STATISTICS

router.get("/users/me/stats", customer, async (req, res) => {
  const u = req.user;

  const filter = u.role === "driver"
    ? { driverId: u._id }
    : { ownerId: u._id };

  const queries = [
    Request.countDocuments(filter),

    Request.countDocuments({
      ...filter, status: "completed",
    }),

    Request.countDocuments({
      ...filter, status: "pending",
    }),

    Notification.countDocuments({
      userId: u._id, read: false,
    }),
  ];

  if (u.role === "driver") {
    queries.push(
      Favorite.countDocuments({ userId: u._id })
    );
  }

  const [
    requests, completed, pending, unread, favorites = 0,
  ] = await Promise.all(
    queries.map((q) => q.maxTimeMS(5000))
  );

  res.json({
    requests, completed, pending, unread, favorites,
  });
});

// CHANGE PASSWORD

router.put(
  "/users/me/password",
  signedIn,
  authIpLimiter,
  async (req, res) => {
    const data = body(req);

    const current = passwordValue(data.currentPassword);

    const next = passwordValue(data.newPassword, 12);

    if (current === next) {
      fail(400, "Choose a different new password.");
    }

    const updated = await authSlot(async () => {
      const u = found(
        await User.findById(req.user._id)
          .select("+passwordHash +tokenVersion")
          .lean()
      );

      if (!(await comparePassword(current, u.passwordHash))) {
        fail(403, "Current password is incorrect.");
      }

      const passwordHash = await hashPassword(next);

      return found(
        await User.findOneAndUpdate(
          {
            _id: u._id,
            status: "active",
            tokenVersion: u.tokenVersion,
          },
          {
            $set: { passwordHash },
            $inc: { tokenVersion: 1 },
          },
          { new: true }
        ).select("+tokenVersion").lean(),

        "Account changed. Sign in again."
      );
    });

    setSession(res, updated);

    res.json({ success: true });
  }
);

// UPDATE PROFILE

router.put("/users/me", signedIn, async (req, res) => {
  const updated = found(
    await User.findOneAndUpdate(
      {
        _id: req.user._id,
        status: "active",
      },
      {
        $set: profileData(body(req)),
      },
      {
        new: true,
        runValidators: true,
      }
    ).lean()
  );

  res.json(publicUser(updated));
});

// ACCOUNT STATUS MANAGEMENT

async function setAccountStatus(session, userId, status) {
  const updated = found(
    await User.findOneAndUpdate(
      {
        _id: userId,
        role: { $ne: "admin" },
        status: { $ne: "deleted" },
      },
      {
        $set: { status },
        $inc: { tokenVersion: 1 },
      },
      {
        new: true,
        runValidators: true,
        session,
      }
    ).lean(),

    "Account not found or protected."
  );

  if (status !== "active") {
    await Request.updateMany(
      {
        $or: [
          { driverId: userId },
          { ownerId: userId },
        ],
        status: { $in: ACTIVE_REQUESTS },
      },
      {
        $set: { status: "cancelled" },
        $unset: { activeKey: 1 },
      },
      { session }
    );
  }

  return updated;
}

// DELETE OWN ACCOUNT

router.delete("/users/me", customer, async (req, res) => {
  await tx((session) =>
    setAccountStatus(session, req.user._id, "deleted")
  );

  clearSession(res);

  res.json({ success: true });
});

// PUBLIC AND PRIVATE PROVIDER SEARCH

router.get(
  "/providers",

  async (req, res, next) => {
    const mine = queryBool(req.query.mine, "mine");

    const favoriteOnly = queryBool(
      req.query.favoriteOnly, "favorites only"
    );

    const includeFavorites = queryBool(
      req.query.includeFavorites, "include favorites"
    );

    if (mine && (favoriteOnly || includeFavorites)) {
      fail(400, "Conflicting search filters.");
    }

    if (!mine && !favoriteOnly && !includeFavorites) {
      return publicSearch(req, res);
    }

    next();
  },

  signedIn,

  async (req, res) => {
    if (queryBool(req.query.mine, "mine")) {
      if (!["mechanic", "fuel_owner"].includes(req.user.role)) {
        fail(403, "Access denied.");
      }

      return readPage(
        req, res, Provider,
        {
          ownerId: req.user._id,
          deleted: false,
        },
        PROVIDER_FIELDS
      );
    }

    if (req.user.role !== "driver") {
      fail(403, "Only drivers can save favorites.");
    }

    return publicSearch(
      req, res, null, req.user._id,
      queryBool(req.query.favoriteOnly, "favorites only")
    );
  }
);

// PUBLIC PROVIDER REVIEWS

router.get("/providers/:id/reviews", async (req, res) => {
  const providerId = id(req.params.id);

  await publicListing(providerId);

  await readPage(
    req, res, Review,
    {
      providerId,
      status: "published",
    },
    "_id userName providerId rating comment status createdAt"
  );
});

// SINGLE PROVIDER

router.get("/providers/:id", async (req, res) => {
  return publicSearch(req, res, id(req.params.id));
});

// CREATE BUSINESS LISTING

router.post("/providers", owner, async (req, res) => {
  const p = await Provider.create({
    ...providerData(body(req), req.user.role),
    ownerId: req.user._id,
    type: req.user.role,
  });

  res.status(201).json(providerView(p));
});

// REUSABLE PROVIDER UPDATE

async function editProvider(
  session, providerId, data, ownerId = null
) {
  const filter = {
    _id: providerId,
    deleted: false,
    ...(ownerId ? { ownerId } : {}),
  };

  const old = found(
    await Provider.findOne(filter)
      .session(session || null)
      .lean(),
    "Listing not found."
  );

  const values = providerData(data, old.type);

  const changed =
    old.name !== values.name ||
    old.phone !== values.phone ||
    Object.keys(values.location).some(
      (key) => old.location[key] !== values.location[key]
    );

  if (ownerId && changed) {
    values.verificationStatus = "pending";
  }

  const update = {
    $set: values,

    ...(!values.geo
      ? { $unset: { geo: 1 } }
      : {}),
  };

  return found(
    await Provider.findOneAndUpdate(
      filter,
      update,
      {
        new: true,
        runValidators: true,
        session,
      }
    ).lean()
  );
}

// UPDATE OWN LISTING

router.put("/providers/:id", owner, async (req, res) => {
  const p = await editProvider(
    null,
    id(req.params.id),
    body(req),
    req.user._id
  );

  res.json(providerView(p));
});

// REMOVE OWN LISTING

router.delete("/providers/:id", owner, async (req, res) => {
  const providerId = id(req.params.id);

  await tx(async (session) => {
    const p = found(
      await Provider.findOneAndUpdate(
        {
          _id: providerId,
          ownerId: req.user._id,
          deleted: false,
        },
        {
          $set: {
            deleted: true,
            available: false,
          },
        },
        { new: true, session }
      )
    );

    if (
      await Request.exists({
        providerId: p._id,
        status: { $in: ACTIVE_REQUESTS },
      }).session(session)
    ) {
      fail(
        409,
        "Resolve active requests before deleting the listing."
      );
    }
  });

  res.json({ success: true });
});

// GET ASSISTANCE REQUESTS

router.get("/requests", customer, async (req, res) => {
  if (req.user.role !== "driver") {
    return readPage(
      req, res, Request,
      { ownerId: req.user._id },
      REQUEST_FIELDS
    );
  }

  const p = paging(req);

  const rows = await Request.find({
    driverId: req.user._id,
  })
    .select(REQUEST_FIELDS)
    .sort({ createdAt: -1, _id: -1 })
    .skip(p.skip)
    .limit(p.limit + 1)
    .maxTimeMS(5000)
    .lean();

  const reviewed = await Review.find({
    requestId: {
      $in: rows.map((r) => r._id),
    },
  }).select("requestId").lean();

  const ids = new Set(
    reviewed.map((r) => String(r.requestId))
  );

  sendPage(
    res,
    rows.map((r) => ({
      ...r,
      hasReview: ids.has(String(r._id)),
    })),
    p
  );
});

// CREATE ASSISTANCE REQUEST

router.post("/requests", driver, async (req, res) => {
  const data = body(req);

  const providerId = id(data.providerId, "provider ID");

  const issue = str(data.issue, "issue", 1000);

  const address = str(
    data.address, "current location", 500
  );

  const result = await tx(async (session) => {
    const p = found(
      await Provider.findOneAndUpdate(
        {
          _id: providerId,
          ...publicFilter,
          available: true,
          roadsideSupport: true,
        },
        {
          $set: { updatedAt: new Date() },
        },
        { new: true, session }
      ).lean(),

      "Provider is unavailable for roadside assistance."
    );

    if (
      !openNow(p) ||
      !(await User.exists({
        _id: p.ownerId,
        status: "active",
      }).session(session))
    ) {
      fail(409, "Provider is currently unavailable.");
    }

    const [r] = await Request.create(
      [{
        driverId: req.user._id,
        driverName: req.user.name,
        driverPhone: req.user.phone,
        providerId,
        ownerId: p.ownerId,
        providerName: p.name,
        issue,
        address,
        activeKey: `${req.user._id}:${providerId}`,
      }],
      { session }
    );

    await notification(
      session,
      p.ownerId,
      `New assistance request from ${req.user.name}.`
    );

    return r;
  });

  res.status(201).json(requestView(result));
});

// UPDATE ASSISTANCE REQUEST

router.put("/requests/:id", customer, async (req, res) => {
  const requestId = id(req.params.id);
  const data = body(req);

  const result = await tx(async (session) => {
    const ownFilter = req.user.role === "driver"
      ? { driverId: req.user._id }
      : { ownerId: req.user._id };

    const old = found(
      await Request.findOne({
        _id: requestId,
        ...ownFilter,
      }).session(session).lean(),

      "Request not found."
    );

    let update;

    if (req.user.role === "driver") {
      if (old.status !== "pending") {
        fail(409, "Only pending requests can be edited.");
      }

      update = {
        $set: {
          issue: str(data.issue, "issue", 1000),
          address: str(data.address, "current location", 500),
        },
      };
    } else {
      const transitions = {
        pending: ["accepted", "rejected"],
        accepted: ["in_progress"],
        in_progress: ["completed"],
      };

      if (!transitions[old.status]?.includes(data.status)) {
        fail(409, "Invalid request status transition.");
      }

      update = {
        $set: { status: data.status },

        ...(!ACTIVE_REQUESTS.includes(data.status)
          ? { $unset: { activeKey: 1 } }
          : {}),
      };
    }

    const updated = await Request.findOneAndUpdate(
      {
        _id: requestId,
        ...ownFilter,
        status: old.status,
      },
      update,
      {
        new: true,
        session,
        runValidators: true,
      }
    ).lean();

    if (!updated) {
      fail(409, "Request changed. Refresh and retry.");
    }

    await notification(
      session,

      req.user.role === "driver"
        ? old.ownerId
        : old.driverId,

      req.user.role === "driver"
        ? "A driver updated an assistance request."
        : `Your request is now ${updated.status.replaceAll("_", " ")}.`
    );

    return updated;
  });

  res.json(requestView(result));
});

// CANCEL ASSISTANCE REQUEST

router.delete("/requests/:id", driver, async (req, res) => {
  const requestId = id(req.params.id);

  const result = await tx(async (session) => {
    const r = await Request.findOneAndUpdate(
      {
        _id: requestId,
        driverId: req.user._id,
        status: "pending",
      },
      {
        $set: { status: "cancelled" },
        $unset: { activeKey: 1 },
      },
      { new: true, session }
    ).lean();

    if (!r) {
      fail(409, "Only your pending requests can be cancelled.");
    }

    await notification(
      session,
      r.ownerId,
      "A driver cancelled an assistance request."
    );

    return r;
  });

  res.json(requestView(result));
});

// GET OWN REVIEWS

router.get("/reviews", driver, async (req, res) => {
  return readPage(
    req, res, Review,
    { userId: req.user._id }
  );
});

// CREATE REVIEW

router.post("/reviews", driver, async (req, res) => {
  const data = body(req);

  const r = found(
    await Request.findOne({
      _id: id(data.requestId, "request ID"),
      driverId: req.user._id,
      status: "completed",
    }).lean(),

    "Only your completed services may be reviewed."
  );

  const review = await Review.create({
    requestId: r._id,

    userId: req.user._id,
    userName: req.user.name,

    providerId: r.providerId,
    providerName: r.providerName,

    rating: ratingValue(data.rating),

    comment: str(
      data.comment, "review", 1000, false
    ),
  });

  res.status(201).json(review);
});

// UPDATE OWN REVIEW

router.put("/reviews/:id", driver, async (req, res) => {
  const data = body(req);

  const review = found(
    await Review.findOneAndUpdate(
      {
        _id: id(req.params.id),
        userId: req.user._id,
        status: "published",
      },
      {
        $set: {
          rating: ratingValue(data.rating),
          comment: str(
            data.comment, "review", 1000, false
          ),
        },
      },
      {
        new: true,
        runValidators: true,
      }
    ).lean(),

    "Published review not found."
  );

  res.json(review);
});

// DELETE OWN REVIEW

router.delete("/reviews/:id", driver, async (req, res) => {
  const review = found(
    await Review.findOneAndUpdate(
      {
        _id: id(req.params.id),
        userId: req.user._id,
      },
      {
        $set: {
          status: "removed",
          removedByUser: true,
        },
      },
      { new: true }
    ).lean()
  );

  res.json(review);
});

// GET OWN COMPLAINTS

router.get("/complaints", signedIn, async (req, res) => {
  return readPage(
    req, res, Complaint,
    { userId: req.user._id }
  );
});

// CREATE COMPLAINT

router.post("/complaints", customer, async (req, res) => {
  const data = body(req);

  const p = found(
    await Provider.findById(
      id(data.providerId, "provider ID")
    ).lean(),

    "Provider not found."
  );

  const complaint = await Complaint.create({
    userId: req.user._id,
    userName: req.user.name,

    providerId: p._id,
    providerName: p.name,

    reason: str(data.reason, "reason", 1500),
  });

  res.status(201).json(complaint);
});

// GET FAVORITE PROVIDERS

router.get("/favorites", driver, async (req, res) => {
  return readPage(
    req, res, Favorite,
    { userId: req.user._id }
  );
});

// ADD FAVORITE

router.post("/favorites", driver, async (req, res) => {
  const providerId = id(
    body(req).providerId, "provider ID"
  );

  await publicListing(providerId);

  const favorite = await Favorite.findOneAndUpdate(
    {
      providerId,
      userId: req.user._id,
    },
    {
      $setOnInsert: {
        providerId,
        userId: req.user._id,
      },
    },
    {
      upsert: true,
      new: true,
      runValidators: true,
    }
  ).lean();

  res.json(favorite);
});

// REMOVE FAVORITE

router.delete("/favorites/:id", driver, async (req, res) => {
  await Favorite.deleteOne({
    _id: id(req.params.id),
    userId: req.user._id,
  });

  res.json({ success: true });
});

// GET NOTIFICATIONS

router.get("/notifications", signedIn, async (req, res) => {
  return readPage(
    req, res, Notification,
    { userId: req.user._id }
  );
});

// MARK NOTIFICATION AS READ

router.patch("/notifications/:id", signedIn, async (req, res) => {
  const n = found(
    await Notification.findOneAndUpdate(
      {
        _id: id(req.params.id),
        userId: req.user._id,
      },
      {
        $set: { read: true },
      },
      { new: true }
    ).lean()
  );

  res.json(n);
});

// PROTECT ALL ADMIN ROUTES

router.use("/admin", admin);

// ADMIN DASHBOARD STATISTICS

router.get("/admin/stats", async (req, res) => {
  const filters = [
    User.countDocuments({
      role: "driver",
      status: { $ne: "deleted" },
    }),

    Provider.countDocuments({
      type: "mechanic", deleted: false,
    }),

    Provider.countDocuments({
      type: "fuel_owner", deleted: false,
    }),

    Request.countDocuments({}),

    Review.countDocuments({
      status: "published",
    }),

    Provider.countDocuments({
      deleted: false,
      verificationStatus: "pending",
    }),

    Complaint.countDocuments({
      status: "open",
    }),

    Request.countDocuments({
      status: "completed",
    }),
  ];

  const values = await Promise.all(
    filters.map((q) => q.maxTimeMS(5000))
  );

  const keys = [
    "drivers",
    "mechanics",
    "fuelStations",
    "requests",
    "reviews",
    "pendingVerification",
    "complaints",
    "completed",
  ];

  const statusCounts = await Request.aggregate([
    {
      $group: {
        _id: "$status",
        count: { $sum: 1 },
      },
    },
  ]).option({ maxTimeMS: 5000 });

  res.json({
    ...Object.fromEntries(
      keys.map((key, i) => [key, values[i]])
    ),

    requestStatusCounts: Object.fromEntries(
      statusCounts.map((r) => [r._id, r.count])
    ),
  });
});

// GET ALL USERS

router.get("/admin/users", async (req, res) => {
  const filter = searchFilter(
    req, ["name", "email", "phone", "role", "status"]
  );

  if (req.query.role) {
    filter.role = choice(
      req.query.role,
      [...PUBLIC_ROLES, "admin"],
      "role"
    );
  }

  await readPage(
    req, res, User, filter, USER_FIELDS
  );
});

// GET INDIVIDUAL USER

router.get("/admin/users/:id", async (req, res) => {
  const user = found(
    await User.findById(id(req.params.id))
      .select(USER_FIELDS)
      .lean()
  );

  res.json(publicUser(user));
});

// ADMIN UPDATE USER

router.put("/admin/users/:id", async (req, res) => {
  const targetId = id(req.params.id);

  const values = profileData(body(req));

  const u = await tx(async (session) => {
    const updated = found(
      await User.findOneAndUpdate(
        {
          _id: targetId,
          role: { $ne: "admin" },
          status: { $ne: "deleted" },
        },
        {
          $set: values,
        },
        {
          new: true,
          runValidators: true,
          session,
        }
      ).lean(),

      "User not found or protected."
    );

    await audit(
      session, req.user,
      "Updated user profile", targetId
    );

    return updated;
  });

  res.json(publicUser(u));
});

// SUSPEND OR ACTIVATE ACCOUNT

router.patch("/admin/users/:id/status", async (req, res) => {
  const targetId = id(req.params.id);

  const status = choice(
    body(req).status,
    ["active", "suspended"],
    "account status"
  );

  const u = await tx(async (session) => {
    const updated = await setAccountStatus(
      session, targetId, status
    );

    await audit(
      session, req.user,
      `User marked ${status}`, targetId
    );

    return updated;
  });

  res.json(publicUser(u));
});

// ADMIN DELETE ACCOUNT

router.delete("/admin/users/:id", async (req, res) => {
  const targetId = id(req.params.id);

  const u = await tx(async (session) => {
    const updated = await setAccountStatus(
      session, targetId, "deleted"
    );

    await audit(
      session, req.user,
      "Soft-deleted user", targetId
    );

    return updated;
  });

  res.json(publicUser(u));
});

// GET ALL PROVIDERS

router.get("/admin/providers", async (req, res) => {
  const filter = {
    deleted: false,

    ...searchFilter(
      req,

      [
        "name", "phone", "type",
        "verificationStatus",
        "location.district",
        "location.corporation",
        "location.town",
        "location.village",
        "location.address",
      ],

      ["ownerId"]
    ),
  };

  if (req.query.type) {
    filter.type = choice(
      req.query.type,
      ["mechanic", "fuel_owner"],
      "provider type"
    );
  }

  if (req.query.verificationStatus) {
    filter.verificationStatus = choice(
      req.query.verificationStatus,
      VERIFY_STATES,
      "verification status"
    );
  }

  await readPage(
    req, res, Provider, filter, PROVIDER_FIELDS
  );
});

// GET SINGLE PROVIDER

router.get("/admin/providers/:id", async (req, res) => {
  const provider = found(
    await Provider.findOne({
      _id: id(req.params.id),
      deleted: false,
    }).lean()
  );

  res.json(providerView(provider));
});

// ADMIN CREATE PROVIDER LISTING

router.post("/admin/providers", async (req, res) => {
  const data = body(req);

  const ownerId = id(data.ownerId, "owner ID");

  const p = await tx(async (session) => {
    const u = found(
      await User.findOne({
        _id: ownerId,
        role: { $in: ["mechanic", "fuel_owner"] },
        status: "active",
      }).session(session).lean(),

      "An active business owner is required."
    );

    if (data.type && data.type !== u.role) {
      fail(400, "Owner role does not match listing type.");
    }

    const [record] = await Provider.create(
      [{
        ...providerData(data, u.role),
        ownerId,
        type: u.role,
      }],
      { session }
    );

    await audit(
      session, req.user,
      "Created provider listing", record._id
    );

    await notification(
      session, ownerId,
      "A listing was created for your account. Verification is pending."
    );

    return record;
  });

  res.status(201).json(providerView(p));
});

// ADMIN UPDATE PROVIDER

router.put("/admin/providers/:id", async (req, res) => {
  const providerId = id(req.params.id);

  const p = await tx(async (session) => {
    const updated = await editProvider(
      session, providerId, body(req)
    );

    await audit(
      session, req.user,
      "Edited provider listing", providerId
    );

    return updated;
  });

  res.json(providerView(p));
});

// APPROVE OR REJECT PROVIDER

router.patch(
  "/admin/providers/:id/verification",
  async (req, res) => {
    const providerId = id(req.params.id);

    const verificationStatus = choice(
      body(req).verificationStatus,
      VERIFY_STATES,
      "verification status"
    );

    const p = await tx(async (session) => {
      const updated = found(
        await Provider.findOneAndUpdate(
          {
            _id: providerId,
            deleted: false,
          },
          {
            $set: { verificationStatus },
          },
          {
            new: true,
            session,
            runValidators: true,
          }
        ).lean()
      );

      await notification(
        session,
        updated.ownerId,
        `Your listing verification status is ${verificationStatus}.`
      );

      await audit(
        session, req.user,
        `Provider verification: ${verificationStatus}`,
        providerId
      );

      return updated;
    });

    res.json(providerView(p));
  }
);

// ADMIN REMOVE PROVIDER FROM PUBLIC SEARCH

router.delete("/admin/providers/:id", async (req, res) => {
  const providerId = id(req.params.id);

  const p = await tx(async (session) => {
    const updated = found(
      await Provider.findOneAndUpdate(
        {
          _id: providerId,
          deleted: false,
        },
        {
          $set: {
            verificationStatus: "rejected",
            available: false,
          },
        },
        { new: true, session }
      ).lean()
    );

    await notification(
      session,
      updated.ownerId,
      "Your listing was removed from public search by an administrator."
    );

    await audit(
      session, req.user,
      "Deactivated provider listing", providerId
    );

    return updated;
  });

  res.json(providerView(p));
});

// ADMIN MONITOR ALL REQUESTS

router.get("/admin/requests", async (req, res) => {
  return readPage(
    req, res, Request,

    searchFilter(
      req,
      [
        "driverName", "providerName",
        "issue", "address", "status",
      ],
      ["driverId", "ownerId", "providerId"]
    ),

    REQUEST_FIELDS
  );
});

// ADMIN CANCEL ACTIVE REQUEST

router.patch(
  "/admin/requests/:id/status",
  async (req, res) => {
    const requestId = id(req.params.id);

    const data = body(req);

    if (data.status !== "cancelled") {
      fail(400, "Admin can only cancel active requests.");
    }

    const reason = str(
      data.reason, "cancellation reason", 200
    );

    const r = await tx(async (session) => {
      const updated = await Request.findOneAndUpdate(
        {
          _id: requestId,
          status: { $in: ACTIVE_REQUESTS },
        },
        {
          $set: { status: "cancelled" },
          $unset: { activeKey: 1 },
        },
        { new: true, session }
      ).lean();

      if (!updated) {
        fail(409, "Only active requests can be cancelled.");
      }

      await notification(
        session,
        updated.driverId,
        `An administrator cancelled your request: ${reason}`
      );

      await notification(
        session,
        updated.ownerId,
        `An administrator cancelled a request: ${reason}`
      );

      await audit(
        session, req.user,
        `Cancelled request: ${reason}`, requestId
      );

      return updated;
    });

    res.json(requestView(r));
  }
);

// ADMIN GET ALL REVIEWS

router.get("/admin/reviews", async (req, res) => {
  return readPage(
    req, res, Review,

    searchFilter(
      req,
      [
        "userName", "providerName",
        "comment", "status",
      ],
      ["userId", "providerId", "requestId"]
    )
  );
});

// REVIEW MODERATION

async function moderateReview(req, res, status) {
  const reviewId = id(req.params.id);

  const reason = str(
    req.body?.reason,
    "moderation reason",
    150,
    false
  );

  const r = await tx(async (session) => {
    const old = found(
      await Review.findById(reviewId)
        .session(session)
        .lean()
    );

    if (old.removedByUser && status !== "removed") {
      fail(
        409,
        "A customer-deleted review cannot be restored by admin."
      );
    }

    const updated = found(
      await Review.findByIdAndUpdate(
        reviewId,
        {
          $set: { status },
        },
        { new: true, session }
      ).lean()
    );

    await audit(
      session,
      req.user,
      `Review marked ${status}${reason ? `: ${reason}` : ""}`,
      reviewId
    );

    await notification(
      session,
      updated.userId,
      `Your review moderation status is ${status}.`
    );

    return updated;
  });

  res.json(r);
}

// HIDE OR RESTORE REVIEW

router.patch(
  "/admin/reviews/:id/status",
  async (req, res) => {
    return moderateReview(
      req,
      res,

      choice(
        body(req).status,
        REVIEW_STATES,
        "review status"
      )
    );
  }
);

// ADMIN REMOVE REVIEW

router.delete("/admin/reviews/:id", async (req, res) => {
  return moderateReview(req, res, "removed");
});

// ADMIN VIEW COMPLAINTS

router.get("/admin/complaints", async (req, res) => {
  return readPage(
    req, res, Complaint,

    searchFilter(
      req,
      [
        "userName", "providerName",
        "reason", "status", "resolution",
      ],
      ["userId", "providerId"]
    )
  );
});

// ADMIN RESOLVE COMPLAINT

router.patch("/admin/complaints/:id", async (req, res) => {
  const complaintId = id(req.params.id);

  const data = body(req);

  const status = choice(
    data.status,
    COMPLAINT_STATES,
    "complaint status"
  );

  const resolution = str(
    data.resolution,
    "resolution",
    1500,
    status === "resolved"
  );

  const c = await tx(async (session) => {
    const updated = found(
      await Complaint.findByIdAndUpdate(
        complaintId,
        {
          $set: { status, resolution },
        },
        {
          new: true,
          runValidators: true,
          session,
        }
      ).lean()
    );

    await notification(
      session,
      updated.userId,
      `Your complaint status is ${status}.`
    );

    await audit(
      session, req.user,
      `Complaint marked ${status}`, complaintId
    );

    return updated;
  });

  res.json(c);
});

// ADMIN AUDIT LOGS

router.get("/admin/auditlogs", async (req, res) => {
  return readPage(
    req, res, AuditLog,

    searchFilter(
      req,
      ["adminName", "action"],
      ["adminId", "targetId"]
    )
  );
});

// ADMIN REPORT CONFIGURATION

const reports = {
  users: {
    model: User,
    fields: USER_FIELDS,
    filter: {},
  },

  providers: {
    model: Provider,
    fields: "_id ownerId type name description phone whatsapp vehicles services fuels available is24Hours roadsideSupport openingTime closingTime verificationStatus location deleted createdAt updatedAt",
    filter: {},
  },

  requests: {
    model: Request,
    fields: "_id driverId driverName driverPhone providerId ownerId providerName issue address status createdAt updatedAt",
    filter: {},
  },

  reviews: {
    model: Review,
    fields: "_id requestId userId userName providerId providerName rating comment status removedByUser createdAt updatedAt",
    filter: {},
  },

  complaints: {
    model: Complaint,
    fields: "_id userId userName providerId providerName reason status resolution createdAt updatedAt",
    filter: {},
  },
};

// BOUNDED JSON REPORTS

router.get("/admin/reports", async (req, res) => {
  const p = paging(req);

  const keys = Object.keys(reports);

  const rows = await Promise.all(
    keys.map((key) => {
      const item = reports[key];

      return item.model.find(item.filter)
        .select(item.fields)
        .sort({ createdAt: -1, _id: -1 })
        .skip(p.skip)
        .limit(p.limit)
        .maxTimeMS(5000)
        .lean();
    })
  );

  res.json(
    Object.fromEntries(
      keys.map((key, i) => [key, rows[i]])
    )
  );
});

// CSV CELL FORMATTING

function csvCell(value) {
  let cell = value == null
    ? ""
    : typeof value === "object"
      ? value instanceof Date
        ? value.toISOString()
        : JSON.stringify(value)
      : String(value);

  // Protect spreadsheet applications against formula injection.
  if (/^\s*[=+\-@]|^[\t\r\n]/.test(cell)) {
    cell = "'" + cell;
  }

  return `"${cell.replaceAll('"', '""')}"`;
}

let exporting = false;

// STREAM COMPLETE CSV REPORT

router.get(
  "/admin/reports/:collection",
  async (req, res) => {
    if (!Object.hasOwn(reports, req.params.collection)) {
      fail(404, "Unknown report.");
    }

    if (exporting) {
      fail(
        503,
        "Another report is being exported. Please retry shortly."
      );
    }

    const item = reports[req.params.collection];

    const fields = item.fields.split(" ");

    const cursor = item.model.find(item.filter)
      .select(item.fields)
      .sort({ _id: 1 })
      .lean()
      .cursor({ batchSize: 100 });

    async function* csv() {
      try {
        yield "\uFEFF" +
          fields.map(csvCell).join(",") +
          "\r\n";

        for await (const record of cursor) {
          yield fields
            .map((field) => csvCell(record[field]))
            .join(",") + "\r\n";
        }
      } finally {
        await cursor.close();
      }
    }

    exporting = true;

    try {
      res.attachment(
        `helpers-hub-${req.params.collection}.csv`
      );

      res.type("text/csv; charset=utf-8");

      await pipeline(
        Readable.from(csv()),
        res
      );
    } finally {
      exporting = false;
    }
  }
);

export default router;
