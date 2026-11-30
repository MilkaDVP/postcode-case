import { AppError } from "./shared/errors/AppError.js";
import { addWorkbookShipments, replaceReferences } from "./repositories/referenceSeed.js";
import fs from "node:fs";
import path from "node:path";
import { env } from "./config/env.js";
import { SqliteRepository } from "./repositories/sqliteRepository.js";
import type { DatabaseSnapshot } from "./repositories/database.types.js";

const seedPath = path.resolve(process.cwd(), "./data/seed.json");
if (!fs.existsSync(seedPath)) {
  throw new Error(`Seed file not found: ${seedPath}`);
}

const seed = JSON.parse(fs.readFileSync(seedPath, "utf8")) as DatabaseSnapshot;
const repository = new SqliteRepository(env.databaseFile, env.schemaFile);
try {
  addWorkbookShipments(seed);
  repository.write(seed, replaceReferences);
  if (process.env.DEMO_ACCOUNT === "1") {
    try {
      await repository.operators.register("Демо-оператор", "demo", "PostcodeDemo2026!");
    } catch (error) {
      if (!(error instanceof AppError) || error.code !== "LOGIN_TAKEN") throw error;
    }
  }
  console.log(`Seed data loaded into ${env.databaseFile}`);
} finally {
  repository.close();
}
