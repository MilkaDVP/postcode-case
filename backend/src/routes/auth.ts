import { timingSafeEqual } from "node:crypto";
import { Router } from "express";
import type { Request, RequestHandler, Response } from "express";
import { z } from "zod";
import { env } from "../config/env.js";
import type { Operator } from "../modules/auth/operatorStore.js";
import { repository } from "../repositories/repository.js";
import { AppError } from "../shared/errors/AppError.js";
import { assistantEnabled, operatorSteps } from "../modules/assistant/gigachat.js";

const cookieName = "postcode_session";
const cookieOptions = { httpOnly: true, sameSite: "lax" as const, secure: env.secureSessionCookie, path: "/api" };
const login = z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,40}$/);
const credentials = z.object({ login, password: z.string().min(1).max(128) }).strict();
const registration = credentials.extend({ name: z.string().trim().min(2).max(80), password: z.string().min(10).max(128) });
const assistantCodes = assistantEnabled ? Object.keys(operatorSteps) : [];

function cookie(req: Request) {
  return req.get("cookie")?.match(/(?:^|;\s*)postcode_session=([\w-]{43})(?:;|$)/)?.[1];
}

function openSession(req: Request, res: Response, operator: Operator, status: number) {
  repository.operators.endSession(cookie(req));
  const { token, maxAge, session } = repository.operators.createSession(operator);
  res.cookie(cookieName, token, { ...cookieOptions, maxAge });
  res.status(status).json({ success: true, data: { ...session, demoData: repository.hasTestData(), assistantCodes } });
}

function requireIntent(req: Request): void {
  if (req.get("x-postcode-intent") !== "1" || req.get("sec-fetch-site") === "cross-site") {
    throw new AppError("CSRF_REJECTED", "Обновите страницу и повторите действие.", 403);
  }
}

const makeAttemptLimit = (maximum: number): RequestHandler => {
  const attempts = new Map<string, { count: number; expires: number }>();
  return (req, res, next) => {
    const now = Date.now();
    for (const [key, value] of attempts) {
      if (value.expires <= now) attempts.delete(key);
    }
    const key = req.ip ?? "unknown";
    const entry = attempts.get(key) ?? { count: 0, expires: now + 60_000 };
    if (entry.count >= maximum || (!attempts.has(key) && attempts.size >= 4096)) {
      res.set("Retry-After", String(Math.max(1, Math.ceil((entry.expires - now) / 1000))));
      throw new AppError("TOO_MANY_ATTEMPTS", "Слишком много попыток. Повторите через минуту.", 429);
    }
    entry.count++;
    attempts.set(key, entry);
    next();
  };
};

export const authRouter = Router();
authRouter.use((_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
authRouter.get("/session", (req, res) => {
  const session = repository.operators.getSession(cookie(req));
  res.json({ success: true, data: session ? { ...session, demoData: repository.hasTestData(), assistantCodes } : null });
});
authRouter.post("/register", makeAttemptLimit(10), async (req, res) => {
  requireIntent(req);
  if (!env.allowRegistration) throw new AppError("REGISTRATION_DISABLED", "Регистрация закрыта. Обратитесь к администратору.", 403);
  const parsed = registration.safeParse(req.body);
  if (!parsed.success) throw new AppError("INVALID_REGISTRATION", "Проверьте имя и логин. Длина пароля — от 10 до 128 символов.", 422);
  const { name, login, password } = parsed.data;
  openSession(req, res, await repository.operators.register(name, login, password), 201);
});
authRouter.post("/login", makeAttemptLimit(18), async (req, res) => {
  requireIntent(req);
  const parsed = credentials.safeParse(req.body);
  if (!parsed.success) throw new AppError("BAD_CREDENTIALS", "Проверьте логин и пароль.", 401);
  openSession(req, res, await repository.operators.authenticate(parsed.data.login, parsed.data.password), 200);
});

export const requireOperator: RequestHandler = (req, res, next) => {
  res.set("Cache-Control", "no-store");
  const session = repository.operators.getSession(cookie(req));
  if (!session) throw new AppError("SESSION_REQUIRED", "Войдите снова, чтобы продолжить работу.", 401);
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    requireIntent(req);
    const supplied = Buffer.from(req.get("x-csrf-token") ?? "");
    const expected = Buffer.from(session.csrfToken);
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
      throw new AppError("CSRF_REJECTED", "Обновите страницу и повторите действие.", 403);
    }
  }
  res.locals.operator = session.operator;
  next();
};

authRouter.post("/logout", requireOperator, (req, res) => {
  repository.operators.endSession(cookie(req));
  res.clearCookie(cookieName, cookieOptions);
  res.json({ success: true, data: null });
});
