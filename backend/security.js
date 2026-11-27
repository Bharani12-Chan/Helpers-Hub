
import "dotenv/config";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { randomBytes } from "node:crypto";
import { rateLimit } from "express-rate-limit";
import { User, USER_FIELDS } from "./models.js";

export const COOKIE = "helpers_hub_session";

const ttl = 8 * 60 * 60 * 1000;

let config;
let dummyHash;
let working = 0;

const queue = [];

// ERROR HANDLING

export function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

// ENVIRONMENT VALIDATION

export function integerEnv(name, fallback, min, max) {
  const value = Number(process.env[name] ?? fallback);

  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`Invalid ${name}: expected ${min}-${max}.`);
  }

  return value;
}

// INPUT VALIDATION

export function str(value, name, max, required = true) {
  if (value == null && !required) return "";

  if (typeof value !== "string") {
    fail(400, `${name} must be text.`);
  }

  const result = value.trim();

  if ((required && !result) || result.length > max) {
    fail(400, `Invalid ${name} (maximum ${max} characters).`);
  }

  return result;
}

export function emailValue(value) {
  const email = str(value, "email", 254).toLowerCase();

  if (
    !/^\S+@[^\s@]+\.[^\s@]+$/.test(email) ||
    email.split("@").length !== 2
  ) {
    fail(400, "Enter a valid email address.");
  }

  return email;
}

export function passwordValue(value, minimum = 8) {
  if (
    typeof value !== "string" ||
    value.length < minimum ||
    Buffer.byteLength(value, "utf8") > 72
  ) {
    fail(
      400,
      `Password must contain at least ${minimum} characters and at most 72 UTF-8 bytes.`
    );
  }

  return value;
}

export function phoneValue(value, required = false) {
  const phone = str(value, "phone number", 20, required);

  if (phone && !/^\+?[\d -]{10,18}$/.test(phone)) {
    fail(400, "Enter a valid phone number.");
  }

  if (
    phone &&
    !/^\d{10,15}$/.test(phone.replace(/\D/g, ""))
  ) {
    fail(400, "Enter a valid phone number.");
  }

  return phone;
}

export function publicUser(user) {
  return Object.fromEntries(
    USER_FIELDS.split(" ").map((key) => [
      key,
      user[key],
    ])
  );
}

// CONCURRENT AUTHENTICATION QUEUE

function release() {
  const next = queue.shift();

  if (next) {
    clearTimeout(next.timer);
    next.resolve();
  } else {
    working--;
  }
}

async function acquire() {
  if (working < config.concurrency) {
    working++;
    return;
  }

  if (queue.length >= config.queueLimit) {
    fail(503, "Login service is busy. Please retry shortly.");
  }

  return new Promise((resolve, reject) => {
    const entry = { resolve, reject };

    entry.timer = setTimeout(() => {
      const index = queue.indexOf(entry);

      if (index !== -1) {
        queue.splice(index, 1);
      }

      const error = new Error(
        "Login service is busy. Please retry shortly."
      );

      error.status = 503;

      reject(error);
    }, 7000);

    queue.push(entry);
  });
}

export async function authSlot(fn) {
  await acquire();

  try {
    return await fn();
  } finally {
    release();
  }
}

// PASSWORD HASHING

export async function hashPassword(password) {
  return bcrypt.hash(password, config.rounds);
}

export async function comparePassword(password, hash) {
  return bcrypt.compare(password, hash || dummyHash);
}

// INITIALIZE SECURITY

export async function initSecurity() {
  const secret = process.env.JWT_SECRET;

  if (
    !secret ||
    secret.length < 43 ||
    /REPLACE|YOUR_SECRET/i.test(secret)
  ) {
    throw new Error(
      "Set JWT_SECRET to at least 32 random bytes."
    );
  }

  const production =
    process.env.NODE_ENV === "production";

  const origins = new Set();

  for (const value of [
    process.env.APP_ORIGIN,
    process.env.RENDER_EXTERNAL_URL,
  ]) {
    if (value) {
      origins.add(new URL(value).origin);
    }
  }

  if (!production) {
    for (const origin of [
      "http://localhost:5173",
      "http://localhost:5000",
      "http://127.0.0.1:5173",
      "http://127.0.0.1:5000",
    ]) {
      origins.add(origin);
    }
  }

  if (production && !origins.size) {
    throw new Error(
      "Set APP_ORIGIN or RENDER_EXTERNAL_URL in production."
    );
  }

  config = {
    secret,
    production,
    origins,

    rounds: integerEnv(
      "BCRYPT_ROUNDS", 10, 10, 14
    ),

    concurrency: integerEnv(
      "AUTH_CONCURRENCY", 4, 1, 16
    ),

    queueLimit: integerEnv(
      "AUTH_QUEUE_LIMIT", 24, 0, 100
    ),
  };

  dummyHash = await bcrypt.hash(
    randomBytes(32).toString("hex"),
    config.rounds
  );
}

// SECURE COOKIE CONFIGURATION

