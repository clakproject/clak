/// Answers can arrive out of order: only the one to the last question counts.
export function latest() {
  let turn = 0;
  return {
    /// A new question: the function returned says whether it is still the last one.
    next(): () => boolean {
      const mine = ++turn;
      return () => mine === turn;
    },
    /// The answers still on their way no longer count.
    skip(): void {
      turn++;
    },
  };
}
