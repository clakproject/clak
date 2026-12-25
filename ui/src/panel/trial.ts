import type { Parameter } from "../lib/describe.ts";
import { contents } from "./calls.ts";

/// Empty optional fields are omitted. An enum with no explicit type can contain JSON values.
export function tryArguments(parameters: Parameter[], values: Map<string, string>): Record<string, unknown> {
  const args: Record<string, unknown> = Object.create(null);
  for (const p of parameters) {
    const raw = values.get(p.name)?.trim() ?? "";
    if (!raw) {
      if (p.required) throw new Error(`${p.name} is required.`);
    } else if (p.type === "integer" || p.type === "number") {
      const n = Number(raw);
      if (!Number.isFinite(n)) throw new Error(`${p.name} isn't a number.`);
      args[p.name] = n;
    } else if (p.type === "boolean") {
      args[p.name] = raw === "true";
    } else if (p.type === "object" || p.type === "array" || (p.choices.length && /^[\[{0-9tfn-]/.test(raw) && p.type !== "string")) {
      try { args[p.name] = JSON.parse(raw); } catch { throw new Error(`${p.name} isn't valid JSON.`); }
    } else {
      args[p.name] = raw;
    }
  }
  return args;
}

export const trialOutput = (content: unknown) => contents(content)
  .map((c) => (c && typeof c === "object" && "type" in c && c.type === "text" && "text" in c ? c.text : JSON.stringify(c, null, 2)))
  .join("\n\n");
