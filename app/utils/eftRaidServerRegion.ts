const ASSET = '/raid-server/db-ip-2026-12.v1.bin';
const MAX_RANGE_BYTES = 3 * 1024 * 1024;
const MAX_IPV4 = 0xffffffff;
const US_REGIONS = ['west', 'midwest', 'south', 'northeast'] as const;
type UsRegion = (typeof US_REGIONS)[number];
interface RegionLabel {
  country: string;
  usRegion: UsRegion | null;
}
function makeVarintReader(bytes: Uint8Array) {
  let offset = 0;
  function read() {
    let value = 0;
    for (let factor = 1; factor <= 2 ** 28; factor *= 128) {
      const unit = bytes[offset++];
      if (unit === undefined) throw new Error('Incomplete region range');
      value += (unit % 128) * factor;
      if (unit < 128) return value;
    }
    throw new Error('Invalid region range');
  }
  function text(size: number) {
    const end = offset + size;
    if (end > bytes.length) throw new Error('Incomplete region labels');
    const value = new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(offset, end));
    offset = end;
    return value;
  }
  return { read, text, remaining: () => bytes.length - offset };
}
function readLabel(value: unknown): RegionLabel {
  if (!Array.isArray(value) || value.length !== 2) throw new Error('Invalid region label');
  const [country, subdivision] = value;
  if (typeof country !== 'string' || !/^[A-Z]{2}$/.test(country)) {
    throw new Error('Invalid region country');
  }
  const usRegion =
    country === 'US' ? (US_REGIONS.find((name) => name === subdivision) ?? null) : null;
  return { country, usRegion };
}
function unpackRangeLabels(reader: ReturnType<typeof makeVarintReader>) {
  const labels: unknown = JSON.parse(reader.text(reader.read()));
  if (!Array.isArray(labels) || !labels.length || labels.length > 32767) {
    throw new Error('Invalid region label list');
  }
  return labels.map(readLabel);
}
function readRanges(reader: ReturnType<typeof makeVarintReader>, labelCount: number) {
  const ranges = new Uint32Array(reader.remaining());
  let count = 0;
  let next = 0;
  while (reader.remaining()) {
    const start = next + reader.read();
    const end = start + reader.read();
    const label = reader.read();
    if (end > MAX_IPV4 || label >= labelCount) throw new Error('Invalid region bounds');
    ranges[count++] = start;
    ranges[count++] = end;
    ranges[count++] = label;
    next = end + 1;
  }
  return ranges.subarray(0, count);
}
export function decodeRaidServerRegionIndex(bytes: Uint8Array) {
  if (bytes.length > MAX_RANGE_BYTES) throw new Error('Region index too large');
  const reader = makeVarintReader(bytes);
  const labels = unpackRangeLabels(reader);
  const ranges = readRanges(reader, labels.length);
  return (ip: number): RegionLabel | null => {
    let low = 0;
    let high = ranges.length / 3 - 1;
    while (low <= high) {
      const mid = Math.floor((low + high) / 2);
      const i = mid * 3;
      if (ip < ranges[i]!) high = mid - 1;
      else if (ip > ranges[i + 1]!) low = mid + 1;
      else return labels[ranges[i + 2]!] ?? null;
    }
    return null;
  };
}
async function readBoundedIndex(response: ReadableStream<BufferSource>) {
  const reader = response.pipeThrough(new DecompressionStream('gzip')).getReader();
  const bytes = new Uint8Array(MAX_RANGE_BYTES);
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return bytes.subarray(0, length);
      if (length + value.length > bytes.length) throw new Error('Region index too large');
      bytes.set(value, length);
      length += value.length;
    }
  } finally {
    await reader.cancel();
  }
}
let index: Promise<ReturnType<typeof decodeRaidServerRegionIndex>> | null = null;
async function downloadIndex() {
  const response = await fetch(ASSET, {
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
  });
  if (!response.ok || !response.body) throw new Error('Region data unavailable');
  return decodeRaidServerRegionIndex(await readBoundedIndex(response.body));
}
export function loadRaidServerRegionIndex() {
  index ??= downloadIndex().catch((error: unknown) => {
    index = null;
    throw error;
  });
  return index;
}
