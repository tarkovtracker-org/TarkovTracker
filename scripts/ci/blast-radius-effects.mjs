import ts from 'typescript';
import { parse } from 'vue/compiler-sfc';
// Evaluate syntax, never load candidate modules. The controller uses base-installed parsers.
const dangerousModules =
  /^(?:node:|fs(?:\/|$)|child_process$|vm$|module$|worker_threads$|cluster$|net$|tls$|http2?$|https$|os$|crypto$|dotenv(?:\/|$)|.*(?:\/supabase\/|\/middleware\/auth))/;
const protectedOwner =
  /(?:^|\/)(?:supabase|workers|auth|billing|session|server\/middleware|stores\/(?:tarkov|progress|team)|utils\/(?:storage|backup))(?:\/|\.|$)/i;
const hardOperation =
  /^(?:eval|Function|require|createRequire|exec|execSync|spawn|spawnSync|writeFile|writeFileSync|writeSync|postMessage|sendBeacon|setItem|removeItem|clearStorage|setCookie|setHeader|setResponseHeader|setResponseStatus|\$patch|upsert|rpc|insert|update|delete|execute|prepare|query|signIn|signOut|signUp|exchangeCodeForSession|refreshSession|transferOwnership|sendPasswordResetEmail|location|innerHTML|outerHTML|defineNuxtRouteMiddleware|newFunction)$/;
const domainWrite =
  /^(?:delete|write|save|update|set|reset|restore|create|sync|submit|migrate|backfill|remove)[a-z]*(?:Account|User|Progress|Profile|Session|Token|Secret|Billing|Database|Record|Data)/i;
const opaqueRoots = new Set(['globalThis', 'process', 'Deno', 'Bun', 'eval', 'Function']);
const networkCalls = new Set(['fetch', '$fetch', 'useFetch', 'useLazyFetch', 'axios', 'request']);
const openConstructors = new Set([
  'WebSocket',
  'XMLHttpRequest',
  'Worker',
  'SharedWorker',
  'EventSource',
]);
const protectedReceiver =
  /^(?:\$?supabase|db|database|progressStore|tarkovStore|teamStore|auth|authStore|billing|session|accountStore)$/i;
const readMember =
  /^(?:from$|select$|get|is|has|can|read|find|eq$|neq$|in$|match$|order$|limit$|single$|maybeSingle$)/;
