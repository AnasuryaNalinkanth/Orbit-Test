// Cabin ventilation: a gentle, spatially varying flow (a few cm/s) that keeps
// loose objects and droplets slowly drifting, as on a real station.
export function cabinAirflow(x, y, z) {
  return [
    0.035 + 0.02 * Math.sin(y * 2.1 + z * 1.3),
    0.015 * Math.sin(x * 0.9 + z * 1.7),
    0.015 * Math.cos(x * 1.1 - y * 1.9),
  ];
}
