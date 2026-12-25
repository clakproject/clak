// An endpoint while it is being written, and what is sent back of it.
import type { ApiEndpoint, ApiParameter, ParameterPlace, ParameterType } from "../lib/app-data.ts";

/// A parameter in the dialog; `orig` is what was there, with the OpenAPI schema.
export interface Parameter {
  /// Stays with the row while it is written.
  key: number;
  orig: ApiParameter | null;
  name: string;
  in: ParameterPlace;
  type: ParameterType;
  required: boolean;
  description: string;
}

let last = 0;

export function parameter(orig: ApiParameter | null, name = "", place: ParameterPlace = "query"): Parameter {
  return {
    key: ++last,
    orig,
    name: orig ? orig.name : name,
    in: orig ? orig.in : place,
    type: orig ? orig.type : "string",
    required: orig ? !!orig.required : place === "path",
    description: orig ? orig.description || "" : "",
  };
}

/// The automatic name (ApiEndpoint::name_from): GET /users/{id} → get_users_id.
export function nameFrom(method: string, path: string): string {
  const parts = [method.toLowerCase()];
  for (const part of path.split("/").filter(Boolean)) {
    const mapped = [...part].map((c) => (/^[A-Za-z0-9]$/.test(c) ? c.toLowerCase() : "_".repeat(c.length))).join("");
    const trimmed = mapped.replace(/^_+|_+$/g, "");
    if (trimmed) parts.push(trimmed);
  }
  let name = parts.join("_").replace(/_{2,}/g, "_");
  if (name.length > 64) name = name.slice(0, 64).replace(/_+$/, "");
  return name;
}

/// The parameters in braces follow the path: they appear and disappear with it.
export function followPath(parameters: Parameter[], path: string): Parameter[] {
  const names = [...path.trim().matchAll(/\{([^{}]+)\}/g)].map((m) => m[1]!);
  const next = parameters.filter((p) => p.in !== "path" || names.includes(p.name.trim()));
  for (const name of names) {
    if (next.some((p) => p.in === "path" && p.name.trim() === name)) continue;
    next.splice(next.filter((p) => p.in === "path").length, 0, parameter(null, name, "path"));
  }
  return next;
}

/// The OpenAPI schema counts while the type is the same: a new type makes a simple one.
export function toParameter(p: Parameter): ApiParameter {
  const name = p.name.trim();
  const description = p.description.trim() || null;
  const required = p.required || p.in === "path";
  return p.orig && p.orig.type === p.type
    ? { ...p.orig, name, in: p.in, required, description }
    : { name, in: p.in, type: p.type, required, description, default: null, choices: null, schema: null };
}

/// The whole body, without fields, is what `--body` takes.
export const wholeBody = (body: string | null, parameters: { in: string }[]): boolean =>
  body === "json" && !parameters.some((p) => p.in === "body");

/// The fields of the dialog, as they are.
export interface Fields {
  name: string;
  method: string;
  path: string;
  description: string;
  parameters: Parameter[];
  body: "" | "json" | "form";
  bodyRequired: boolean;
}

export function written(fields: Fields, original: ApiEndpoint | null): ApiEndpoint {
  const parameters = fields.parameters.filter((p) => p.name.trim()).map(toParameter);
  const body = fields.body || null;
  // The schema of the whole body counts while the body is the same.
  const kept = wholeBody(body, parameters) && !!original && wholeBody(original.body, original.parameters || []);
  return {
    name: fields.name.trim(),
    method: fields.method,
    path: fields.path.trim(),
    description: fields.description.trim() || null,
    parameters,
    body,
    body_schema: (kept && original.body_schema) || null,
    body_required: body !== null && fields.bodyRequired,
  };
}

export function bodyNote(body: string | null, parameters: { in: string }[]): string {
  if (body === null) return parameters.some((p) => p.in === "body") ? "Parameters “in body” need a body" : "";
  return wholeBody(body, parameters) ? "No fields: agents pass the whole JSON with --body" : "Fields: the parameters in body";
}
