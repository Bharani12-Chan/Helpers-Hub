
import "dotenv/config";

import express from "express";
import mongoose from "mongoose";
import compression from "compression";
import cookieParser from "cookie-parser";
import helmet from "helmet";

import path from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";

import { MODELS } from "./models.js";

import {
  apiLimiter,
  protectOrigin,
  initSecurity,
  bootstrapAdmin,
  integerEnv,
} from "./security.js";

import routes from "./routes.js";

const app = express();

const production =
  process.env.NODE_ENV === "production";

const port = integerEnv(
  "PORT", 5000, 1, 65535
);

// REACT BUILD DIRECTORY

const dist = fileURLToPath(
  new URL("../frontend/dist/", import.meta.url)
);

const indexFile = path.join(
  dist, "index.html"
);

// BASIC EXPRESS CONFIGURATION

app.disable("x-powered-by");

app.set(
  "trust proxy",
  integerEnv(
    "TRUST_PROXY_HOPS",
    process.env.RENDER ? 1 : 0,
    0,
    5
  )
);

app.set("query parser", "simple");

// SECURITY HEADERS

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],

        scriptSrc: ["'self'"],

        styleSrc: [
          "'self'",
          "'unsafe-inline'",
          "https://fonts.googleapis.com",
        ],

        fontSrc: [
          "'self'",
          "https://fonts.gstatic.com",
          "data:",
        ],

        imgSrc: [
          "'self'",
          "data:",
          "https://images.unsplash.com",
        ],

        connectSrc: ["'self'"],

        objectSrc: ["'none'"],

        frameAncestors: ["'none'"],

        upgradeInsecureRequests:
          production ? [] : null,
      },
    },

    strictTransportSecurity: production
      ? { maxAge: 31536000 }
      : false,
  })
);

// RESPONSE COMPRESSION

app.use(
  compression({
    threshold: 1024,
    level: 4,
  })
);

// HEALTH CHECK

app.get("/api/health", (req, res) => {
  res.set("Cache-Control", "no-store");

  res.json({
    status: "ok",

    databaseReady:
      mongoose.connection.readyState === 1,
  });
});

// DATABASE READINESS CHECK

app.get("/api/ready", (req, res) => {
  const ready =
    mongoose.connection.readyState === 1;

  res.set("Cache-Control", "no-store");

  res.status(ready ? 200 : 503).json({
    ready,
  });
});

// CONCURRENT API REQUEST PROTECTION

let inFlight = 0;

const maxInFlight = integerEnv(
  "API_MAX_IN_FLIGHT", 80, 10, 500
);

function capInFlight(req, res, next) {
  if (inFlight >= maxInFlight) {
    return res
      .set("Retry-After", "3")
      .status(503)
      .json({
        message:
          "Server is busy. Please retry shortly.",
      });
  }

  inFlight++;

  let released = false;

  const release = () => {
    if (!released) {
      released = true;
      inFlight--;
    }
  };

  res.once("finish", release);
  res.once("close", release);

  next();
}

// API MIDDLEWARE

app.use(
  "/api",

  (req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  },

  apiLimiter,

  capInFlight,

  cookieParser(),

  express.json({
    limit: "32kb",
    strict: true,
  }),

  protectOrigin,

  routes
);

// UNKNOWN API ENDPOINTS

app.use("/api", (req, res) => {
  res.status(404).json({
    message: "API endpoint not found.",
  });
});

// STATIC REACT ASSETS

app.use(
  "/assets",

  express.static(
    path.join(dist, "assets"),
    {
      maxAge: "1y",
      immutable: true,
      index: false,
      fallthrough: true,
    }
  )
);

// MISSING STATIC ASSETS

app.use("/assets", (req, res) => {
  res.status(404).send(
    "Asset not found."
  );
});

// SERVE REACT FRONTEND

app.use(
  express.static(dist, {
    index: false,
    maxAge: 0,
  })
);

// REACT ROUTER NAVIGATION FALLBACK

app.get("/{*splat}", (req, res, next) => {
  if (
    path.extname(req.path) ||
    !req.accepts("html")
  ) {
    return next();
  }

  if (!existsSync(indexFile)) {
    return res.status(503).send(
      "React build is missing. Run the frontend build command."
    );
  }

  res.set(
    "Cache-Control",
    "no-cache"
  );

  res.sendFile(indexFile, (error) => {
    if (error) next(error);
  });
});

// UNKNOWN RESOURCE

app.use((req, res) => {
  res.status(404).json({
    message: "Resource not found.",
  });
});

// GLOBAL ERROR HANDLER

