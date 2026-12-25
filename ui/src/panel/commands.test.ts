import assert from "node:assert/strict";
import { test } from "node:test";
import type { KeptCommand } from "../lib/hub-data.ts";
import { approvalFor, commandChoice, CommandOrder, effective, toApprove, toReview } from "./commands.ts";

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
  assert.deepEqual(approvalFor("app", list.filter(toReview)), {
    type: "approve_all", key: "app", commands: [{ name: "read", digest: "read1" }, { name: "write", digest: "updated" }],
  });
  assert.deepEqual(toApprove(list, "all").map((c) => c.name), ["read", "write", "ask"]);
  assert.deepEqual(toApprove(list, "read-only").map((c) => c.name), ["read", "ask"]);
});

test("an approval belongs to the names and digests shown when the press began", () => {
  const a = command("a", "new");
  const b = command("b", "ask");
  const approval = (list: KeptCommand[]) => approvalFor("app", list);
  const shown = approval([a, b]);
  assert.deepEqual(approval([{ ...a }, { ...b, first_seen: 100 }]), shown);
  assert.notDeepEqual(approvalFor("other", [a, b]), shown);
  assert.notDeepEqual(approval([{ ...a, digest: "a2" }, b]), shown);
  assert.notDeepEqual(approval([a, { ...b, name: "c" }]), shown);
  assert.notDeepEqual(approval([a]), shown);
  assert.notDeepEqual(approval([a, b, command("c", "new")]), shown);
  assert.notDeepEqual(approval([a, { ...b, digest: null }]), shown);
});

test("the same command can offer a different choice after a state change", () => {
  const approved = command("a", "approved");
  const off = command("a", "off");
  const ask = commandChoice("app", approved, "ask", false);
  assert.equal(ask.settle, 0);
  const enable = commandChoice("app", off, "ask", false);
  assert.notDeepEqual(ask.is, enable.is);
  assert.equal(enable.settle, undefined);
  const approve = (c: KeptCommand) => commandChoice("app", c, "approved", false).is;
  assert.notDeepEqual(approve(approved), approve(off));
  assert.notDeepEqual(approve(command("a", "new")), approve(command("a", "changed")));
  assert.notDeepEqual(approve(off), approve({ ...off, digest: "a2" }));
  assert.deepEqual(approve(off), approve({ ...off, first_seen: 100 }));
});

test("while the list is stale only Disabled still works, even across a new definition", () => {
  const a = command("a", "approved");
  const disable = commandChoice("app", a, "off", false);
  assert.equal(disable.settle, 0);
  assert.deepEqual(commandChoice("app", { ...a, digest: "a2" }, "off", true), disable);
  assert.equal(commandChoice("app", a, "approved", true).works, false);
  assert.equal(commandChoice("app", a, "ask", true).works, false);
});
