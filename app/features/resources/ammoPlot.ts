import type { AmmoRound } from '@/features/resources/ammoAvailability';
const colors = [
  'text-sky-400',
  'text-amber-400',
  'text-teal-400',
  'text-rose-400',
  'text-violet-400',
  'text-lime-400',
  'text-fuchsia-400',
  'text-orange-400',
];
const shapes = [
  'M0 -4A4 4 0 1 0 0 4A4 4 0 1 0 0 -4',
  'M0 -5L5 4H-5Z',
  'M0 -5L5 0L0 5L-5 0Z',
  'M-4 -4H4V4H-4Z',
];
export function ammoLegend(rounds: AmmoRound[]) {
  const names = [...new Set(rounds.map((row) => row.caliber))].sort((a, b) =>
    a.localeCompare(b, 'en', { numeric: true })
  );
  return new Map(
    names.map((name, i) => [
      name,
      {
        color: colors[i % colors.length],
        shape: shapes[Math.floor(i / colors.length) % shapes.length],
      },
    ])
  );
}
export type AmmoLegend = ReturnType<typeof ammoLegend>;
export function damageMode(row: AmmoRound, total: boolean) {
  if (!total || row.damage === undefined) return row;
  return { ...row, damage: row.damage * row.count };
}
export function plotPoints(rows: AmmoRound[], width: number, height: number) {
  const points = rows.flatMap((row) => {
    if (row.damage === undefined || row.penetration === undefined) return [];
    // Keep the dense part of the chart readable. Edge labels retain the uncapped values.
    const x = Math.min(row.damage / 170, 1) * width;
    const y = (1 - Math.min(row.penetration / 70, 1)) * height;
    return [{ row, x, y, text: pointLabel(row.label, row.damage, row.penetration) }];
  });
  // Reserve marker bounds first so a label never covers another round.
  const occupied = points.map(({ x, y }) => ({ x, y, half: 6 }));
  return points.map((point) => {
    const half = point.text.length * 3.3 + 2;
    const x = Math.max(half, Math.min(width - half, point.x));
    const y = point.y - 16;
    const show =
      half * 2 <= width &&
      !occupied.some(
        (other) => Math.abs(other.y - y) < 14 && Math.abs(other.x - x) < half + other.half
      );
    if (show) occupied.push({ x, y, half });
    return { ...point, labelX: x, labelY: y + 4, show };
  });
}
function pointLabel(label: string, damage: number, penetration: number) {
  if (damage > 170)
    return label + ' (' + damage + (penetration > 70 ? ', ' + penetration : '') + ')';
  if (penetration > 70) return label + ' (' + penetration + ')';
  return label;
}
