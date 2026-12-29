/** The ammo page displays calibers with × while item names often use x. */
export const normalizeSearchText = (value: string) => value.toLowerCase().replaceAll('×', 'x');
function normalize(str: string): string {
  return normalizeSearchText(str)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}
const MAX_INITIALISM_LENGTH = 6;
function getInitialism(text: string): string {
  return (text.match(/[\p{L}\p{N}]+/gu) ?? []).map((word) => word[0]).join('');
}
interface SubsequenceMatch {
  gapCount: number;
  consecutiveCount: number;
}
const NO_SUBSEQUENCE_MATCH: SubsequenceMatch = {
  gapCount: Number.POSITIVE_INFINITY,
  consecutiveCount: 0,
};
/** Greedily matches each later query character at its first occurrence after the previous match. */
function greedyMatchPositions(text: string, query: string, startIndex: number): number[] | null {
  const positions = [startIndex];
  for (let queryIndex = 1; queryIndex < query.length; queryIndex++) {
    const position = text.indexOf(query[queryIndex]!, positions[queryIndex - 1]! + 1);
    if (position === -1) return null;
    positions.push(position);
  }
  return positions;
}
/** Counts the longest run of matched positions that are adjacent in the text. */
function longestConsecutiveRun(positions: number[]): number {
  let longest = 1;
  let current = 1;
  for (let index = 1; index < positions.length; index++) {
    current = positions[index] === positions[index - 1]! + 1 ? current + 1 : 1;
    longest = Math.max(longest, current);
  }
  return longest;
}
/** Measures the greedy match that starts at one occurrence of the first query character. */
function matchSubsequenceFrom(
  text: string,
  query: string,
  startIndex: number
): SubsequenceMatch | null {
  const positions = greedyMatchPositions(text, query, startIndex);
  if (!positions) return null;
  return {
    gapCount: positions[positions.length - 1]! - startIndex + 1 - query.length,
    consecutiveCount: longestConsecutiveRun(positions),
  };
}
/** Prefers fewer skipped characters, then a longer consecutive run. */
function isBetterSubsequenceMatch(candidate: SubsequenceMatch, best: SubsequenceMatch): boolean {
  return (
    candidate.gapCount < best.gapCount ||
    (candidate.gapCount === best.gapCount && candidate.consecutiveCount > best.consecutiveCount)
  );
}
/** Finds the most compact match across every occurrence of the first query character. */
function bestSubsequenceMatch(text: string, query: string): SubsequenceMatch {
  const first = query.charAt(0);
  let best = NO_SUBSEQUENCE_MATCH;
  for (let start = text.indexOf(first); start !== -1; start = text.indexOf(first, start + 1)) {
    const candidate = matchSubsequenceFrom(text, query, start);
    if (candidate && isBetterSubsequenceMatch(candidate, best)) best = candidate;
  }
  return best;
}
function getSubsequenceScore(text: string, query: string): number {
  const { gapCount, consecutiveCount } = bestSubsequenceMatch(text, query);
  const maxGapCount = Math.max(2, Math.floor(query.length / 2));
  if (gapCount > maxGapCount) return 0;
  const compactness = query.length / (query.length + gapCount);
  const consecutiveRatio = consecutiveCount / query.length;
  return 0.3 + compactness * 0.175 + consecutiveRatio * 0.175;
}
export function fuzzyMatch(text: string, query: string): boolean {
  const queryLower = normalize(query).trim();
  if (!queryLower) return true;
  if (!text) return false;
  const textLower = normalize(text);
  if (textLower.includes(queryLower)) return true;
  const words = queryLower.split(/\s+/).filter(Boolean);
  if (words.length > 1) {
    return words.every((word) => textLower.includes(word));
  }
  const initialism = getInitialism(textLower);
  if (queryLower.length <= MAX_INITIALISM_LENGTH && initialism.startsWith(queryLower)) return true;
  return getSubsequenceScore(textLower, queryLower) > 0;
}
export function fuzzyMatchScore(text: string, query: string): number {
  const queryLower = normalize(query).trim();
  if (!queryLower) return 1;
  if (!text) return 0;
  const textLower = normalize(text);
  if (textLower === queryLower) return 1;
  if (textLower.startsWith(queryLower)) return 0.9;
  if (textLower.includes(queryLower)) return 0.8;
  const words = queryLower.split(/\s+/).filter(Boolean);
  if (words.length > 1) {
    return words.every((word) => textLower.includes(word)) ? 0.7 : 0;
  }
  const initialism = getInitialism(textLower);
  if (queryLower.length <= MAX_INITIALISM_LENGTH && initialism.startsWith(queryLower)) return 0.7;
  return getSubsequenceScore(textLower, queryLower);
}