function cookieOptions() {
  return {
    httpOnly: true,
    secure: config.production,
    sameSite: "lax",
    path: "/",
  };
}

export function setSession(res, user) {
  const token = jwt.sign(
    {
      ver: user.tokenVersion ?? 0,
    },
    config.secret,
    {
      algorithm: "HS256",
      subject: String(user._id),
      issuer: "helpers-hub",
      audience: "helpers-hub-web",
      expiresIn: "8h",
    }
  );

  res.cookie(COOKIE, token, {
    ...cookieOptions(),
    maxAge: ttl,
  });
}

export function clearSession(res) {
  res.clearCookie(COOKIE, cookieOptions());
}

// AUTHENTICATION AND ROLE AUTHORIZATION

export function requireAuth(...roles) {
  return async (req, res, next) => {
    const token = req.cookies[COOKIE];

    if (!token) {
      fail(401, "Please sign in.");
    }

    let payload;

    try {
      payload = jwt.verify(token, config.secret, {
        algorithms: ["HS256"],
        issuer: "helpers-hub",
        audience: "helpers-hub-web",
      });
    } catch {
      clearSession(res);

      fail(
        401,
        "Session expired. Please sign in again."
      );
    }

    if (!/^[0-9a-f]{24}$/i.test(payload.sub || "")) {
      fail(401, "Invalid session.");
    }

    const user = await User.findById(payload.sub)
      .select("+tokenVersion")
      .lean();

    if (
      !user ||
      user.status !== "active" ||
      payload.ver !== user.tokenVersion
    ) {
      clearSession(res);

      fail(
        401,
        "Account or session is no longer active."
      );
    }

    if (roles.length && !roles.includes(user.role)) {
      fail(403, "Access denied.");
    }

    req.user = user;

    next();
  };
}

// CROSS-SITE REQUEST PROTECTION

export function protectOrigin(req, res, next) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    return next();
  }

  const origin = req.get("origin");
  const site = req.get("sec-fetch-site");

  if (
    (origin && !config.origins.has(origin)) ||
    site === "cross-site"
  ) {
    fail(403, "Untrusted request origin.");
  }

  if (
    req.cookies[COOKIE] &&
    !origin &&
    site !== "same-origin"
  ) {
    fail(403, "Missing trusted request origin.");
  }

  if (
    ["POST", "PUT", "PATCH"].includes(req.method) &&
    req.path !== "/auth/logout" &&
    !req.is("application/json")
  ) {
    fail(415, "Use application/json for request data.");
  }

  next();
}

// GENERAL API RATE LIMIT

export const apiLimiter = rateLimit({
  windowMs: 60_000,

  limit: integerEnv(
    "API_IP_LIMIT", 1200, 60, 10000
  ),

  standardHeaders: "draft-7",
  legacyHeaders: false,

  message: {
    message: "Too many requests. Please retry in a moment.",
  },
});

// AUTHENTICATION IP RATE LIMIT

export const authIpLimiter = rateLimit({
  windowMs: 15 * 60_000,

  limit: integerEnv(
    "AUTH_IP_LIMIT", 300, 10, 5000
  ),

  standardHeaders: "draft-7",
  legacyHeaders: false,

  message: {
    message:
      "Too many login or registration attempts from this network.",
  },
});

// FAILED LOGIN LIMIT PER ACCOUNT

export const loginAccountLimiter = rateLimit({
  windowMs: 15 * 60_000,

  limit: 8,

  skipSuccessfulRequests: true,

  standardHeaders: "draft-7",
  legacyHeaders: false,

  keyGenerator: (req) =>
    `account:${String(req.body?.email ?? "")
      .trim()
      .toLowerCase()
      .slice(0, 254)}`,

  message: {
    message:
      "Too many unsuccessful attempts for this account. Please retry later.",
  },
});

// CREATE INITIAL ADMIN ACCOUNT

export async function bootstrapAdmin() {
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;

  if (!email && !password) {
    if (
      !(await User.exists({
        role: "admin",
        status: "active",
      }))
    ) {
      throw new Error(
        "No active admin exists. Configure admin credentials."
      );
    }

    return;
  }

  if (!email) {
    throw new Error("ADMIN_EMAIL is required.");
  }

  const address = emailValue(email);

  const existing = await User.findOne({
    email: address,
  });

  if (existing) {
    if (
      existing.role !== "admin" ||
      existing.status !== "active"
    ) {
      throw new Error(
        "Bootstrap email belongs to an unsuitable account."
      );
    }

    return;
  }

  if (
    !password ||
    /REPLACE_WITH|YOUR_PASSWORD/i.test(password)
  ) {
    throw new Error(
      "Choose a real, unique ADMIN_PASSWORD."
    );
  }

  passwordValue(password, 12);

  await User.create({
    name: str(
      process.env.ADMIN_NAME || "Helpers Hub Admin",
      "admin name",
      100
    ),

    email: address,

    role: "admin",

    passwordHash: await hashPassword(password),
  });

  console.log("Initial administrator created.");
}
