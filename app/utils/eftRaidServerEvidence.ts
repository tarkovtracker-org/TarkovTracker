interface RaidCandidateIdentity {
  at: number;
  raid: { raidId: string; location: string };
}
export interface EftRaidServerEndpoint {
  ip: string;
  port: number;
}
export function parseRaidIpv4(ip: string): number | null {
  const chunks = ip.split('.');
  if (chunks.length !== 4) return null;
  let result = 0;
  for (const chunk of chunks) {
    if (!/^(?:0|[1-9]\d{0,2})$/.test(chunk) || Number(chunk) > 255) return null;
    result = result * 256 + Number(chunk);
  }
  return result;
}
function isOnlineCandidate(message: string) {
  return /\bRaidMode:\s*Online\s*(?:,|$)/i.test(message);
}
function readPort(message: string) {
  const port = Number(/\bPort:\s*(\d{1,5})\s*(?:,|$)/i.exec(message)?.[1]);
  return port > 0 && port <= 65535 ? port : null;
}
function readIpv4(message: string) {
  const ip = /\bIp:\s*(\d{1,3}(?:\.\d{1,3}){3})\s*(?:,|$)/i.exec(message)?.[1];
  if (!ip || /^(?:0|127)\./.test(ip)) return null;
  const ipv4 = parseRaidIpv4(ip);
  return ipv4 !== null && ipv4 < 224 * 2 ** 24 ? ip : null;
}
function readEndpoint(message: string): EftRaidServerEndpoint | null {
  if (!isOnlineCandidate(message)) return null;
  const ip = readIpv4(message);
  const port = readPort(message);
  return ip && port ? { ip, port } : null;
}
function candidateKey(candidate: RaidCandidateIdentity | null): string | null {
  if (!candidate) return null;
  return `${candidate.at}:${candidate.raid.raidId}:${candidate.raid.location}`;
}
/** A single tab-local candidate, kept separate from shared raid state and the signal journal. */
export function createEftRaidServerEvidence() {
  let since: number | null = null;
  let record: { key: string; at: number; endpoint: EftRaidServerEndpoint | null } | null = null;
  function clear() {
    record = null;
  }
  function setEnabled(enabled: boolean) {
    since = enabled ? Date.now() : null;
    clear();
  }
  function observe(signal: RaidCandidateIdentity, message: string) {
    if (since === null || signal.at < since || (record && signal.at < record.at)) return;
    record = { key: candidateKey(signal)!, at: signal.at, endpoint: readEndpoint(message) };
  }
  function reconcile(candidate: RaidCandidateIdentity | null) {
    if (record?.key !== candidateKey(candidate)) clear();
  }
  function get(candidate: RaidCandidateIdentity | null) {
    if (!record || record.key !== candidateKey(candidate)) return null;
    return record.endpoint;
  }
  return { observe, clear, reconcile, setEnabled, get };
}
