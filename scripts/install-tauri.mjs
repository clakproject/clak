// Checks and Release use the same Tauri CLI on each runner. Keep it outside the Rust cache.
import { execFileSync } from "node:child_process";
import { appendFileSync, chmodSync, mkdirSync, mkdtempSync, renameSync } from "node:fs";
import { delimiter, join } from "node:path";

const version = "2.12.3";
const host = execFileSync("rustc", ["-vV"], { encoding: "utf8" }).match(/^host: (.+)$/m)[1].trim();
const dir = mkdtempSync(join(process.env.RUNNER_TEMP, "tauri-cli-"));
const options = { cwd: dir, stdio: "inherit" };
execFileSync("gh", [
  "release", "download", `tauri-cli-v${version}`, "--repo", "tauri-apps/tauri",
  "--pattern", `cargo-tauri-${host}.zip`, "--output", "tauri.zip",
], options);
delete process.env.GH_TOKEN;

const windows = process.platform === "win32";
if (windows) {
  execFileSync("pwsh", [
    "-NoProfile", "-NonInteractive", "-Command",
    "Expand-Archive -LiteralPath tauri.zip -DestinationPath . -ErrorAction Stop",
  ], options);
} else {
  execFileSync("unzip", ["-q", "tauri.zip", "cargo-tauri"], options);
  chmodSync(join(dir, "cargo-tauri"), 0o755);
}

const bin = join(dir, "bin");
const exe = windows ? "cargo-tauri.exe" : "cargo-tauri";
mkdirSync(bin);
renameSync(join(dir, exe), join(bin, exe));
process.env.PATH = bin + delimiter + process.env.PATH;
const installed = execFileSync("cargo", ["tauri", "--version"], { encoding: "utf8" }).trim();
if (installed !== `tauri-cli ${version}`) throw new Error(`Expected tauri-cli ${version}, got ${installed}`);
console.log(installed);
appendFileSync(process.env.GITHUB_PATH, bin + "\n");
