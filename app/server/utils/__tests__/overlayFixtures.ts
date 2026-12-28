import { createHash } from 'node:crypto';
export const testOverlayEditions = {
  standard: {
    title: 'Standard',
    value: 1,
    defaultStashLevel: 1,
    defaultCultistCircleLevel: 0,
    traderRepBonus: {},
  },
};
/** A neutral sidecar with a valid content digest, as the overlay repository publishes it. */
export const signedNeutralOverlay = (sections: Record<string, unknown> = {}) => {
  const unsigned = {
    editions: testOverlayEditions,
    ...sections,
    schemaVersion: 1,
    $strings: { en: {} },
    $localeTargets: {},
    $source: { version: '1', generated: '2026-11-06', sha256: 'release-sha' },
    $meta: { version: '1', generated: '2026-11-06' },
  };
  const sha256 = createHash('sha256')
    .update(JSON.stringify(unsigned, null, 2))
    .digest('hex');
  return { ...unsigned, $meta: { ...unsigned.$meta, sha256 } };
};
