/** One popup line; a line with an address is a link that opens in a new tab. */
export type TacticalDetailLine = { text: string; href?: string; highlight?: true };
function textLine({ text, highlight }: TacticalDetailLine): HTMLElement {
  const line = document.createElement('p');
  line.className = highlight ? 'm-0! font-semibold text-warning-400' : 'm-0! text-surface-300';
  line.textContent = text;
  return line;
}
function linkLine({ text, href }: TacticalDetailLine): HTMLElement {
  const link = document.createElement('a');
  link.className = 'block w-fit text-link! hover:text-link-hover! no-underline! hover:underline!';
  link.href = href!;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = text;
  return link;
}
/**
 * Popup body for a hazard, switch or locked door. Plain DOM text keeps upstream item and task
 * names from ever being parsed as HTML; callers pass links through the trusted-host check.
 */
export function createTacticalDetails(title: string, lines: TacticalDetailLine[]): HTMLElement {
  const panel = document.createElement('section');
  panel.className = 'space-y-1.5 text-sm';
  panel.dataset.testid = 'map-tactical-details';
  const heading = document.createElement('h3');
  heading.className = 'm-0 pr-5 text-sm leading-tight font-semibold text-surface-100';
  heading.textContent = title;
  panel.append(heading, ...lines.map((line) => (line.href ? linkLine(line) : textLine(line))));
  return panel;
}
