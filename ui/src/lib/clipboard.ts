/// Copies to the clipboard; false when the system doesn't let it.
export async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Through a hidden field, which takes the focus for a moment: then back where it was.
    const was = document.activeElement;
    const area = document.createElement("textarea");
    area.className = "unseen";
    area.value = text;
    document.body.append(area);
    area.select();
    const done = document.execCommand("copy");
    area.remove();
    if (was instanceof HTMLElement) was.focus({ preventScroll: true });
    return done;
  }
}
