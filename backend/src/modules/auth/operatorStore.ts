import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { AppError } from "../../shared/errors/AppError.js";

export type Operator = { id: string; login: string; name: string };
type OperatorRecord = Operator & { passwordHash: string };
export type Session = { operator: Operator; csrfToken: string };
const sessionDuration = 8 * 60 * 60 * 1000;
const scryptOptions = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };

function digest(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 64, scryptOptions, (error, key) => error ? reject(error) : resolve(key));
  });
}

const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");

export class OperatorStore {
  constructor(private readonly database: DatabaseSync) {}

  async register(name: string, login: string, password: string): Promise<Operator> {
    const salt = randomBytes(16).toString("hex");
    const hash = (await digest(password, salt)).toString("hex");
    const id = randomUUID();
    const result = this.database.prepare(
      "INSERT INTO operators (id, login, name, passwordHash) VALUES (?, ?, ?, ?) ON CONFLICT(login) DO NOTHING",
    ).run(id, login, name, salt + ":" + hash);
    if (!result.changes) throw new AppError("LOGIN_TAKEN", "Этот логин уже занят. Введите другой или войдите.", 409);
    return { id, login, name };
  }

  async authenticate(login: string, password: string): Promise<Operator> {
    const record = this.database.prepare("SELECT * FROM operators WHERE login = ?").get(login) as OperatorRecord | undefined;
    const [salt, expected] = record?.passwordHash.split(":") ?? ["0".repeat(32), "0".repeat(128)];
    const actual = await digest(password, salt!);
    if (!timingSafeEqual(actual, Buffer.from(expected!, "hex")) || !record) {
      throw new AppError("BAD_CREDENTIALS", "Проверьте логин и пароль.", 401);
    }
    return { id: record.id, login: record.login, name: record.name };
  }

  createSession(operator: Operator) {
    const token = randomBytes(32).toString("base64url");
    const csrfToken = randomBytes(32).toString("base64url");
    const now = Date.now();
    this.database.prepare("DELETE FROM operator_sessions WHERE expiresAt <= ?").run(now);
    this.database.prepare("INSERT INTO operator_sessions VALUES (?, ?, ?, ?)")
      .run(tokenHash(token), operator.id, csrfToken, now + sessionDuration);
    return { token, maxAge: sessionDuration, session: { operator, csrfToken } };
  }

  getSession(token: string | undefined): Session | null {
    if (!token) return null;
    const row = this.database.prepare(`SELECT o.id, o.login, o.name, s.csrfToken
      FROM operator_sessions s JOIN operators o ON o.id = s.operatorId
      WHERE s.tokenHash = ? AND s.expiresAt > ?`).get(tokenHash(token), Date.now()) as (Operator & { csrfToken: string }) | undefined;
    if (!row) return null;
    return { operator: { id: row.id, login: row.login, name: row.name }, csrfToken: row.csrfToken };
  }

  getOperatorName(id: string | null): string | null {
    if (!id) return null;
    const operator = this.database.prepare("SELECT name FROM operators WHERE id = ?").get(id) as { name: string } | undefined;
    return operator?.name ?? null;
  }

  endSession(token: string | undefined): void {
    if (token) this.database.prepare("DELETE FROM operator_sessions WHERE tokenHash = ?").run(tokenHash(token));
  }
}
