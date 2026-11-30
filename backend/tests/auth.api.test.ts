import assert from "node:assert/strict";
import test from "node:test";
import type { AddressInfo } from "node:net";
import { registerOperator } from "./authClient.js";

test("registration, session and CSRF protection use server-managed credentials", async () => {
  process.env.DATABASE_FILE = ":memory:";
  const { createApp } = await import("../src/app.js");
  const server = createApp().listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  const json = { "content-type": "application/json", "x-postcode-intent": "1" };
  const sessionStatus = async (cookie: string) => {
    const response = await fetch(base + "/auth/session", { headers: { cookie } });
    return (await response.json()).data;
  };
  try {
    for (const path of ["/shipments/80001234567893", "/documents", "/history"]) {
      assert.equal((await fetch(base + path)).status, 401);
    }
    assert.equal((await fetch(base + "/dispatch", { method: "POST", headers: json, body: "{}" })).status, 401);
    const operator = await registerOperator(base, "operator", "Оператор");
    assert.equal((await sessionStatus(operator.cookie)).operator.id, operator.operator.id);
    const duplicate = await fetch(base + "/auth/register", {
      method: "POST", headers: json,
      body: JSON.stringify({ name: "Второй", login: "OPERATOR", password: "ExamplePassword2026!" }),
    });
    assert.equal(duplicate.status, 409);
    const bad = await fetch(base + "/auth/login", { method: "POST", headers: json, body: '{"login":"operator","password":"incorrect"}' });
    assert.equal(bad.status, 401);
    const unauthorized = await fetch(base + "/auth/logout", { method: "POST", headers: { ...json, cookie: operator.cookie } });
    assert.equal(unauthorized.status, 403);
    assert.equal((await operator.fetch(base + "/auth/logout", {
      method: "POST", headers: { "Sec-Fetch-Site": "cross-site" },
    })).status, 403);
    const loggedIn = await fetch(base + "/auth/login", {
      method: "POST", headers: { ...json, cookie: operator.cookie },
      body: '{"login":"operator","password":"ExamplePassword2026!"}',
    });
    assert.equal(loggedIn.status, 200);
    const newCookie = loggedIn.headers.get("set-cookie")!;
    assert.match(newCookie, /HttpOnly/i);
    assert.match(newCookie, /SameSite=Lax/i);
    assert.equal(await sessionStatus(operator.cookie), null);
    const { data } = await loggedIn.json();
    const active = newCookie.split(";")[0]!;
    assert.equal((await sessionStatus(active)).operator.id, operator.operator.id);
    const logout = await fetch(base + "/auth/logout", {
      method: "POST", headers: { ...json, cookie: active, "x-csrf-token": data.csrfToken },
    });
    assert.equal(logout.status, 200);
    assert.equal(await sessionStatus(active), null);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
