// Run from the repo root. Review changed map keys and height ranges alongside mapFloors.json.
import { writeFile } from 'node:fs/promises';
import { format, resolveConfig } from 'prettier';
const revision = '1ad8184dd784a878235ce7be2445e0b1e0c49934';
const source = `https://raw.githubusercontent.com/the-hideout/tarkov-dev/${revision}/src/data/maps.json`;
const response = await fetch(source);
if (!response.ok) throw new Error(`Cannot fetch ${source}: ${response.status}`);
const maps = (await response.json()).flatMap((entry) => entry.maps);
const landmarks = Object.fromEntries(
  maps
    .filter((map) => map.projection === 'interactive' && map.labels?.length)
    .map(({ key, labels }) => [key === 'the-lab' ? 'lab' : key.replaceAll('-', ''), labels])
);
const filepath = 'app/data/mapLandmarks.json';
await writeFile(
  filepath,
  await format(JSON.stringify(landmarks), { ...(await resolveConfig(filepath)), filepath })
);
