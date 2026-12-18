# Armor plate rankings

Resources → Armor Plates ranks the catalog's removable plates by class and supported position.
It reuses the mode-aware localized full item catalog through `/api/tarkov/items`. Include only
upstream items typed `armorPlate`; the broader armor-attachment shape also covers other equipment.
Classes 1–6 are shown even when a class has no plates. The product name is not the armor class.

- Movement, turning and ergonomics are signed fractional modifiers in the catalog, displayed as
  percentages. Weight is per plate in kilograms; armor points are the plate's listed durability.
- Positions come from the catalog's stable carrier slot IDs and allowed-plate lists. Unmapped
  plates may fall back to raw plate-zone identifiers where available. A front/back result means the
  plate can be used in either position when the carrier is compatible, not that one plate protects
  both. The carrier filter uses each slot's allowed plate list to show exact catalog compatibility;
  the tool does not infer hitbox size or the carrier’s soft armor.
- The adjusted-durability proxy is listed HP ÷ material destructibility. Compare within the same
  armor class and position; the proxy does not model rounds stopped, penetration, or blunt damage.
- Repair rankings use the midpoint of the material's base range; both endpoints are displayed.
  Kit and trader maximum-durability loss ranges are independent, and they do not predict actual points lost in a repair.
  Missing values sort last in either direction. Rows remain grouped by armor class. Each stat
  bolds the best matching value and ties in that class, independent of the sort direction. See the [ranking implementation](../app/features/resources/armorPlates.ts).

The catalog projection does not include the armor material table. When material coefficients change,
refresh the small lookup in `app/features/resources/armorPlates.ts` from
[`data.armorMaterials` in the Tarkov.dev JSON catalog](https://json.tarkov.dev/regular/items).
Validate destructibility, full trader/kit range bounds, and current item examples in the
armor-plates unit tests. Last checked 2026-12-17. No prices, game files, or account data are required.
