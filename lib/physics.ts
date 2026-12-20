// Rounded sidereal periods in years and equatorial gravity in m/s², JPL planetary physical parameters.
export const planets = [
  ["Mercury", 0.24085, 3.7, "#c9bdb5", 3],
  ["Venus", 0.6152, 8.87, "#efb974", 5],
  ["Earth", 1, 9.8, "#59bfff", 5.5],
  ["Mars", 1.8808, 3.71, "#f08963", 4],
  ["Jupiter", 11.862, 24.79, "#e1b992", 12],
  ["Saturn", 29.45, 10.44, "#e8d596", 10],
  ["Uranus", 84.02, 8.87, "#97ece9", 7],
  ["Neptune", 164.79, 11.15, "#6a8fff", 7],
] as const;
export function fallTime(height: number, gravity: number, velocity: number) {
  return (
    (velocity + Math.sqrt(velocity * velocity + 2 * gravity * height)) / gravity
  );
}
export const altitude = (h: number, g: number, v: number, t: number) =>
  Math.max(0, h + v * t - 0.5 * g * t * t);
