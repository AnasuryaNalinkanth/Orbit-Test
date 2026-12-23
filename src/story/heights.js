// How high the station is during the fall, in kilometres, by the story's own countdowns. Values: the story's PHYSICS.md, worked out with drag there.
const FIRST = [[0, 102], [120, 103], [300, 110], [480, 124], [660, 144]]; // seconds before the first pass
const SECOND = [[0, 78], [180, 92], [480, 103], [840, 119], [1200, 141], [1800, 182], [2400, 209], [3000, 210], [3600, 185], [4200, 145], [5280, 102]]; // seconds left on the countdown
const at = (T, s) => { if (s <= T[0][0]) return T[0][1]; for (let i = 1; i < T.length; i++) if (s <= T[i][0]) { const [a, x] = T[i - 1], [b, y] = T[i], k = (s - a) / (b - a); return x + (y - x) * k; } return T.at(-1)[1]; };
/** contact: seconds until the first pass; left: seconds on the countdown to the second, or null before it runs; passing: the first pass is under way. */
export const heightAt = ({ contact = 660, passing = false, left = null }) => (left !== null ? at(SECOND, left) : passing ? 102 : at(FIRST, contact));
