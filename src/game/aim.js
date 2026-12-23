/** Is the cursor on a thing `size` metres in radius at v? A 2 degree margin forgives a shaky hand. */
export function inSight(eye, dir, v, size) {
  const x = v.x - eye.x, y = v.y - eye.y, z = v.z - eye.z, l = Math.hypot(x, y, z); if (l < 1e-4) return true;
  return Math.acos(Math.min(1, Math.max(-1, (x * dir.x + y * dir.y + z * dir.z) / l))) < Math.atan2(size, l) + 0.035;
}
