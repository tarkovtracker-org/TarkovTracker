# TarkovTracker glossary

## Interface

- **App bar / top bar** — The [global header](../app/shell/AppBar.vue) above page content.
- **Sidebar / drawer** — The [left navigation panel](../app/shell/NavDrawer.vue) with route links and game controls.
- **Page header** — The current [page title and optional actions](../app/components/ui/PageHeader.vue).
- **Omnibar** — [Global search](../app/features/omnibar/AppSearch.vue) in the app bar. Task filters apply within Tasks.
- **Maps** — The [dedicated `/tasks/maps` view](../app/features/drawer/navigation.ts). Location filters narrow the task list.

## Quests and items

- **Quest / task** — One mission on the **Tasks** page, represented by [`Task`](../app/types/tarkov.ts).
- **Objective** — An [individual step](../app/features/tasks/QuestObjectives.vue) within a quest.
- **Quest prerequisite** — A [required status on another quest](../app/types/tarkov.ts). The [trader filter](../app/composables/useTaskFiltering.ts) selects the issuer.
- **Storyline** — The [chapter tracker](../app/pages/storyline.vue), separate from trader quests.
- **Needed Items** — [Quest and hideout requirements](../app/composables/useNeededItems.ts). [Stash scans](systems/imports.md#stash-screenshot-import) help update counts.

## Data and progress

- **Game mode / season** — A season identifies a numbered run within [Seasonal mode](systems/progress-storage.md#game-mode-and-seasonal-progress-storage).
- **Profile** — A [game profile](systems/progress-storage.md#game-profiles) tracks an EFT account. A shared profile displays progress. A [Tarkov.dev profile](../app/features/settings/useTarkovDevImport.ts) supplies import data.
- **Catalog / data overlay** — The catalog contains game data. The [data overlay](systems/overlay-and-precompute.md) corrects or extends upstream records.
- **Live Sync** — Watches the [linked EFT Logs folder](../app/stores/useEftLogLiveSyncStore.ts). Raid positions use a [separate screenshot watcher](../app/features/maps/composables/useRaidPosition.ts). [Manual imports](systems/imports.md) run once.

[Save and recovery terminology](../CONTEXT.md#language)
