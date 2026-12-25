/// Milliseconds that only go forward, from an arbitrary start: for a time left, which a computer's
/// clock, that can be set, would stretch or cut. The browser's own count may stand still while the
/// computer sleeps, and the clock doesn't: a jump of it ahead counts as time gone by. When it was
/// only set, time goes too fast here until the server says again how much is left.
export function counter(count = () => performance.now(), clock = () => Date.now()): () => number {
  let apart = clock() - count();
  let asleep = 0;
  return () => {
    const now = clock() - count();
    // Less is how the two are read, or a clock kept on time.
    if (Math.abs(now - apart) > 100) {
      asleep += Math.max(0, now - apart);
      apart = now;
    }
    return count() + asleep;
  };
}
