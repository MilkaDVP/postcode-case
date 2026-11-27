import { Router } from "express";

export const healthRouter = Router();

healthRouter.get("/", (_req, res) => {
  res.json({
    success: true,
    data: {
      status: "ok",
      service: "deadline-radar-backend",
      timestamp: new Date().toISOString(),
    },
  });
});
