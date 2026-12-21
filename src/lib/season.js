/** Christmas decorations run from 1 December to 6 January (Bobotează), on the visitor's own clock. */
export function isXmas(d = new Date()) {
  const m = d.getMonth(), day = d.getDate();
  return m === 11 || (m === 0 && day <= 6);
}
