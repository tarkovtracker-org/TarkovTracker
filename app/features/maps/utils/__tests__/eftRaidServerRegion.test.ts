import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  decodeRaidServerRegionIndex,
  loadRaidServerRegionIndex,
} from '@/features/maps/utils/eftRaidServerRegion';
import { parseRaidIpv4 } from '@/utils/eftRaidServerEvidence';
const assetPath = resolve(process.cwd(), 'public/raid-server/db-ip-2026-12.v1.bin');
const asset = () => new Uint8Array(readFileSync(assetPath));
afterEach(() => {
  vi.unstubAllGlobals();
});
describe('browser region asset', () => {
  it('keeps the versioned snapshot within budget and decodes it successfully', () => {
    const compressed = asset();
    expect(compressed.length).toBeLessThan(1024 ** 2);
    const lookup = decodeRaidServerRegionIndex(gunzipSync(compressed));
    // December DB-IP vendor boundary: first mapped public IPv4 range is Australia.
    expect(lookup(2 ** 24)).toEqual({ country: 'AU', usRegion: null });
    expect(lookup(0)).toBeNull();
  });
  it('does not borrow a nearby row when the address is in an unmapped gap', () => {
    const labels = new TextEncoder().encode('[["US","west"],["JP",""]]');
    const lookup = decodeRaidServerRegionIndex(
      new Uint8Array([labels.length, ...labels, 1, 2, 0, 2, 3, 1])
    );
    expect(lookup(3)).toEqual({ country: 'US', usRegion: 'west' });
    expect(lookup(4)).toBeNull();
    expect(lookup(5)).toBeNull();
    expect(lookup(6)).toEqual({ country: 'JP', usRegion: null });
    expect(lookup(10)).toBeNull();
  });
  it('requests one fixed asset without passing the server address or credentials', async () => {
    const response = new Response(asset());
    const fetch = vi.fn().mockResolvedValue(response);
    vi.stubGlobal('fetch', fetch);
    expect(fetch).not.toHaveBeenCalled();
    const lookup = await loadRaidServerRegionIndex();
    lookup(parseRaidIpv4('198.51.100.42')!);
    await loadRaidServerRegionIndex();
    expect(fetch).toHaveBeenCalledExactlyOnceWith('/raid-server/db-ip-2026-12.v1.bin', {
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
    });
  });
});
