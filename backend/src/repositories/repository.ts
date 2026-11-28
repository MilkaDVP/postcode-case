import { env } from "../config/env.js";
import { SqliteRepository } from "./sqliteRepository.js";

export const repository = new SqliteRepository(env.databaseFile, env.schemaFile);
