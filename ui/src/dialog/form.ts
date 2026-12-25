/// What a one-line field keeps of a text: a field drops the line breaks, and what is sent is
/// what the field holds. For every value that comes from outside into one.
export const oneLine = (text: string): string => text.replace(/[\r\n]/g, "");

/// Enter in a field presses the default button (not on a checkbox).
export const submits = (e: KeyboardEvent): boolean =>
  e.key === "Enter" && e.target instanceof HTMLInputElement && e.target.type !== "checkbox";