const storage = new Set(['localStorage', 'sessionStorage', 'indexedDB', 'cookies', 'credentials']);
const printer = ts.createPrinter({ removeComments: true });
const componentBlocks = ['template', 'styles', 'customBlocks'];
function parseComponent(text, filename) {
  const { descriptor, errors } = parse(text, { filename });
  if (errors.length) throw new Error('Unparseable Vue component');
  const surface = componentBlocks.map((key) =>
    [descriptor[key]]
      .flat()
      .filter(Boolean)
      .map((block) => [block.type, block.attrs, block.content])
  );
  const scripts = [descriptor.script, descriptor.scriptSetup].filter(Boolean);
  if (scripts.some(externalScript)) throw new Error('Unsupported Vue script');
  return {
    surface: [...surface, scripts.map((script) => script.attrs)],
    scripts: scripts.map((script) => script.content),
  };
}
function externalScript(script) {
  return script.src || ![undefined, 'ts', 'js'].includes(script.lang);
}
function parseCode(text, path) {
  return path.endsWith('.vue') ? parseComponent(text, path) : { surface: [], scripts: [text] };
}
function sourceFile(text) {
  const source = ts.createSourceFile('candidate.ts', text, ts.ScriptTarget.Latest, true);
  if (source.parseDiagnostics.length) throw new Error('Unparseable TypeScript or JavaScript');
  return source;
}
function memberName(node) {
  if (ts.isPropertyAccessExpression(node)) return node.name.text;
  if (ts.isElementAccessExpression(node)) return literal(node.argumentExpression);
  return ts.isIdentifier(node) ? node.text : undefined;
}
function literal(node) {
  return node && ts.isStringLiteralLike(node) ? node.text : undefined;
}
function isImportCall(node) {
  return ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword;
}
function moduleEffect(node, test) {
  if (ts.isImportDeclaration(node)) return importEffect(node, test);
  if (ts.isExportDeclaration(node)) return exportEffect(node, test);
  if (isImportCall(node)) return moduleReason(literal(node.arguments[0]), test);
  return null;
}
function importEffect(node, test) {
  return node.importClause?.isTypeOnly ? null : moduleReason(literal(node.moduleSpecifier), test);
}
function exportEffect(node, test) {
  if (!node.moduleSpecifier || node.isTypeOnly) return null;
  return moduleReason(literal(node.moduleSpecifier), test);
}
function moduleReason(name, test) {
  if (!name || !moduleSpecifierAllowed(name)) return 'dynamic or privileged module';
  return protectedConnection(name, test);
}
function moduleSpecifierAllowed(name) {
  return !dangerousModules.test(name) && !/^[a-z]+:/i.test(name);
}
function protectedConnection(name, test) {
  return !test && protectedOwner.test(name) ? 'protected module connection' : null;
}
function networkReason(node) {
  if (!networkCalls.has(memberName(node.expression))) return null;
  if (node.arguments.length !== 1) return 'unproven network method or options';
  return readDestination(literal(node.arguments[0]));
}
function readDestination(endpoint) {
  if (!/^\/api\/[a-z0-9/_-]+$/i.test(endpoint ?? '')) return 'unproven network destination';
  return protectedOwner.test(endpoint) ? 'protected network destination' : null;
}
function callEffect(node, dictionaries) {
  return (
    namedCallEffect(node.expression) ??
    dispatchEffect(node.expression, dictionaries) ??
    networkReason(node)
  );
}
function namedCallEffect(expression) {
  const name = memberName(expression);
  if (knownWriteMember(name)) return 'write or privileged call';
  return protectedCallEffect(expression, name);
}
function protectedCallEffect(expression, name) {
  if (openConstructors.has(name)) return 'network or worker capability';
  return unknownProtectedMethod(expression, name) ? 'unproven operation on protected data' : null;
}
function dispatchEffect(expression, dictionaries) {
  return unresolvedDispatch(expression, dictionaries) ? 'unresolved computed call' : null;
}
function receiver(node) {
  if (ts.isIdentifier(node)) return node.text;
  if (memberAccess(node)) return receiver(node.expression);
  return ts.isCallExpression(node) ? receiver(node.expression) : '';
}
function unknownProtectedMethod(expression, name) {
  return (
    memberAccess(expression) &&
    protectedReceiver.test(receiver(expression)) &&
    !readMember.test(name ?? '')
  );
}
function memberAccess(node) {
  return ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node);
}
function unresolvedDispatch(expression, dictionaries) {
  if (!ts.isElementAccessExpression(expression) || literal(expression.argumentExpression))
    return false;
  const root = expression.expression;
  return !ts.isIdentifier(root) || !dictionaries.has(root.text);
}
function assignmentEffect(node) {
  const op = node.operatorToken.kind;
  if (op < ts.SyntaxKind.FirstAssignment || op > ts.SyntaxKind.LastAssignment) return null;
  return memberEffect(node.left);
}
function memberEffect(node) {
  if (memberAccess(node) && protectedReceiver.test(receiver(node))) return 'protected assignment';
  return assignmentNameEffect(memberName(node) ?? '');
}
function assignmentNameEffect(name) {
  if (['innerHTML', 'outerHTML'].includes(name)) return 'raw HTML write';
  if (name.startsWith('on')) return 'event handler reassignment';
  return domainWrite.test(name) ? 'protected assignment' : null;
}
function operation(node, test, dictionaries) {
  const imported = moduleEffect(node, test);
  if (imported) return imported;
  if (ts.isCallExpression(node) || ts.isNewExpression(node)) return callEffect(node, dictionaries);
  return syntaxEffect(node);
}
function knownWriteMember(name = '') {
  return [hardOperation.test(name), domainWrite.test(name)].some(Boolean);
}
function syntaxEffect(node) {
  if (ts.isIdentifier(node)) return identifierEffect(node.text);
  if (ts.isBinaryExpression(node)) return assignmentEffect(node);
  if (ts.isDeleteExpression(node)) return 'deletion';
  return referenceEffect(node);
}
function referenceEffect(node) {
  if (!memberAccess(node)) return null;
  if (!ts.isVariableDeclaration(node.parent)) return null;
  return knownWriteMember(memberName(node)) ? 'protected callable alias' : null;
}
function identifierEffect(text) {
  return opaqueRoots.has(text) || storage.has(text) ? 'ambient privileged capability' : null;
}
// Bind an effect to its containing statement and enclosing callable. Argument changes and changes to
// an existing effect-bearing function count even when the call itself has identical syntax.
function effectScope(node, test) {
  let current = node;
  let statement = node;
  while (hasEnclosingStatement(current)) {
    current = current.parent;
    if (testBoundary(test, current)) return current;
    if (scopeStatement(current)) statement = current;
  }
  return statement;
}
function hasEnclosingStatement(node) {
  return Boolean(node.parent && !ts.isSourceFile(node.parent));
}
function testBoundary(test, node) {
  return test && ts.isFunctionLike(node);
}
function scopeStatement(node) {
  return ts.isFunctionLike(node) || ts.isStatement(node);
}
function moduleBindings(source) {
  const result = new Map();
  for (const statement of source.statements) addModuleBinding(result, statement);
  return result;
}
function addModuleBinding(bindings, statement) {
  if (ts.isFunctionDeclaration(statement)) addVariableBinding(bindings, statement);
  if (ts.isVariableStatement(statement))
    statement.declarationList.declarations.forEach((node) => addVariableBinding(bindings, node));
  if (ts.isImportDeclaration(statement)) addPrivilegedImport(bindings, statement);
}
function addPrivilegedImport(bindings, statement) {
  const clause = statement.importClause;
  if (!privilegedRuntimeImport(clause, statement)) return;
  registerDefault(bindings, statement, clause);
  addImportedNames(bindings, statement, clause.namedBindings);
}
function privilegedRuntimeImport(clause, statement) {
  return clause && !clause.isTypeOnly && dangerousModules.test(literal(statement.moduleSpecifier));
}
function registerDefault(bindings, statement, clause) {
  if (clause.name) bindings.set(clause.name.text, statement);
}
function addImportedNames(bindings, statement, names) {
  if (!names) return;
  if (ts.isNamespaceImport(names)) bindings.set(names.name.text, statement);
  else names.elements.forEach((entry) => bindings.set(entry.name.text, statement));
}
function addVariableBinding(bindings, node) {
  if (node.name && ts.isIdentifier(node.name)) bindings.set(node.name.text, node);
}
function declarationContext(scope, bindings, source) {
  const seen = new Set();
  const records = [];
  function visit(node) {
    if (ts.isIdentifier(node)) visitBinding(node.text);
    ts.forEachChild(node, visit);
  }
  function visitBinding(name) {
    if (seen.has(name) || !bindings.has(name)) return;
    seen.add(name);
    const binding = bindings.get(name);
    records.push(print(binding, source));
    visit(binding);
  }
  visit(scope);
  return records.sort();
}
function print(node, source) {
  return printer.printNode(ts.EmitHint.Unspecified, node, source);
}
function localFunctionMaps(source) {
  const dictionaries = new Set();
  const seen = new Set();
  function visit(node) {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name))
      updateDictionary(dictionaries, seen, node);
    ts.forEachChild(node, visit);
  }
  visit(source);
  return dictionaries;
}
function updateDictionary(dictionaries, seen, node) {
  const name = node.name.text;
  if (seen.has(name)) dictionaries.delete(name);
  else if (isFunctionMap(node.initializer)) dictionaries.add(name);
  seen.add(name);
}
function isFunctionMap(value) {
  if (!value || !ts.isObjectLiteralExpression(value)) return false;
  return value.properties.every(isFunctionProperty);
}
function isFunctionProperty(property) {
  return (
    ts.isPropertyAssignment(property) &&
    !ts.isComputedPropertyName(property.name) &&
    ts.isArrowFunction(property.initializer)
  );
}
function ownerStatement(node) {
  let current = node;
  while (hasEnclosingStatement(current)) current = current.parent;
  return current;
}
function bindingEffects(bindings, direct) {
  const callers = new Map();
  for (const [name, binding] of bindings) {
    for (const dependency of localDependencies(binding, bindings))
      registerCaller(callers, dependency, name);
  }
  const seeded = [...bindings].filter(([, binding]) => direct.has(ownerStatement(binding)));
  return reachableCallers(
    callers,
    seeded.map(([name]) => name)
  );
}
function registerCaller(callers, dependency, name) {
  if (!callers.has(dependency)) callers.set(dependency, []);
  callers.get(dependency).push(name);
}
function reachableCallers(callers, work) {
  const known = new Set(work);
  for (let index = 0; index < work.length; index++)
    for (const caller of callerEdges(callers, work[index]))
      if (!known.has(caller)) {
        known.add(caller);
        work.push(caller);
      }
  return known;
}
function callerEdges(callers, name) {
  return callers.get(name) ?? [];
}
function localDependencies(binding, bindings) {
  const names = new Set();
  function visit(node) {
    if (ts.isIdentifier(node) && bindings.has(node.text)) names.add(node.text);
    ts.forEachChild(node, visit);
  }
  visit(binding);
  return [...names];
}
function effectfulLocalCall(node, known) {
  if (!ts.isCallExpression(node)) return false;
  return ts.isIdentifier(node.expression) && known.has(node.expression.text);
}
function directInventory(source, test, record) {
  const dictionaries = localFunctionMaps(source);
  const owners = new Set();
  function visit(node) {
    const reason = operation(node, test, dictionaries);
    if (reason) {
      owners.add(ownerStatement(node));
      record(node, reason);
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return owners;
}
function recordLocalRoutes(source, known, record) {
  function visit(node) {
    if (effectfulLocalCall(node, known)) record(node, 'call path reaches protected effect');
    ts.forEachChild(node, visit);
  }
  visit(source);
}
function inventory(code, test) {
  const source = sourceFile(code);
  const evidence = new Map();
  const bindings = moduleBindings(source);
  const scopes = new Map();
  const record = (node, reason) =>
    recordEffect(evidence, scopes, effectScope(node, test), reason, bindings, source);
  const direct = directInventory(source, test, record);
  if (direct.size) recordLocalRoutes(source, bindingEffects(bindings, direct), record);
  return evidence;
}
function recordEffect(evidence, scopes, scope, reason, bindings, source) {
  if (!scopes.has(scope))
    scopes.set(scope, [print(scope, source), declarationContext(scope, bindings, source)]);
  const key = JSON.stringify([reason, scopes.get(scope)]);
  const count = evidence.get(key)?.count ?? 0;
  evidence.set(key, { reason, count: count + 1 });
}
function countEffect(evidence, key) {
  return evidence.get(key)?.count;
}
function changedEffects(before, after, test) {
  const baseline = inventory(before, test);
  const candidate = inventory(after, test);
  const keys = new Set([...baseline.keys(), ...candidate.keys()]);
  for (const key of keys) {
    if (countEffect(baseline, key) !== countEffect(candidate, key))
      return (candidate.get(key) ?? baseline.get(key)).reason;
  }
  return null;
}
function unprovenSurface(before, after) {
  return JSON.stringify(before.surface) !== JSON.stringify(after.surface);
}
function inspectScripts(before, after, test) {
  for (let index = 0; index < Math.max(before.length, after.length); index++) {
    const reason = changedEffects(scriptAt(before, index), scriptAt(after, index), test);
    if (reason) return reason;
  }
  return null;
}
function scriptAt(scripts, index) {
  return scripts[index] ?? '';
}
export function changedCapability(file, test) {
  try {
    const before = parseCode(file.before ?? '', file.path);
    const after = parseCode(file.after, file.path);
    if (unprovenSurface(before, after)) return 'changed executable Vue surface';
    return inspectScripts(before.scripts, after.scripts, test);
  } catch {
    return 'unparseable executable content';
  }
}