app.use((error, req, res, next) => {
  if (res.headersSent) {
    return next(error);
  }

  let status =
    Number.isInteger(error.status) &&
    error.status >= 400 &&
    error.status <= 599
      ? error.status
      : 500;

  let message = status < 500
    ? error.message
    : "Something went wrong. Please try again.";

  // MONGODB DUPLICATE RECORD

  if (error.code === 11000) {
    status = 409;

    if (error.keyPattern?.email) {
      message = "Email is already registered.";
    }

    else if (error.keyPattern?.ownerId) {
      message =
        "This owner already has a listing.";
    }

    else if (error.keyPattern?.requestId) {
      message =
        "This request already has a review.";
    }

    else if (error.keyPattern?.activeKey) {
      message =
        "You already have an active request with this provider.";
    }

    else {
      message =
        "This record already exists.";
    }
  }

  // VALIDATION ERRORS

  else if (
    ["ValidationError", "CastError"]
      .includes(error.name)
  ) {
    status = 400;
    message = "Invalid or missing fields.";
  }

  // INVALID JSON

  else if (
    error.type === "entity.parse.failed"
  ) {
    status = 400;
    message = "Invalid JSON body.";
  }

  // LARGE REQUEST BODY

  else if (
    error.type === "entity.too.large"
  ) {
    status = 413;
    message = "Request is too large.";
  }

  // DATABASE TIMEOUTS

  else if (
    error.code === 50 ||
    /Mongo.*(Timeout|Network|ServerSelection)|MongooseServerSelectionError/
      .test(error.name || "")
  ) {
    status = 503;

    message =
      "Database is temporarily busy. Please retry shortly.";
  }

  else if (status === 503) {
    message =
      "Service is temporarily busy. Please retry shortly.";
  }

  if (status === 503) {
    res.set("Retry-After", "3");
  }

  if (status >= 500) {
    console.error(
      "Request failed:",
      req.method,
      req.path.split("?")[0],
      error.name,
      status
    );
  }

  res.status(status).json({
    message,
  });
});

// SERVER INITIALIZATION

let server;

async function start() {
  if (
    !process.env.MONGODB_URI ||
    /YOUR_CLUSTER|YOUR_DB_USER/
      .test(process.env.MONGODB_URI)
  ) {
    throw new Error(
      "Set a valid MONGODB_URI."
    );
  }

  if (production && !existsSync(indexFile)) {
    throw new Error(
      "React production build is missing."
    );
  }

  await initSecurity();

  mongoose.set("bufferCommands", false);

  // SINGLE SHARED MONGODB CONNECTION POOL

  await mongoose.connect(
    process.env.MONGODB_URI,
    {
      maxPoolSize: integerEnv(
        "DB_MAX_POOL_SIZE", 10, 2, 50
      ),

      minPoolSize: 0,

      maxConnecting: 2,

      maxIdleTimeMS: 60_000,

      waitQueueTimeoutMS: 4000,

      serverSelectionTimeoutMS: 5000,

      socketTimeoutMS: 15000,

      autoIndex: true,
    }
  );

  console.log(
    "MongoDB connected successfully."
  );

  // INITIALIZE DATABASE INDEXES

  await Promise.all(
    MODELS.map((Model) => Model.init())
  );

  console.log(
    "Database indexes initialized."
  );

  // CREATE INITIAL ADMIN

  await bootstrapAdmin();

  // START EXPRESS SERVER

  server = app.listen(
    port,
    "0.0.0.0",
    () => {
      console.log(
        `Helpers Hub listening on port ${port}`
      );
    }
  );

  server.requestTimeout = 30_000;
  server.headersTimeout = 15_000;
  server.keepAliveTimeout = 5000;

  server.on("error", (error) => {
    console.error(
      "HTTP server error:",
      error.code || error.name
    );

    process.exit(1);
  });
}

// GRACEFUL SHUTDOWN

let stopping = false;

function shutdown(signal) {
  if (stopping) return;

  stopping = true;

  console.log(
    `Received ${signal}; shutting down.`
  );

  const force = setTimeout(
    () => process.exit(1),
    15000
  );

  force.unref();

  const finish = async () => {
    try {
      await mongoose.disconnect();

      clearTimeout(force);

      process.exit(0);
    } catch {
      process.exit(1);
    }
  };

  if (server) {
    server.close(finish);
    server.closeIdleConnections?.();
  } else {
    finish();
  }
}

process.on(
  "SIGTERM",
  () => shutdown("SIGTERM")
);

process.on(
  "SIGINT",
  () => shutdown("SIGINT")
);

// START APPLICATION

start().catch((error) => {
  console.error(
    "Startup failed:",
    error.name,
    error.message
  );

  process.exit(1);
});
