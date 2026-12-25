// What comes or moves on its own under the pointer: a card that takes the place of the one just
// answered would get the second click of a double click. For a moment it isn't ready.
import type { Attachment } from "svelte/attachments";

export class Place {
  moving = $state(true);

  /// `{@attach place.watch}`, on what must have been where it is for `quiet` milliseconds.
  readonly watch: Attachment<HTMLElement>;

  constructor(quiet: number) {
    this.watch = (node) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const top = () => node.getBoundingClientRect().top;
      let was = top();
      const moved = () => {
        this.moving = true;
        clearTimeout(timer);
        timer = setTimeout(() => (this.moving = false), quiet);
      };
      const look = () => {
        const is = top();
        if (!typing && Math.abs(is - was) >= 1) moved();
        was = is;
      };
      moved();
      // Whatever changes in the page can move it. The user who scrolls, resizes the window or types
      // (an error goes away, and the page gets shorter) knows.
      const byHand = () => (was = top());
      let typing = false;
      const typed = () => {
        typing = true;
        // After the changes, that come before any timer.
        setTimeout(() => (typing = false));
      };
      const changes = new MutationObserver(look);
      changes.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
      addEventListener("input", typed, { capture: true });
      addEventListener("resize", byHand);
      addEventListener("scroll", byHand, { passive: true });
      return () => {
        clearTimeout(timer);
        changes.disconnect();
        removeEventListener("input", typed, { capture: true });
        removeEventListener("resize", byHand);
        removeEventListener("scroll", byHand);
      };
    };
  }
}
