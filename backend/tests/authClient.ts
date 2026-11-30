import assert from "node:assert/strict";

export async function registerOperator(base: string, login: string, name = login) {
  const response = await globalThis.fetch(base + "/auth/register", {
    method: "POST",
    headers: { "content-type": "application/json", "x-postcode-intent": "1" },
    body: JSON.stringify({ login, name, password: "ExamplePassword2026!" }),
  });
  assert.equal(response.status, 201);
  const cookie = response.headers.get("set-cookie")!.split(";")[0]!;
  const { data } = await response.json() as { data: { csrfToken: string; operator: { id: string; name: string } } };
  return {
    ...data, cookie,
    fetch(url: string, init?: RequestInit): Promise<Response> {
      const headers = new Headers(init?.headers);
      headers.set("cookie", cookie);
      headers.set("x-postcode-intent", "1");
      headers.set("x-csrf-token", data.csrfToken);
      return globalThis.fetch(url, { ...init, headers });
    },
  };
}
