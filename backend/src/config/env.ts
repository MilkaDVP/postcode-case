import "dotenv/config";

function positiveInteger(value: string | undefined, fallback: number): number {
  if (value === undefined || value.trim() === "") return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new Error(`Invalid PORT value: ${value}`);
  }
  return parsed;
}

export const env = {
  secureSessionCookie: process.env.SESSION_COOKIE_SECURE === "1",
  allowRegistration: process.env.ALLOW_REGISTRATION !== "0",
  port: positiveInteger(process.env.PORT, 3000),
  host: process.env.HOST?.trim() || "127.0.0.1",
  databaseFile: process.env.DATABASE_FILE?.trim() || "./data/runtime/database.sqlite",
  schemaFile: process.env.SCHEMA_FILE?.trim() || "./database/schema.sql",
};

