import "dotenv/config";

import cors from "cors";
import express from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";

import { API_PREFIX, APP_NAME, HTTP_STATUS } from "./config/constants.js";
import { closeDatabase, initializeDatabase } from "./config/database.js";
import authRoutes from "./routes/authRoutes.js";
import parcelRoutes from "./routes/parcelRoutes.js";
import bookingRoutes from "./routes/bookingRoutes.js";
import ownerRoutes from "./routes/ownerRoutes.js";
import ownerOperationsRoutes from "./routes/ownerOperationsRoutes.js";
import sellerRoutes from "./routes/sellerRoutes.js";
import supportRoutes from "./routes/supportRoutes.js";
import catalogRoutes from "./routes/catalogRoutes.js";
import cartRoutes from "./routes/cartRoutes.js";
import paymentRoutes from "./routes/paymentRoutes.js";
import walletRoutes from "./routes/walletRoutes.js";
import catalogOrderRoutes from "./routes/catalogOrderRoutes.js";
import pickupLocationRoutes from "./routes/pickupLocationRoutes.js";

const app = express();
const PORT = Number.parseInt(process.env.PORT || "3000", 10);
const NODE_ENV = process.env.NODE_ENV || "development";

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  throw new Error("PORT must be a valid TCP port number.");
}

if (NODE_ENV === "production") {
  const jwtSecret = process.env.JWT_SECRET || "";
  if (jwtSecret.length < 32 || jwtSecret === "REPLACE_WITH_A_LONG_RANDOM_SECRET") {
    throw new Error("Set a strong JWT_SECRET (at least 32 characters) before production startup.");
  }
}

const allowedOrigins = (process.env.CORS_ORIGIN || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.disable("x-powered-by");
app.use(helmet());
app.use(
  cors({
    origin(origin, callback) {
      // Requests without an Origin header include native mobile app clients.
      if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
      if (NODE_ENV !== "production" && allowedOrigins.length === 0) {
        return callback(null, true);
      }
      return callback(new Error("Origin is not allowed by CORS."));
    },
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    maxAge: 600,
  }),
);
app.use(express.json({ limit: "100kb" }));
app.use(express.urlencoded({ extended: false, limit: "20kb" }));

app.use(
  rateLimit({
    windowMs: Number.parseInt(process.env.RATE_LIMIT_WINDOW_MS || "900000", 10),
    limit: Number.parseInt(process.env.RATE_LIMIT_MAX || "100", 10),
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: {
      success: false,
      message: "Too many requests. Please try again later.",
    },
  }),
);

app.get("/", (_req, res) => {
  res.status(HTTP_STATUS.OK).json({
    success: true,
    app: APP_NAME,
    message: "NAJAKAT EXPRESS API is running.",
    health: `${API_PREFIX}/health`,
  });
});

app.use(`${API_PREFIX}/auth`, authRoutes);
app.use(`${API_PREFIX}/parcels`, parcelRoutes);
app.use(`${API_PREFIX}/bookings`, bookingRoutes);
app.use(`${API_PREFIX}/owner`, ownerRoutes);
app.use(`${API_PREFIX}/owner-operations`, ownerOperationsRoutes);
app.use(`${API_PREFIX}/seller`, sellerRoutes);
app.use(`${API_PREFIX}/support`, supportRoutes);
app.use(`${API_PREFIX}`, catalogRoutes);
app.use(`${API_PREFIX}`, cartRoutes);
app.use(`${API_PREFIX}`, catalogOrderRoutes);
app.use(`${API_PREFIX}/payments`, paymentRoutes);
app.use(`${API_PREFIX}/wallet`, walletRoutes);
app.use(`${API_PREFIX}`, pickupLocationRoutes);

app.get(`${API_PREFIX}/health`, (_req, res) => {
  res.status(HTTP_STATUS.OK).json({
    success: true,
    app: APP_NAME,
    status: "OK",
    timestamp: new Date().toISOString(),
  });
});

app.use((req, res) => {
  res.status(HTTP_STATUS.NOT_FOUND).json({
    success: false,
    message: "API endpoint not found.",
    path: req.path,
  });
});

// Log only stable error metadata; raw messages can contain SQL, paths, or user data.
export function logApiError(error, environment = NODE_ENV) {
  if (environment !== "test") {
    console.error("[API_ERROR]", error?.name || "Error", error?.type || "unknown");
  }
}

// Keep the error handler after routes and the not-found handler.
app.use((error, _req, res, _next) => {
  if (error.message === "Origin is not allowed by CORS.") {
    return res.status(HTTP_STATUS.FORBIDDEN).json({
      success: false,
      message: "This origin is not allowed.",
    });
  }

  if (error instanceof SyntaxError && error.status === 400 && "body" in error) {
    return res.status(HTTP_STATUS.BAD_REQUEST).json({
      success: false,
      message: "Invalid JSON request body.",
    });
  }

  if (error.type === "entity.too.large" || error.status === HTTP_STATUS.PAYLOAD_TOO_LARGE) {
    return res.status(HTTP_STATUS.PAYLOAD_TOO_LARGE).json({
      success: false,
      message: "Request body is too large. Please reduce the submitted data.",
    });
  }

  logApiError(error);

  return res.status(HTTP_STATUS.INTERNAL_SERVER_ERROR).json({
    success: false,
    message: "Internal server error.",
  });
});

let server;

export function startServer() {
  initializeDatabase();

  server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`${APP_NAME} API listening on port ${PORT}`);
  });

  return server;
}

export async function stopServer() {
  if (server) {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    server = undefined;
  }

  closeDatabase();
}

if (process.env.NODE_ENV !== "test") {
  startServer();
}

export default app;
