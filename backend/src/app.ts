import express from "express";
import cors from "cors";
import { healthRouter } from "./routes/health.js";
import { shipmentsRouter } from "./routes/shipments.js";
import { errorHandler, notFoundHandler } from "./shared/middleware/errors.js";

export function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: "1mb" }));

  app.use("/api/health", healthRouter);
  app.use("/api/shipments", shipmentsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
