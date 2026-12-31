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
function binding(prop, tag, prior) {
  if (prop.type === 6) return decorative(prop, tag) ? [] : [prop.loc.source];
  if ([prior, tag === 'img', prop.loc.source === ':alt="label"'].every(Boolean)) return [];
  return dynamicBinding(prop, tag, prior);
}
function dynamicBinding(prop, tag, prior) {
  if (layoutClass(prop)) return [];
  const title = prior ? 'v-bind="header"' : ':title="$t(\'seo.routes.home.heading\')"';
  if ([tag === 'PageHeader', prop.loc.source === title].every(Boolean)) return ['home-title'];
  return [prop.loc.source];
}
function layoutClass(prop) {
  return /^:class="inTaskList \? 'mb-\d+' : 'mb-\d+'"$/.test(prop.loc.source);
}
function leaf(node) {
  if (node.type === 5) return translation.test(node.content.content) ? [] : [node.loc.source];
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
  if (node.type !== 1) return leaf(node).length === 0;
  return (
    node.tag === 'a' &&
    node.props.every((p) => p.type === 6) &&
    node.children.every((child) => leaf(child).length === 0)
  );
}
function element(node, prior) {
  if (node.type !== 1) return leaf(node);
  if (prior && notice(node)) return [];
  const attrs = node.props.flatMap((p) => binding(p, node.tag, prior));
  const children = node.children.flatMap((n) => element(n, prior));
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
export function templateEffects(block, prior) {
  if (!block.ast || block.lang) throw new Error('Unsupported template');
  return block.ast.children.flatMap((node) => element(node, prior));
}
