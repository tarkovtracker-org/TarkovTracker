# Module Conventions

[Domain map](domain-map.md) is the index of owners. [Architecture](architecture.md) describes
runtime behavior. [AGENTS.md](../AGENTS.md) owns project-wide rules and validation.

## Where code lives

- Keep a small feature flat. When the directory becomes hard to scan (roughly 20 runtime files),
  group by capability, such as `settings/api-tokens/` or `settings/eft-logs/`, rather than by
  file type. Keep page wiring in `app/pages/`, and place feature-only components, composables, and
  helpers beside their consumers.
- Use kebab-case for directory names, PascalCase for Vue component filenames, and camelCase for
  TypeScript modules. Use `useThing.ts` for Vue composables and `useThingStore.ts` for new Pinia
  stores. Framework entrypoints and existing paths are exempt; do not rename them in unrelated PRs.
  Nuxt removes the directory prefix from auto-registered component names, so keep those names
  unique across `components/`, `features/`, and `shell/`.
- Keep related functions together. Roughly 60–350 lines is a useful range, not a gate; around 500
  lines in a TypeScript module or Vue script is a cue to look for separate responsibilities. When
  reducing [function complexity](workflow-automation.md#resolving-findings-instead-of-suppressing-them),
  extract a private helper in the same module first. A shorter file is fine when it has a real
  boundary: a route or page wrapper, worker entrypoint, or independent shared type contract.
  Static copy and data tables do not need to be split to meet these ranges.

## Dependency direction

[The Fallow config](../.fallowrc.json) is the enforceable contract today. Its allowlists still
include some legacy dependencies. The table is the target for new code and staged cleanup, not a
claim that all entries are already enforced. Same-layer imports are not a license for cycles.

The final shell zone also covers otherwise unclassified files under `app/`, including the app entry,
layouts, and route middleware; it must remain last. Server and client zones cannot import each
other directly. Server code uses shared types and server-safe utils. Workers use shared
helpers, and the utils that launch them may reference their entry modules. Cross-layer integration
tests belong in `tests/`, not inside a runtime layer.

| Layer              | Intended dependencies                                                                                                    |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| Types              | Other types. Keep shared contracts free of runtime dependencies.                                                         |
| Utils              | Types and other utils. Keep shared algorithms independent of Vue, stores, and browser state.                             |
| Stores             | Types, utils, and other stores. Keep persistence and sync orchestration with their owners; do not depend on feature UI.  |
| Shared composables | Types, utils, stores, and other shared composables. Feature-specific composables live in their feature.                  |
| Shared components  | Types, utils, stores, shared composables, and shared components. A feature can supply specialized UI via props or slots. |
| Features           | The shared layers above and their own internals, not shell or pages.                                                     |
| Shell and pages    | Compose feature and shared code; do not make shared layers depend on either.                                             |
| Plugins            | Wire application integrations; prefer explicit dependencies over implicit initialization order.                          |
| Server             | Types, server-safe utils, locales, and server code. Do not depend on the client runtime.                                 |

When more than one feature needs a behavior, move it to the lowest shared layer that actually owns
it. If the behavior still belongs to one feature, depend on a deliberate public entry point there,
not a deep internal import. Do not create a barrel solely to preserve an old path. Preserve the
existing [SEO wrapper arrangement](architecture.md#public-rendering-and-discovery) when moving paths.

Before moving code, use the [discovery brief](workflow-automation.md#discovery-brief) and check
Nuxt auto-imports and registrations as well as explicit imports. Change one dependency boundary at
a time: remove the offending imports, then narrow the allowlist and verify the architecture report.
