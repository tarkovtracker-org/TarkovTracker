import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createTeamMapChannel,
  type TeamMapChannelState,
  type TeamMapEvent,
} from '@/features/maps/utils/teamMapChannel';
import { logger } from '@/utils/logger';
vi.mock('@/utils/logger', () => ({ logger: { warn: vi.fn(), debug: vi.fn() } }));
type Status = 'SUBSCRIBED' | 'CHANNEL_ERROR' | 'CLOSED';
interface FakeChannel {
  topic: string;
  options: unknown;
  handlers: Map<string, (message: { payload: unknown }) => void>;
  report: (status: Status, error?: Error) => void;
  send: ReturnType<typeof vi.fn>;
}
function setup(topics: (string | null | Error)[]) {
  const channels: FakeChannel[] = [];
  const states: TeamMapChannelState[] = [];
  const events: [TeamMapEvent, unknown][] = [];
  const onJoined = vi.fn();
  const removeChannel = vi.fn(async (_channel: unknown): Promise<'ok' | 'timed out'> => 'ok');
  const readTopic = vi.fn(async () => {
    const next = topics.length > 1 ? topics.shift()! : topics[0]!;
    if (next instanceof Error) throw next;
    return next;
  });
  const client = {
    realtime: {},
    removeChannel,
    channel: (topic: string, options: unknown) => {
      const fake: FakeChannel = {
        topic,
        options,
        handlers: new Map(),
        report: () => undefined,
        send: vi.fn(async () => 'ok'),
      };
      channels.push(fake);
      return Object.assign(fake, {
        on: (
          _type: string,
          { event }: { event: string },
          handler: (message: { payload: unknown }) => void
        ) => fake.handlers.set(event, handler),
        subscribe: (callback: FakeChannel['report']) => {
          fake.report = callback;
        },
      });
    },
  };
  const channel = createTeamMapChannel({
    getClient: () =>
      client as unknown as ReturnType<Parameters<typeof createTeamMapChannel>[0]['getClient']>,
    readTopic,
    onState: (state) => states.push(state),
    onJoined,
    onEvent: (event, payload) => events.push([event, payload]),
  });
  return { channel, channels, events, onJoined, readTopic, removeChannel, states };
}
const settle = () => vi.advanceTimersByTimeAsync(0);
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());
describe('team map channel', () => {
  it('joins the private topic the server named and relays its events', async () => {
    const { channel, channels, events, onJoined, states } = setup(['team-map:one']);
    await channel.refresh();
    expect(channels[0]!.topic).toBe('team-map:one');
    expect(channels[0]!.options).toEqual({ config: { private: true } });
    channel.send('position', { early: true });
    expect(channels[0]!.send).not.toHaveBeenCalled();
    channels[0]!.report('SUBSCRIBED');
    expect(states.at(-1)).toBe('connected');
    expect(onJoined).toHaveBeenCalledTimes(1);
    channel.send('position', { x: 1 });
    expect(channels[0]!.send).toHaveBeenCalledWith({
      type: 'broadcast',
      event: 'position',
      payload: { x: 1 },
    });
    channels[0]!.handlers.get('clear')!({ payload: { v: 1 } });
    expect(events).toEqual([['clear', { v: 1 }]]);
    await channel.refresh();
    expect(channels).toHaveLength(1);
    channel.stop();
    expect(states.at(-1)).toBe('idle');
  });
  it('stays out while nobody in the team supports and leaves when support ends', async () => {
    const { channel, channels, removeChannel, states } = setup([null, 'team-map:one', null]);
    await channel.refresh();
    expect(channels).toHaveLength(0);
    expect(states).toEqual(['locked']);
    await channel.refresh();
    channels[0]!.report('SUBSCRIBED');
    await channel.refresh();
    expect(states.at(-1)).toBe('locked');
    expect(removeChannel).toHaveBeenCalledTimes(1);
  });
  it('moves to the new topic after the roster changes and ignores the old one', async () => {
    const { channel, channels, events, states } = setup(['team-map:one', 'team-map:two']);
    await channel.refresh();
    channels[0]!.report('SUBSCRIBED');
    await channel.refresh();
    expect(channels[1]!.topic).toBe('team-map:two');
    channels[0]!.handlers.get('position')!({ payload: {} });
    channels[0]!.report('CLOSED');
    expect(events).toEqual([]);
    expect(states.at(-1)).toBe('connecting');
  });
  it('sends nothing to the previous topic while a changed roster is checked', async () => {
    const { channel, channels, states } = setup([
      'team-map:one',
      new Error('offline'),
      'team-map:two',
    ]);
    await channel.refresh();
    channels[0]!.report('SUBSCRIBED');
    const pending = channel.restart();
    channel.send('position', { x: 1 });
    await pending;
    channel.send('position', { x: 2 });
    expect(channels[0]!.send).not.toHaveBeenCalled();
    expect(states.at(-1)).toBe('error');
    await vi.advanceTimersByTimeAsync(30_000);
    expect(channels[1]!.topic).toBe('team-map:two');
  });
  it('leaves an occupied topic again until it is free to rejoin', async () => {
    const { channel, channels, removeChannel, states } = setup(['team-map:one']);
    removeChannel.mockResolvedValueOnce('timed out');
    await channel.refresh();
    channels[0]!.report('CLOSED');
    await vi.advanceTimersByTimeAsync(30_000);
    expect(channels).toHaveLength(1);
    expect(states.at(-1)).toBe('error');
    await vi.advanceTimersByTimeAsync(30_000);
    expect(removeChannel).toHaveBeenCalledTimes(2);
    expect(channels).toHaveLength(2);
  });
  it('leaves an occupied topic again after another topic was joined in between', async () => {
    const { channel, channels, removeChannel, states } = setup([
      'team-map:one',
      'team-map:two',
      'team-map:one',
    ]);
    removeChannel.mockResolvedValueOnce('timed out');
    await channel.refresh();
    await channel.restart();
    expect(channels[1]!.topic).toBe('team-map:two');
    await channel.restart();
    expect(states.at(-1)).toBe('error');
    await vi.advanceTimersByTimeAsync(30_000);
    expect(channels[2]?.topic).toBe('team-map:one');
  });
  it('asks for the topic again after a refused join', async () => {
    const { channel, channels, states } = setup(['team-map:one', 'team-map:two']);
    await channel.refresh();
    channels[0]!.report('CHANNEL_ERROR', new Error('refused'));
    expect(states.at(-1)).toBe('error');
    await vi.advanceTimersByTimeAsync(30_000);
    expect(channels[1]!.topic).toBe('team-map:two');
    channels[1]!.report('SUBSCRIBED');
    expect(states.at(-1)).toBe('connected');
  });
  it('rebuilds a refused channel even when its topic is unchanged', async () => {
    const { channel, channels } = setup(['team-map:one']);
    await channel.refresh();
    channels[0]!.report('CLOSED');
    await vi.advanceTimersByTimeAsync(30_000);
    expect(channels).toHaveLength(2);
  });
  it('keeps a working connection through a failed check and tries again', async () => {
    const { channel, channels, readTopic, states } = setup([
      'team-map:one',
      new Error('offline'),
      'team-map:one',
    ]);
    await channel.refresh();
    channels[0]!.report('SUBSCRIBED');
    await channel.refresh();
    expect(states.at(-1)).toBe('connected');
    await vi.advanceTimersByTimeAsync(30_000);
    expect(readTopic).toHaveBeenCalledTimes(3);
    expect(channels).toHaveLength(1);
  });
  it('sends a position only once the server confirmed the topic', async () => {
    const { channel, channels } = setup(['a', 'a', 'b']);
    await channel.refresh();
    channels[0]!.report('SUBSCRIBED');
    const read = vi.fn(() => ({ x: 1 }));
    await channel.sendConfirmed('position', read);
    expect(channels[0]!.send).toHaveBeenCalledTimes(1);
    await channel.sendConfirmed('position', read);
    expect(channels[0]!.send).toHaveBeenCalledTimes(1);
    expect(channels[1]!.topic).toBe('b');
    expect(read).toHaveBeenCalledTimes(1);
  });
  it('sends nothing when the check fails', async () => {
    const { channel, channels } = setup(['a', new Error('offline')]);
    await channel.refresh();
    channels[0]!.report('SUBSCRIBED');
    await channel.sendConfirmed('position', () => ({ x: 1 }));
    expect(channels[0]!.send).not.toHaveBeenCalled();
  });
  it('rechecks the latest position after a failed access check without replaying a stale payload', async () => {
    const { channel, channels } = setup(['a', new Error('offline'), 'a']);
    await channel.refresh();
    channels[0]!.report('SUBSCRIBED');
    let point = { x: 1 };
    await channel.sendConfirmed('position', () => point);
    point = { x: 2 };
    await vi.advanceTimersByTimeAsync(30_000);
    expect(channels[0]!.send).toHaveBeenCalledExactlyOnceWith({
      type: 'broadcast',
      event: 'position',
      payload: point,
    });
  });
  it('keeps the topic a refusal names out of the log', async () => {
    const { channel, channels } = setup(['team-map:secret:hash']);
    await channel.refresh();
    channels[0]!.report('CHANNEL_ERROR', new Error('refused: team-map:secret:hash'));
    expect(JSON.stringify(vi.mocked(logger.warn).mock.calls)).not.toContain('secret');
  });
  it('does not join after it was stopped during the check', async () => {
    const { channel, channels, states } = setup(['team-map:one']);
    const pending = channel.refresh();
    channel.stop();
    await pending;
    await settle();
    expect(channels).toHaveLength(0);
    expect(states).toEqual(['idle']);
  });
  it('leaves once when removing the channel reports it closed straight away', async () => {
    const { channel, channels, removeChannel, states } = setup(['team-map:one', 'team-map:two']);
    await channel.refresh();
    channels[0]!.report('SUBSCRIBED');
    // The SDK can run the status callback inside `removeChannel`.
    removeChannel.mockImplementation((_channel: unknown) => {
      channels[0]!.report('CLOSED');
      return Promise.resolve('ok' as const);
    });
    await channel.restart();
    expect(removeChannel).toHaveBeenCalledTimes(1);
    expect(channels.map(({ topic }) => topic)).toEqual(['team-map:one', 'team-map:two']);
    expect(states).not.toContain('error');
  });
});
