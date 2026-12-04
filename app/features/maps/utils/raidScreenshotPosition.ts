export interface RaidScreenshotPosition {
  x: number;
  y: number;
  z: number;
  heading: number;
}
const coordinate = String.raw`(-?\d+\.\d{2})`;
const rotation = String.raw`(-?\d\.\d{1,5})`;
const screenshotName = new RegExp(
  String.raw`^\d{4}-\d{2}-\d{2}\[\d{2}-\d{2}\]_?` +
    `${coordinate}, ${coordinate}, ${coordinate}_?${rotation}, ${rotation}, ${rotation}, ${rotation}` +
    String.raw`(?:_\d+\.\d+)? \(\d+\)\.png$`,
  'i'
);
export function parseRaidScreenshotPosition(name: string): RaidScreenshotPosition | null {
  const match = screenshotName.exec(name);
  if (!match) return null;
  const [x, y, z, qx, qy, qz, qw] = match.slice(1).map(Number) as [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  if (![x, y, z].every(Number.isFinite)) return null;
  // EFT filenames give Unity's quaternion in X, Y, Z, W order. Y is the vertical axis.
  const lengthSquared = qx ** 2 + qy ** 2 + qz ** 2 + qw ** 2;
  if (!lengthSquared) return null;
  const heading = Math.atan2(2 * (qw * qy + qx * qz), lengthSquared - 2 * (qx ** 2 + qy ** 2));
  return { x, y, z, heading };
}
