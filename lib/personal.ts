import { z } from "zod";

export const personalProviders = [
  "Gemini",
  "Groq",
  "OpenRouter",
  "Nebius",
] as const;
export const personalSchema = z
  .object({
    provider: z.enum(personalProviders),
    key: z
      .string()
      .trim()
      .regex(/^[!-~]{12,512}$/),
    model: z
      .string()
      .trim()
      .regex(/^[a-zA-Z0-9][a-zA-Z0-9_./:-]{0,127}$/),
  })
  .strict();
export type Personal = z.infer<typeof personalSchema>;
export const personalName = (p: Personal) => "My " + p.provider;
export const personalModels = {
  Gemini: "gemini-3.1-flash-lite",
  Groq: "openai/gpt-oss-120b",
  OpenRouter: "openrouter/free",
  Nebius: "",
};
export function personalIssue(p: Personal) {
  if (!personalSchema.safeParse(p).success)
    return "Enter a valid model ID and API key.";
  if (
    p.provider === "OpenRouter" &&
    !/^(openrouter\/free|[\w.-]+\/[\w.-]+:free)$/.test(p.model)
  )
    return "Use openrouter/free or a model ending in :free.";
  return "";
}
