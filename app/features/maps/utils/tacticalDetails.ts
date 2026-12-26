export type TacticalDetailLine = { text: string; highlight?: true };
export type KeyDetails = {
  image: string;
  wikiUrl?: string;
  wikiLabel: string;
  devUrl: string;
  devLabel: string;
};
function textLine({ text, highlight }: TacticalDetailLine): HTMLElement {
  const line = document.createElement('p');
  line.className = highlight ? 'm-0! font-semibold text-warning-400' : 'm-0! text-surface-300';
  line.textContent = text;
  return line;
}
function externalLink(href: string, title: string): HTMLAnchorElement {
  const link = document.createElement('a');
  link.href = href;
  link.title = title;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}
function keyHeader(heading: HTMLElement, key: KeyDetails): HTMLElement {
  const row = document.createElement('div');
  row.className = 'flex items-center gap-2 pr-5';
  const image = document.createElement('img');
  image.alt = '';
  image.className = 'size-10 shrink-0 rounded-md border border-line bg-surface-900 object-contain';
  image.onerror = () => image.remove();
  image.src = key.image;
  if (key.wikiUrl) {
    const wiki = externalLink(key.wikiUrl, key.wikiLabel);
    wiki.className =
      'text-link! hover:text-link-hover! no-underline! hover:underline! focus-visible:ring-2 focus-visible:ring-primary-400';
    wiki.textContent = heading.textContent;
    heading.replaceChildren(wiki);
  }
  const dev = externalLink(key.devUrl, key.devLabel);
  dev.className =
    'inline-flex size-7 shrink-0 items-center justify-center rounded-md hover:bg-state-pressed focus-visible:ring-2 focus-visible:ring-primary-400';
  dev.setAttribute('aria-label', key.devLabel);
  const logo = document.createElement('img');
  logo.src = '/img/logos/tarkovdevlogo.webp';
  logo.alt = '';
  logo.className = 'size-4';
  dev.append(logo);
  row.append(image, heading, dev);
  return row;
}
/** Use text nodes for upstream names. Callers supply trusted links only. */
export function createTacticalDetails(
  title: string,
  lines: TacticalDetailLine[],
  key?: KeyDetails
): HTMLElement {
  const panel = document.createElement('section');
  panel.className = 'space-y-1.5 text-sm';
  panel.dataset.testid = 'map-tactical-details';
  const heading = document.createElement('h3');
  heading.className = 'm-0 min-w-0 break-words text-sm leading-snug font-semibold text-surface-100';
  heading.textContent = title;
  if (!key) heading.classList.add('pr-5');
  panel.append(key ? keyHeader(heading, key) : heading, ...lines.map(textLine));
  return panel;
}
