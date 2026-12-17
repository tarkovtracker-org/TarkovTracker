# scripts/nuxt/

| File                 | What it does                                                                                         | Run by                                                                           |
| -------------------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `buildHooks.ts`      | Cleans Cloudflare output, filters auto-imports and defers settings, import and setup prefetch hints. | The `compiled`, `imports:extend` and `build:manifest` hooks in `nuxt.config.ts`. |
| `buildHooks.test.ts` | Checks output traversal, filesystem failures, import filtering and prefetch rules.                   | Vitest via `pnpm run test`.                                                      |
