const LAT = 39.93;
const LON = 32.86;
const rad = Math.PI / 180;

/** Sun elevation over Ankara in degrees (good to about a degree). */
export function sunElevation(d: Date) {
  const n = d.getTime() / 86400000 - 10957.5; // days since J2000
  const g = (357.529 + 0.98560028 * n) * rad;
  const l = (280.459 + 0.98564736 * n + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
  const e = 23.439 * rad;
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l));
  const dec = Math.asin(Math.sin(e) * Math.sin(l));
  const ha = (280.46062 + 360.98564737 * n + LON) * rad - ra;
  return Math.asin(Math.sin(LAT * rad) * Math.sin(dec) + Math.cos(LAT * rad) * Math.cos(dec) * Math.cos(ha)) / rad;
}

export type Light = "night" | "dusk" | "day";
export const lightAt = (d: Date): Light => {
  const el = sunElevation(d);
  return el > 6 ? "day" : el > -8 ? "dusk" : "night";
};
