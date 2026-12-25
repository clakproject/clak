// How things are called and told apart by name: counts, runtimes, an agent's initials, the
// automatic name for the command line.

export const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/// A path's last part.
export const file = (path: string | null | undefined): string => String(path ?? "").split(/[\\/]/).pop()!;

const RUNTIMES: [RegExp, string][] = [
  [/^javaw?$/, "Java"], [/^pythonw?[\d.]*$|^pyw?$/, "Python"], [/^node$/, "Node.js"], [/^bun$/, "Bun"],
  [/^deno$/, "Deno"], [/^dotnet$/, ".NET"], [/^rubyw?$/, "Ruby"], [/^perl$/, "Perl"], [/^pwsh$|^powershell$/, "PowerShell"],
  [/^[wc]script$/, "Windows Script Host"], [/^osascript$/, "AppleScript"], [/^electron$/, "Electron"],
];

/// The runtime a program runs in, when its executable is one (`javaw.exe`, `python.exe`…): the
/// signature is the runtime's, not the program's.
export function runtime(exe: string | null | undefined): string | null {
  const name = file(exe).toLowerCase().replace(/\.exe$/, "");
  return RUNTIMES.find(([pattern]) => pattern.test(name))?.[1] ?? null;
}

const HUES = 7; // .hue-1 … .hue-7 in clak.css

/// In place of an icon: up to two letters of the name ("Claude Code" is CC, "Codex" is Co) and
/// a color that is always the same for that name, so that two agents side by side don't look
/// alike. White reads on all of them.
export function initials(name: string): { letters: string; hue: number } {
  const text = name.trim();
  let sum = 0;
  for (const c of text.toLowerCase()) sum = (sum * 41 + c.codePointAt(0)!) % 9973;
  const [one = [], two] = (text.match(/[\p{L}\p{N}]+/gu) ?? ["?"]).map((word) => [...word]);
  const second = two ? two[0]!.toUpperCase() : one[1] ?? "";
  return { letters: one[0]!.toUpperCase() + second, hue: (sum % HUES) + 1 };
}

const RESERVED = ["list", "status", "help", "version", "settings"];

/// The automatic name for the command line, as the hub makes it (cli_names.rs): "Notion (work)"
/// is "notion-work".
export function cliFrom(name: string): string {
  let slug = name.normalize("NFD").replace(/\p{Mn}/gu, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  if (slug.length > 24) slug = slug.slice(0, 24).replace(/-+$/, "");
  if (slug.length === 0 || RESERVED.includes(slug)) slug = `app-${slug}`.replace(/-+$/, "");
  return slug;
}
