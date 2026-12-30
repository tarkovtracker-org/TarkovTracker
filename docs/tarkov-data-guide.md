# Tarkov data guide

How to get game data and player progress for a feature or a prototype. The details live in
[game data](systems/game-data.md), the [API reference](api.md) and the live specifications.

## Pick the source

| You are building                           | Game data                    | Player progress                                         |
| ------------------------------------------ | ---------------------------- | ------------------------------------------------------- |
| A feature inside TarkovTracker             | `useMetadataStore()`         | The progress stores in the [domain map](domain-map.md)  |
| A server route or adapter in this repo     | `@/server/utils/tarkov-json` | See the [API ownership rules](api-ownership.md)         |
| A separate prototype, script or other tool | `https://json.tarkov.dev`    | `https://api.tarkovtracker.org` with the player's token |

Inside the site, never call `json.tarkov.dev` or `api.tarkovtracker.org` from a component. The
stores already apply the player's mode, language and data corrections. The site's own
`/api/tarkov/*` routes are internal and can change, so other tools shouldn't use them. Don't use the
older `api.tarkov.dev` GraphQL API here.

## Tarkov.dev JSON

Requests are plain `GET`s with no key: `https://json.tarkov.dev/<mode>/<feed>`.

- **Modes:** `regular` (PvP), `pve` and `pvp-season` (Seasonal).
- **Feeds this repo reads:** `tasks`, `maps`, `items`, `hideout`, `traders`, `barters` and
  `crafts`, plus `season` under `pvp-season` only.
- **Text:** add a language, such as `tasks_en`.

Some feeds are large (`items` is over 15 MB and `maps` is about 10 MB). Save them to a file and read
the parts you need. Don't print one into an agent's context or download it on every run.

Records sit under `data`, usually as an object keyed by ID. Names and descriptions are keys into the
language feed:

```js
const base = 'https://json.tarkov.dev/regular';
const get = async (feed) => (await (await fetch(`${base}/${feed}`)).json()).data;
const [{ tasks }, text] = await Promise.all([get('tasks'), get('tasks_en')]);
const task = Object.values(tasks).find((entry) => text[entry.name] === 'Provide Viewership');
for (const objective of task.objectives) {
  const spots = (objective.zones ?? []).map((zone) => zone.position);
  console.log(objective.type, text[objective.description], spots);
}
```

### Locations

| Need                         | Field                                                              |
| ---------------------------- | ------------------------------------------------------------------ |
| Where to go for an objective | `objective.zones[]`: `map`, `position`, `outline`, `top`, `bottom` |
| Where a quest item can be    | `objective.possibleLocations[]`: `map`, `positions[]`              |
| Player spawns on a map       | `map.spawns[]` with `pmc` in `sides`                               |
| Extracts                     | `map.extracts[]`: `position`, `faction` (`pmc`, `scav`, `shared`)  |
| Keys for a task              | `task.neededKeys`, `objective.requiredKeys`                        |

`x` and `z` are the position on the ground, and `y` is height. Zones and locations use map IDs, so
match them with `map.id`. An objective can have several zones or none, and one place can appear on
two versions of a map. Straight-line distance ignores walls, floors and locked doors. Say so
wherever a feature shows a route.

In the site, map drawing goes through [`mapCoordinates.ts`](../app/utils/mapCoordinates.ts) and
[`mapLocations.ts`](../app/utils/maps/mapLocations.ts), which handle rotation, floors and bad data.

### Rules that catch people out

- Match by ID. Names change with language and can repeat.
- Read each mode's own feed. Tasks and requirements differ between them.
- Don't copy feed data into the repository. It changes with game patches.
- Handle missing fields and unknown objective types without breaking the page.

## TarkovTracker progress API

For tools outside the site. The [interactive docs](https://api.tarkovtracker.org/docs) and
[OpenAPI file](https://api.tarkovtracker.org/openapi.json) are the contract, so read them before
writing a client.

| Request                                                | Permission |
| ------------------------------------------------------ | ---------- |
| `GET /token`, `GET /progress`                          | `GP`       |
| `GET /team/progress`                                   | `TP`       |
| `POST /progress/task/{taskId}`, `POST /progress/tasks` | `WP`       |
| `POST /progress/task/objective/{objectiveId}`          | `WP`       |
| `POST /progress/level/{level}`                         | `WP`       |

- The player creates a token in **Settings → API**. Each token belongs to one mode (`PVP_`, `PVE_`
  or `SZN_`). Ask only for the permissions you need; reading progress needs `GP`.
- Send `Authorization: Bearer <token>` and a `User-Agent` that names your tool.
- Keep the token in an environment variable. Never put it in code, a URL, a screenshot or a chat.
- Poll at most once a minute and send `If-None-Match`. Daily limits are in the
  [API reference](api.md#rate-limits-api-gateway).
- Writes change the player's real progress, so test with reads or sample data.

```js
const response = await fetch('https://api.tarkovtracker.org/progress', {
  headers: {
    Authorization: `Bearer ${process.env.TARKOVTRACKER_TOKEN}`,
    'User-Agent': 'my-tarkov-tool/1.0',
  },
});
```

Changes to this API belong in
[TarkovTracker-API](https://github.com/tarkovtracker-org/TarkovTracker-API).
