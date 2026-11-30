import type { NextFunction, Request, Response } from "express";
import { AppError } from "../errors/AppError.js";

export function notFoundHandler(req: Request, res: Response) {
  res.status(404).json({
    success: false,
    error: { code: "ROUTE_NOT_FOUND", message: `Маршрут не найден: ${req.method} ${req.originalUrl}` },
  });
}

export function errorHandler(error: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (error instanceof AppError) {
    res.status(error.status).json({
      success: false,
      error: { code: error.code, message: error.message, details: error.details },
    });
    return;
  }

  if (error instanceof Error && "type" in error) {
    if (error.type === "entity.parse.failed" || error.type === "entity.too.large") {
      const oversized = error.type === "entity.too.large";
      res.status(oversized ? 413 : 400).json({
        success: false,
        error: {
          code: oversized ? "PAYLOAD_TOO_LARGE" : "INVALID_JSON",
          message: oversized ? "Размер запроса превышает 1 МБ" : "Некорректный JSON",
        },
      });
      return;
    }
  }

  console.error(error);
  res.status(500).json({
    success: false,
    error: { code: "INTERNAL_ERROR", message: "Внутренняя ошибка сервера" },
  });
}

