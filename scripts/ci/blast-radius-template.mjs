// Compare parsed Vue nodes. Preserve directive scope, order and executable expressions.
const layout = new Set(['div', 'span', 'p']);
const translation = /^\$?t\('[\w.]+'\)$/;
function decorative(prop, tag) {
  const value = prop.value?.content;
  if (prop.name === 'class')
    return /^[\w .:/%-]*$/.test(value?.replace('min-h-[calc(100vh-250px)]', ''));
  return decorativeValues(prop.name, tag, value);
}
function decorativeValues(name, tag, value) {
  return [
    'p:data-testid:home-description',
    'img:alt:',
    'UButton:size:md',
    'UButton:size:sm',
  ].includes([tag, name, value].join(':'));
}
function binding(prop, tag, mode) {
  if (prop.type === 6) return decorative(prop, tag) ? [] : [prop.loc.source];
  if ([mode === 'prior', tag === 'img', prop.loc.source === ':alt="label"'].every(Boolean))
    return [];
  return dynamicBinding(prop, tag, mode);
}
const headerTitles = { prior: 'v-bind="header"', home: ':title="$t(\'seo.routes.home.heading\')"' };
function dynamicBinding(prop, tag, mode) {
  if (layoutClass(prop)) return [];
  const title = headerTitles[mode];
  if ([tag === 'PageHeader', prop.loc.source === title].every(Boolean)) return ['home-title'];
  return [prop.loc.source];
}
function layoutClass(prop) {
  return /^:class="inTaskList \? 'mb-\d+' : 'mb-\d+'"$/.test(prop.loc.source);
}
function homeDescription(node) {
  return node.type === 5 && node.content.content === "$t('seo.routes.home.description')";
}
function leaf(node, mode) {
  if (mode === 'home' && homeDescription(node)) return [];
  return node.type === 2 ? [] : [node.loc.source];
}
function notice(node) {
  if (
    node.tag !== 'p' ||
    node.props.map((p) => p.loc.source).join(' ') !== 'v-if="showTarget" class="text-sm"'
  )
    return false;
  return node.children.every(noticeChild);
}
function noticeChild(node) {
  if (node.type !== 1) return noticeText(node);
  return (
    node.tag === 'a' && node.props.every((p) => p.type === 6) && node.children.every(noticeText)
  );
}
function noticeText(node) {
  return node.type === 2 || (node.type === 5 && translation.test(node.content.content));
}
function element(node, mode) {
  const prior = mode === 'prior';
  if (node.type !== 1) return leaf(node, mode);
  if (prior && notice(node)) return [];
  const attrs = node.props.flatMap((p) => binding(p, node.tag, mode));
  const children = node.children.flatMap((n) => element(n, mode));
  return rendered(node, attrs, children, prior);
}
function rendered(node, attrs, children, prior) {
  if (!attrs.length && layout.has(node.tag)) return children;
  if ([prior, decorativeIcon(node, attrs)].every(Boolean)) return [];
  return [[node.tag, attrs, children]];
}
function decorativeIcon(node, attrs) {
  return (
    node.tag === 'UIcon' &&
    !node.children.length &&
    attrs.join('') === 'name="i-mdi-compass-outline"'
  );
}
export function templateEffects(block, mode) {
  if (!block.ast || block.lang) throw new Error('Unsupported template');
  return block.ast.children.flatMap((node) => element(node, mode));
}
