// Simplified, deterministic station systems model: atmosphere (O2/CO2 mass
// balance with crew metabolism and regeneration), thermal, electrical power
// (arrays in sunlight, batteries in eclipse), water recovery, the crew-lock
// pressure for EVA, and space-to-ground communication coverage.

const CABIN_VOLUME = 916;     // m^3 pressurised volume (order of magnitude of the real station)
const R = 8.314, T0 = 295.0;
const CREW = 3;
const O2_USE = 0.84 / 86400;  // kg/s per person
const CO2_MAKE = 1.0 / 86400; // kg/s per person
const M_O2 = 0.032, M_CO2 = 0.044;

export function createSystems() {
  return {
    pressure: 101.3, ppO2: 21.3, ppCO2: 0.30, cabinTemp: 22.4, humidity: 42,
    o2gen: true, co2removal: true, powerKw: 90, soc: 92, waterPct: 98.1,
    airlock: 101.3, airlockTarget: 101.3,
    alarms: [],
  };
}

/** Advance by dt seconds. ctx: { sunVisible, arrayCos } */
export function stepSystems(s, dt, ctx) {
  const n2 = s.pressure - s.ppO2 - s.ppCO2;
  // partial pressure change from a mass flow: dp = dm R T / (M V) (Pa) -> kPa
  const dp = (dm, M) => (dm * R * T0) / (M * CABIN_VOLUME) / 1000;
  // crew metabolism
  s.ppO2 -= dp(O2_USE * CREW * dt, M_O2);
  s.ppCO2 += dp(CO2_MAKE * CREW * dt, M_CO2);
  // O2 generation (simple bang-bang control around 21.3 kPa, only with power)
  if (s.ppO2 < 21.0) s.o2gen = true; else if (s.ppO2 > 21.6) s.o2gen = false;
  if (s.o2gen && s.soc > 20) s.ppO2 += dp(O2_USE * CREW * 1.6 * dt, M_O2);
  // CO2 removal: first-order scrubbing toward ~0.25 kPa
  if (s.co2removal) s.ppCO2 += (0.25 - s.ppCO2) * (1 - Math.exp(-dt / 5400));
  s.pressure = n2 + s.ppO2 + s.ppCO2;
  // thermal: gentle diurnal drift with the orbit
  const target = 22.2 + (ctx.sunVisible > 0.5 ? 0.5 : -0.2);
  s.cabinTemp += (target - s.cabinTemp) * (1 - Math.exp(-dt / 2400));
  s.humidity += (42 + 3 * Math.sin(ctx.time / 3000) - s.humidity) * (1 - Math.exp(-dt / 1800));
  // power: ~120 kW peak from the arrays, ~80 kW load
  const gen = ctx.sunVisible * 120 * Math.max(0.15, ctx.arrayCos ?? 1);
  const load = 78 + 4 * Math.sin(ctx.time / 700);
  s.powerKw = gen;
  const capKWh = 110;
  s.soc = Math.min(100, Math.max(0, s.soc + ((gen - load) * dt) / 3600 / capKWh * 100 * (gen > load ? 0.92 : 1)));
  s.waterPct = 98.1 + 0.2 * Math.sin(ctx.time / 5000);
  // crew lock pressure follows its target (slowing towards vacuum)
  const rate = s.airlockTarget < s.airlock ? Math.max(0.5, s.airlock * 0.05) : 4; // about a minute to vacuum: much quicker than the real thing, for play
  const d = s.airlockTarget - s.airlock;
  s.airlock += Math.sign(d) * Math.min(Math.abs(d), rate * dt);
  // alarms
  s.alarms.length = 0;
  if (s.ppCO2 > 0.53) s.alarms.push('CO2 HIGH');
  if (s.ppO2 < 19.5) s.alarms.push('O2 LOW');
  if (s.soc < 25) s.alarms.push('BATTERY LOW');
  return s;
}

/**
 * Space-to-ground coverage from three geostationary relay satellites, with a
 * gap ("zone of exclusion") where none is in view.
 */
export const RELAYS = [{ name: 'RELAY-E', lon: -41 }, { name: 'RELAY-W', lon: -174 }, { name: 'RELAY-Z', lon: 85 }];
export function commsCoverage(subLat, subLon, altKm = 418) {
  const R_E = 6371, GEO = 42164;
  let best = null;
  for (const r of RELAYS) {
    // station position
    const la = (subLat * Math.PI) / 180, lo = (subLon * Math.PI) / 180, rs = R_E + altKm;
    const s = [rs * Math.cos(la) * Math.cos(lo), rs * Math.cos(la) * Math.sin(lo), rs * Math.sin(la)];
    const g = [GEO * Math.cos((r.lon * Math.PI) / 180), GEO * Math.sin((r.lon * Math.PI) / 180), 0];
    const d = [g[0] - s[0], g[1] - s[1], g[2] - s[2]];
    // line of sight clears the Earth (+100 km atmosphere margin)?
    const dd = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
    const t = Math.max(0, Math.min(1, -(s[0] * d[0] + s[1] * d[1] + s[2] * d[2]) / dd));
    const c = [s[0] + d[0] * t, s[1] + d[1] * t, s[2] + d[2] * t];
    const clear = Math.hypot(...c) > R_E + 100;
    // relay RELAY-Z is retired in this scenario: its region is the coverage gap
    if (clear && r.name !== 'RELAY-Z') { best = r; break; }
  }
  return { sband: !!best, ku: !!best && Math.abs(subLat) < 50, relay: best ? best.name : '—' };
}
