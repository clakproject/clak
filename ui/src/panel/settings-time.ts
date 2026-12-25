/// The time today, otherwise the date and time. A backup may be years old.
export function when(seconds: number, backup = false): string {
  const d = new Date(seconds * 1000);
  const time = { hour: "2-digit", minute: "2-digit" } as const;
  if (d.toDateString() === new Date().toDateString()) {
    return (backup ? "today at " : "") + d.toLocaleTimeString([], time);
  }
  return d.toLocaleString([], { day: "numeric", month: "short", year: backup ? "numeric" : undefined, ...time });
}
