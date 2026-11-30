import { Router } from "express";
import { z } from "zod";
import { assistantEnabled, operatorSteps, recommendNextStep } from "../modules/assistant/gigachat.js";
import type { OperatorStep } from "../modules/assistant/gigachat.js";
import { AppError } from "../shared/errors/AppError.js";

const stepCodes = Object.keys(operatorSteps) as [OperatorStep, ...OperatorStep[]];
const requestSchema = z.object({ codes: z.array(z.enum(stepCodes)).min(1).max(stepCodes.length) }).strict();

export const assistantRouter = Router();

assistantRouter.post("/next-step", async (req, res) => {
  if (!assistantEnabled) throw new AppError("ASSISTANT_DISABLED", "Помощник не настроен.", 503);
  const input = requestSchema.safeParse(req.body);
  if (!input.success) throw new AppError("INVALID_ASSISTANT_REQUEST", "Выберите замечания из проверки отправления.", 422);

  let code: OperatorStep;
  try {
    code = await recommendNextStep(input.data.codes);
  } catch {
    throw new AppError("ASSISTANT_UNAVAILABLE", "Помощник недоступен. Используйте подсказки проверки.", 503);
  }
  res.json({ success: true, data: { code, text: operatorSteps[code] } });
});
