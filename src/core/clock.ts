/**
 * The app's clock. In the demo, Admin can move time forward (to test holds, taking money and answer times
 * without waiting). Everything that depends on "now" uses clockNow().
 */
let offset = 0;
const subs = new Set<() => void>();
export const clockNow = () => Date.now() + offset;
export const clock = {
  offset: () => offset,
  set(ms: number) {
    offset = Math.max(0, ms);
    subs.forEach((f) => f());
  },
  subscribe(f: () => void) {
    subs.add(f);
    return () => {
      subs.delete(f);
    };
  },
};
