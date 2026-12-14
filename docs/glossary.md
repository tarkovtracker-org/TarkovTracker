# TarkovTracker glossary

Use these meanings when translating a request into code. For save and recovery status, use
[CONTEXT.md](../CONTEXT.md#language).

## Interface

- **App bar / top bar:** The global strip at the top, not the title or toolbar inside a page.
  See [`AppBar.vue`](../app/shell/AppBar.vue).
- **Sidebar / nav / drawer:** The main left navigation panel with route links and game controls.
  On mobile it opens as a drawer. See [`NavDrawer.vue`](../app/shell/NavDrawer.vue).
- **Page header:** The title and actions for the current page, below the app bar.
  See [`PageHeader.vue`](../app/components/ui/PageHeader.vue).
- **Omnibar / global search:** The search in the app bar, not the filter inside Tasks.
  See [`AppSearch.vue`](../app/features/omnibar/AppSearch.vue).
- **Maps:** The dedicated `/tasks/maps` view. Filtering the Tasks list by location is a separate
  action. See [drawer route matching](../app/features/drawer/navigation.ts).

## Quests and items

- **Quest / task:** One in-game mission. The tracker calls the page **Tasks** and the data model
  calls the record `Task`. See [quest types](../app/types/tarkov.ts).
- **Objective:** One step inside a quest, such as handing over an item. Completing a step and
  completing the whole quest are different actions. See [`QuestObjectives.vue`](../app/features/tasks/QuestObjectives.vue).
- **Requirement / prerequisite:** A condition to unlock a quest. A quest prerequisite is another
  quest with a required status; the trader filter instead groups quests by who issues them.
  See [task filtering](../app/composables/useTaskFiltering.ts) and [quest types](../app/types/tarkov.ts).
- **Storyline:** The separate chapter tracker, not the trader quest list.
  See [`storyline.vue`](../app/pages/storyline.vue).
- **Needed Items:** Requirements from quests and hideout, not a record of the whole stash.
  The screenshot import is a way to review detected items there. See [stash import](systems/imports.md#stash-screenshot-import).

## Data and progress

- **Game mode / season:** PvP, PvE, and Seasonal PvP are modes. A season is a numbered run within
  Seasonal PvP, not another name for the mode. See [progress storage](systems/progress-storage.md#game-mode-and-seasonal-progress-storage).
- **Profile:** Specify which one: a Tracker progress profile (a save slot), a shared Tracker
  profile (a view of progress), or a Tarkov.dev profile (an upstream import source).
  See [game profiles](systems/progress-storage.md#game-profiles) and [imports](systems/imports.md).
- **Catalog / overlay:** The catalog is game data, such as quests and items, not player progress.
  The overlay adds corrections or missing records to upstream data. See [overlay and precompute](systems/overlay-and-precompute.md).
- **Live Sync / manual import:** Live Sync watches linked game folders for logs or position
  screenshots; manual import processes files the player selects once. Cloud saving is separate.
  See [imports](systems/imports.md) and [save terminology](../CONTEXT.md#language).
