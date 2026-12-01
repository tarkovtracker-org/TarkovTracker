import twitchChannels from '@/features/leaderboards/twitch-channels.json';
export interface PlayerSocialLink {
  href: string;
  icon: string;
  platform: string;
  handle: string;
}
function isPlayerId(key: string): boolean {
  const id = Number(key);
  return Number.isSafeInteger(id) && id > 0 && String(id) === key;
}
function readTwitchLink([key, channel]: [string, unknown]): [number, PlayerSocialLink[]] {
  if (!isPlayerId(key) || typeof channel !== 'string' || !/^[a-z0-9_]{1,25}$/i.test(channel)) {
    throw new Error(`Invalid Twitch channel mapping for player ${key}`);
  }
  return [
    Number(key),
    [
      {
        href: `https://www.twitch.tv/${channel.toLowerCase()}`,
        icon: 'i-mdi-twitch',
        platform: 'Twitch',
        handle: `@${channel}`,
      },
    ],
  ];
}
export function readPlayerSocialLinks(data: unknown): Map<number, PlayerSocialLink[]> {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    throw new Error('Invalid Twitch channel mapping');
  }
  return new Map(Object.entries(data).map(readTwitchLink));
}
export const defaultPlayerSocialLinks = readPlayerSocialLinks(twitchChannels);
