import { failed } from "../lib/describe.ts";
import type { Outcome } from "../lib/hub-data.ts";

export const toneOf = (outcome: Outcome) => failed(outcome) ? "err" : outcome === "ok" ? "ok" : "warn";

/// Pretty print only objects and lists: a number or a quoted string stays as it was sent.
function asJson(text: string): string | null {
  const trimmed = text.trim();
  if (!/^[[{]/.test(trimmed)) return null;
  try {
    return JSON.stringify(JSON.parse(trimmed), null, 2);
  } catch {
    return null;
  }
}

export function argument(value: unknown) {
  if (typeof value === "string") {
    const json = asJson(value);
    const block = !!json || value.includes("\n") || value.length > 80;
    return { text: json ?? value, block, mono: block };
  }
  const block = value !== null && typeof value === "object";
  return { text: block ? JSON.stringify(value, null, 2) : String(value), block, mono: true };
}

export const contents = (content: unknown): unknown[] => Array.isArray(content) ? content : content == null ? [] : [content];

/// Text (sometimes JSON), a description of media, or the whole item if it has another shape.
export function payload(item: unknown): { media: true; text: string } | { media: false; text: string; mono: boolean } {
  if (typeof item === "object" && item && "type" in item) {
    if (item.type === "text" && "text" in item) item = item.text;
    else if (item.type === "image" || item.type === "audio") {
      const mime = "mimeType" in item && item.mimeType || "unknown type";
      const size = "data" in item && item.data || "";
      return { media: true, text: `${item.type === "image" ? "Image" : "Audio"} · ${mime} · ${size}` };
    }
  }
  if (typeof item === "string") {
    const json = asJson(item);
    return { media: false, text: json ?? item, mono: !!json };
  }
  return { media: false, text: JSON.stringify(item, null, 2), mono: true };
}
