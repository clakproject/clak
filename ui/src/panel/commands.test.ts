import assert from "node:assert/strict";
import { test } from "node:test";
import type { KeptCommand } from "../lib/hub-data.ts";
import { approvalFor, CommandOrder, effective, toApprove, toReview } from "./commands.ts";

const command = (name: string, status: KeptCommand["status"], more: Partial<KeptCommand> = {}): KeptCommand => ({
  name, digest: name + "1", status, state: "ask", description: null, input_schema: {}, effect: "read-only", approved: null,
  changes: [], first_seen: 1, missing_since: null, ...more,
});

test("a review keeps its order as commands change, go missing or arrive", () => {
  const page = new CommandOrder();
  const names = (list: KeptCommand[]) => page.ordered(list).map((c) => c.name);
  const a = command("a", "approved");
  const b = command("b", "changed");
  const c = command("c", "off", { missing_since: 1 });
  const d = command("d", "new");
  assert.deepEqual(names([a, b, c, d]), ["b", "d", "a", "c"]);
  assert.deepEqual(names([c, d, { ...b, status: "approved" }, command("e", "new")]), ["b", "d", "c", "e"]);
  assert.deepEqual(names([c, b, a]), ["b", "a", "c"]);
});

test("after an empty first reply, arrivals keep the program's order", () => {
  const page = new CommandOrder();
  assert.deepEqual(page.ordered([]), []);
  const arrivals = [command("a", "approved"), command("b", "new")];
  assert.deepEqual(page.ordered(arrivals), arrivals);
});

test("approval groups exclude disabled commands and send the versions on screen", () => {
  const list = [command("off", "off"), command("read", "new"), command("always", "approved"),
    command("write", "changed", { state: "approved", effect: "destructive", digest: "updated" }), command("ask", "ask")];
  assert.deepEqual(list.map(effective), ["off", "ask", "approved", "ask", "ask"]);
  assert.deepEqual(approvalFor(list.filter(toReview)).commands, [{ name: "read", digest: "read1" }, { name: "write", digest: "updated" }]);
  assert.deepEqual(toApprove(list, "all").map((c) => c.name), ["read", "write", "ask"]);
  assert.deepEqual(toApprove(list, "read-only").map((c) => c.name), ["read", "ask"]);
});

test("an approval belongs to the names and digests shown when the press began", () => {
  const a = command("a", "new");
  const b = command("b", "ask");
  const shown = approvalFor([a, b]);
  const version = (list: KeptCommand[]) => approvalFor(list).version;
  assert.equal(version([{ ...a }, { ...b, first_seen: 100 }]), shown.version);
  assert.notEqual(version([{ ...a, digest: "a2" }, b]), shown.version);
  assert.notEqual(version([a, { ...b, name: "c" }]), shown.version);
  assert.notEqual(version([a]), shown.version);
  assert.notEqual(version([a, b, command("c", "new")]), shown.version);
  assert.notEqual(version([a, { ...b, digest: null }]), shown.version);
});
