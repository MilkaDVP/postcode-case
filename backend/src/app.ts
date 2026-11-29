import { repository } from "./repositories/repository.js";
import express from "express";
import cors from "cors";
import { healthRouter } from "./routes/health.js";
import { routingRouter } from "./routes/routing.js";
import { shipmentsRouter } from "./routes/shipments.js";
import { documentsRouter } from "./routes/documents.js";
import { containersRouter } from "./routes/containers.js";
import { errorHandler, notFoundHandler } from "./shared/middleware/errors.js";

export function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: "1mb" }));

  app.use("/api/health", healthRouter);
  app.use("/api/routing", routingRouter);
  app.use("/api/shipments", shipmentsRouter);
  app.use("/api/containers", containersRouter);

  app.use("/api/documents", documentsRouter);

  app.get("/api/history", (req, res) => {
    const query = typeof req.query.q === "string" ? req.query.q.trim() : "";
    res.json({ success: true, data: repository.searchHistory(query) });
  });

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
