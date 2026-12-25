import assert from "node:assert/strict";
import { test } from "node:test";
import type { ApiEndpoint, ApiParameter } from "../lib/app-data.ts";
import { bodyNote, followPath, nameFrom, parameter, toParameter, written, type Fields } from "./endpoint.ts";

const id: ApiParameter = {
  name: "id", in: "path", type: "integer", required: true, description: "Which", default: "1", choices: ["1"], schema: { minimum: 1 },
};

test("the automatic name comes from the method and the path", () => {
  assert.equal(nameFrom("GET", "/users/{id}"), "get_users_id");
  assert.equal(nameFrom("DELETE", "//a-b/é/"), "delete_a_b");
  assert.equal(nameFrom("GET", "/" + "a".repeat(80)).length, 64);
});

test("the parameters in braces follow the path", () => {
  const query = parameter(null, "limit");
  let list = followPath([query], "/users/{id}/{part}");
  assert.deepEqual(list.map((p) => [p.name, p.in, p.required]), [["id", "path", true], ["part", "path", true], ["limit", "query", false]]);
  const kept = list[0];
  list = followPath(list, " /users/{id} ");
  assert.deepEqual(list.map((p) => p.name), ["id", "limit"]);
  assert.equal(list[0], kept);
});

test("what the OpenAPI said stays while the type is the same", () => {
  const p = parameter(id);
  assert.deepEqual(toParameter(p), id);
  assert.deepEqual(toParameter({ ...p, type: "string", description: " " }), {
    name: "id", in: "path", type: "string", required: true, description: null, default: null, choices: null, schema: null,
  });
});

test("the whole body keeps its schema while it stays whole", () => {
  const original: ApiEndpoint = {
    name: "add", method: "POST", path: "/a", description: null, parameters: [], body: "json", body_schema: { type: "object" }, body_required: true,
  };
  const fields: Fields = { name: " add ", method: "POST", path: "/a ", description: "", parameters: [parameter(null)], body: "json", bodyRequired: true };
  assert.deepEqual(written(fields, original), original);
  const field = parameter(null, "title", "body");
  assert.equal(written({ ...fields, parameters: [field] }, original).body_schema, null);
  assert.equal(written({ ...fields, body: "" }, original).body_required, false);
  assert.equal(written(fields, null).body_schema, null);
  assert.equal(bodyNote(null, [field]), "Parameters “in body” need a body");
  assert.equal(bodyNote("json", []), "No fields: agents pass the whole JSON with --body");
  assert.equal(bodyNote("form", []), "Fields: the parameters in body");
});
