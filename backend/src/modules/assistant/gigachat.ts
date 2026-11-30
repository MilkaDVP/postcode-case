import { randomUUID } from "node:crypto";
import { z } from "zod";

export const assistantEnabled = Boolean(process.env.GIGACHAT_AUTH_KEY?.trim());

export const operatorSteps = {
  RETURN_GROUND_UNCONFIRMED: "Сверьте основание возврата с утверждённым справочником. Пока основание не подтверждено, оставьте отправление на проверке.",
  MISSING_RETURN_REASON: "Откройте «Исправить реквизиты» и внесите причину возврата из подтверждающей операции.",
  MISSING_STORAGE_EXPIRY: "Уточните дату окончания хранения и внесите её в карточку отправления.",
  INVALID_STORAGE_EXPIRY: "Сверьте дату окончания хранения и исправьте её в карточке отправления.",
  MISSING_FORWARDING_DESTINATION: "Уточните новый индекс или страну назначения и внесите их в карточку.",
  ROUTE_AMBIGUOUS: "Сверьте план направлений с ответственным за маршрутизацию.",
  ROUTE_NOT_FOUND: "Сверьте индекс и направление с планом пересылки. При корректных реквизитах уточните план направлений.",
  CONTAINER_WEIGHT_EXCEEDED: "Проверьте массу отправления и наличие подходящей модели тары с достаточным пределом массы.",
} as const;

export type OperatorStep = keyof typeof operatorSteps;

const tokenSchema = z.object({ access_token: z.string().min(1), expires_at: z.number() });
const completionSchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1),
});
let token: { value: string; expiresAt: number } | undefined;
let refreshing: Promise<string> | undefined;
const recommendations = new Map<string, Promise<OperatorStep>>();

async function getToken() {
  if (token && token.expiresAt > Date.now() + 60_000) return token.value;
  refreshing ??= (async () => {
    const response = await fetch("https://ngw.devices.sberbank.ru:9443/api/v2/oauth", {
      method: "POST",
      headers: {
        Authorization: `Basic ${process.env.GIGACHAT_AUTH_KEY?.trim()}`,
        "Content-Type": "application/x-www-form-urlencoded",
        RqUID: randomUUID(),
      },
      body: new URLSearchParams({ scope: process.env.GIGACHAT_SCOPE?.trim() || "GIGACHAT_API_PERS" }),
      redirect: "error",
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) throw new Error("GigaChat authorization failed");
    const result = tokenSchema.parse(await response.json());
    const expiresAt = result.expires_at < 1e12 ? result.expires_at * 1000 : result.expires_at;
    token = { value: result.access_token, expiresAt };
    return token.value;
  })().finally(() => { refreshing = undefined; });
  return refreshing;
}

async function recommend(codes: OperatorStep[]): Promise<OperatorStep> {
  const response = await fetch("https://api.giga.chat/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${await getToken()}`,
    },
    body: JSON.stringify({
      model: process.env.GIGACHAT_MODEL?.trim() || "GigaChat-3-Lightning",
      temperature: 0.1,
      max_tokens: 80,
      messages: [
        { role: "system", content: "Выбери один приоритетный следующий шаг оператора. Приоритет у исправления отсутствующих полей, затем уточнение правил. Допуск здесь всегда остаётся на серверной проверке. Ответь только одним из переданных кодов." },
        { role: "user", content: codes.map(code => `${code}: ${operatorSteps[code]}`).join("\n") },
      ],
    }),
    redirect: "error",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    if (response.status === 401) token = undefined;
    throw new Error("GigaChat completion failed");
  }
  const result = completionSchema.parse(await response.json());
  const choice = result.choices[0]!.message.content.trim() as OperatorStep;
  if (!codes.includes(choice)) throw new Error("Unknown recommendation");
  return choice;
}

export function recommendNextStep(codes: OperatorStep[]) {
  const choices = [...new Set(codes)].sort();
  const key = choices.join(",");
  const existing = recommendations.get(key);
  if (existing) return existing;
  const pending = recommend(choices).catch(error => {
    recommendations.delete(key);
    throw error;
  });
  recommendations.set(key, pending);
  return pending;
}
