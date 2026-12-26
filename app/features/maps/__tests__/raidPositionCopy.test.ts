import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { raidStatusLabelKey } from '@/features/maps/utils/raidStatusLabelKey';
// Read the source text: the i18n plugin compiles imported locale JSON into message ASTs.
const en = JSON.parse(readFileSync('app/locales/en.json', 'utf-8'));
const position = en.maps.raid_position;
describe('screenshot position copy', () => {
  it('labels a watching screenshot folder without calling it live', () => {
    expect(raidStatusLabelKey('watching')).toBe('maps.raid_position.status_watching');
    expect(position.status_watching).toBe('Watching folder');
    expect(raidStatusLabelKey('paused')).toBe('app_bar.log_sync.status.paused');
  });
  it.each([
    position.screenshot_instructions,
    position.update_note,
    en.settings.raid_position.screenshot_description,
  ])('says updates need a new screenshot: %s', (copy) => {
    expect(copy).toMatch(/only when you take a new screenshot; (it’s )?not automatic tracking/i);
  });
  it('never describes the position as live or in-raid tracking', () => {
    const copy = [
      ...Object.values(position).filter((value) => typeof value === 'string'),
      ...Object.values<string>(en.app_bar.log_sync.screenshots),
      en.app_bar.log_sync.summary_screenshot_position,
    ].join('\n');
    expect(copy).not.toMatch(/\blive (in-raid )?(position|location|tracking)|position tracking/i);
    expect(position.screenshot_title).toBe('Screenshot position');
  });
});
