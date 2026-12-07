import { cleanup, render, waitFor } from '@testing-library/react-native';
import { StrictMode } from 'react';
import { useDeeplink } from '../hooks';
import type { DeeplinkHandler } from '../types';
import {
  WiseTrackProvider,
  type WiseTrackProviderConfig,
} from '../WiseTrackProvider';

type Link = { uri: string; isDeferred: boolean };

const mockSdk = {
  /** Handlers added with `addDeeplinkListener` and not yet removed. */
  listeners: new Set<DeeplinkHandler>(),
  initialized: false,
  /** Emitted from `init()`. */
  openingLink: null as Link | null,
  /** Links emitted with no listener, held until one is added. */
  pending: [] as Link[],
  addDeeplinkListener: jest.fn((handler: DeeplinkHandler) => {
    mockSdk.listeners.add(handler);
    for (const link of mockSdk.pending.splice(0)) {
      handler(link.uri, link.isDeferred);
    }
    return () => {
      mockSdk.listeners.delete(handler);
    };
  }),
};

/** Matches the core SDK: a link with no listener is held in memory. */
function mockEmit(uri: string, isDeferred: boolean) {
  if (mockSdk.listeners.size > 0) {
    for (const listener of [...mockSdk.listeners]) {
      listener(uri, isDeferred);
    }
  } else {
    mockSdk.pending.push({ uri, isDeferred });
  }
}

jest.mock('../WiseTrack', () => ({
  hasStarted: () => mockSdk.initialized,
  addStartedListener: () => () => {},
  WiseTrack: {
    init: () => {
      mockSdk.initialized = true;
      const link = mockSdk.openingLink;
      mockSdk.openingLink = null;
      if (link) mockEmit(link.uri, link.isDeferred);
      return Promise.resolve();
    },
    addDeeplinkListener: (handler: DeeplinkHandler) =>
      mockSdk.addDeeplinkListener(handler),
  },
}));

jest.mock('../logger', () => ({
  logger: { warn: jest.fn(), error: jest.fn() },
}));

const config: WiseTrackProviderConfig = {
  appToken: 'token',
  clientSecret: 'secret',
};

const openingLink = 'https://example.com/welcome?wt_click_id=abc';

function resetSdk() {
  mockSdk.listeners.clear();
  mockSdk.initialized = false;
  mockSdk.openingLink = null;
  mockSdk.pending = [];
  mockSdk.addDeeplinkListener.mockClear();
}

beforeEach(resetSdk);
afterEach(cleanup);

function Probe({
  onLink,
}: {
  onLink: (uri: string, isDeferred: boolean) => void;
}) {
  useDeeplink(onLink);
  return null;
}

describe('deeplinks', () => {
  it('still delivers to useDeeplink when onDeeplink throws', async () => {
    const seen: string[] = [];
    render(
      <WiseTrackProvider
        config={config}
        onDeeplink={() => {
          throw new Error('navigator not ready');
        }}
      >
        <Probe onLink={(uri) => seen.push(uri)} />
      </WiseTrackProvider>
    );

    await waitFor(() => expect(mockSdk.listeners.size).toBe(1));
    mockEmit(openingLink, false);
    expect(seen).toEqual([openingLink]);
  });

  it('keeps delivering held links when one subscriber throws', async () => {
    const seen: string[] = [];
    const view = render(
      <WiseTrackProvider config={config}>{null}</WiseTrackProvider>
    );

    await waitFor(() => expect(mockSdk.listeners.size).toBe(1));
    mockEmit('https://example.com/a', false);
    mockEmit('https://example.com/b', false);

    view.rerender(
      <WiseTrackProvider config={config}>
        <Probe
          onLink={(uri) => {
            seen.push(uri);
            if (uri.endsWith('/a')) throw new Error('bad link');
          }}
        />
      </WiseTrackProvider>
    );

    await waitFor(() =>
      expect(seen).toEqual(['https://example.com/a', 'https://example.com/b'])
    );
  });

  it('holds at most the latest 10 links for the first subscriber', async () => {
    const seen: string[] = [];
    const view = render(
      <WiseTrackProvider config={config}>{null}</WiseTrackProvider>
    );

    await waitFor(() => expect(mockSdk.listeners.size).toBe(1));
    for (let i = 0; i < 12; i++) mockEmit(`https://example.com/${i}`, false);

    view.rerender(
      <WiseTrackProvider config={config}>
        <Probe onLink={(uri) => seen.push(uri)} />
      </WiseTrackProvider>
    );

    await waitFor(() => expect(seen).toHaveLength(10));
    expect(seen[0]).toBe('https://example.com/2');
  });

  it('delivers a link that arrived before the subscriber, once', async () => {
    const seen: string[] = [];
    const view = render(
      <WiseTrackProvider config={config}>{null}</WiseTrackProvider>
    );

    await waitFor(() => expect(mockSdk.listeners.size).toBe(1));
    mockEmit(openingLink, false);
    expect(seen).toEqual([]);

    view.rerender(
      <WiseTrackProvider config={config}>
        <Probe onLink={(uri) => seen.push(uri)} />
      </WiseTrackProvider>
    );

    await waitFor(() => expect(seen).toEqual([openingLink]));
  });

  it('does not deliver the same link when the subscriber remounts', async () => {
    const seen: string[] = [];
    const onLink = (uri: string) => seen.push(uri);
    const view = render(
      <WiseTrackProvider config={config}>
        <Probe onLink={onLink} />
      </WiseTrackProvider>
    );

    await waitFor(() => expect(mockSdk.listeners.size).toBe(1));
    mockEmit(openingLink, true);
    expect(seen).toEqual([openingLink]);

    view.rerender(
      <WiseTrackProvider config={config}>{null}</WiseTrackProvider>
    );
    view.rerender(
      <WiseTrackProvider config={config}>
        <Probe onLink={onLink} />
      </WiseTrackProvider>
    );

    await Promise.resolve();
    expect(seen).toEqual([openingLink]);
  });

  it('calls the handler once under StrictMode when init emits the opening link', async () => {
    const seen: string[] = [];
    mockSdk.openingLink = { uri: openingLink, isDeferred: false };

    render(
      <StrictMode>
        <WiseTrackProvider config={config}>
          <Probe onLink={(uri) => seen.push(uri)} />
        </WiseTrackProvider>
      </StrictMode>
    );

    await waitFor(() => expect(seen).toEqual([openingLink]));
    expect(mockSdk.listeners.size).toBe(1);
  });

  it('delivers a link the SDK held before the provider mounted, once', async () => {
    const seen: string[] = [];
    mockEmit(openingLink, false);

    render(
      <WiseTrackProvider config={config}>
        <Probe onLink={(uri) => seen.push(uri)} />
      </WiseTrackProvider>
    );

    await waitFor(() => expect(seen).toEqual([openingLink]));
    expect(mockSdk.pending).toEqual([]);
  });

  it('delivers a link from an init that already finished, once', async () => {
    mockSdk.initialized = true;
    mockSdk.pending = [{ uri: openingLink, isDeferred: false }];
    const seen: string[] = [];
    const onDeeplink = jest.fn();

    render(
      <WiseTrackProvider config={config} onDeeplink={onDeeplink}>
        <Probe onLink={(uri) => seen.push(uri)} />
      </WiseTrackProvider>
    );

    await waitFor(() => expect(seen).toEqual([openingLink]));
    expect(onDeeplink).toHaveBeenCalledTimes(1);
    expect(onDeeplink).toHaveBeenCalledWith(openingLink, false);
  });

  it('calls the handler once under StrictMode for a link held by the SDK', async () => {
    mockSdk.initialized = true;
    mockSdk.pending = [{ uri: openingLink, isDeferred: true }];
    const seen: string[] = [];

    render(
      <StrictMode>
        <WiseTrackProvider config={config}>
          <Probe onLink={(uri) => seen.push(uri)} />
        </WiseTrackProvider>
      </StrictMode>
    );

    await waitFor(() => expect(seen).toEqual([openingLink]));
    await Promise.resolve();
    expect(seen).toEqual([openingLink]);
  });

  it('gives a pending link only to the first subscriber', async () => {
    const first: string[] = [];
    const second: string[] = [];
    const view = render(
      <WiseTrackProvider config={config}>{null}</WiseTrackProvider>
    );

    await waitFor(() => expect(mockSdk.listeners.size).toBe(1));
    mockEmit(openingLink, false);

    function Two() {
      useDeeplink((uri) => first.push(uri));
      useDeeplink((uri) => second.push(uri));
      return null;
    }

    view.rerender(
      <WiseTrackProvider config={config}>
        <Two />
      </WiseTrackProvider>
    );

    await waitFor(() => expect(first).toEqual([openingLink]));
    expect(second).toEqual([]);
  });

  it('delivers one link to onDeeplink and useDeeplink', async () => {
    const seen: string[] = [];
    const onDeeplink = jest.fn();

    render(
      <WiseTrackProvider config={config} onDeeplink={onDeeplink}>
        <Probe onLink={(uri) => seen.push(uri)} />
      </WiseTrackProvider>
    );

    await waitFor(() => expect(mockSdk.listeners.size).toBe(1));
    mockEmit(openingLink, true);

    expect(onDeeplink).toHaveBeenCalledTimes(1);
    expect(onDeeplink).toHaveBeenCalledWith(openingLink, true);
    expect(seen).toEqual([openingLink]);
  });

  it('ignores a link the SDK did not emit', async () => {
    const seen: string[] = [];

    render(
      <WiseTrackProvider config={config}>
        <Probe onLink={(uri) => seen.push(uri)} />
      </WiseTrackProvider>
    );

    await waitFor(() => expect(mockSdk.listeners.size).toBe(1));
    await Promise.resolve();

    expect(seen).toEqual([]);
  });

  it('removes the SDK listener when the provider unmounts', async () => {
    const seen: string[] = [];
    const onDeeplink = jest.fn();
    const view = render(
      <WiseTrackProvider config={config} onDeeplink={onDeeplink}>
        <Probe onLink={(uri) => seen.push(uri)} />
      </WiseTrackProvider>
    );

    await waitFor(() => expect(mockSdk.listeners.size).toBe(1));
    view.unmount();
    expect(mockSdk.listeners.size).toBe(0);

    mockEmit(openingLink, false);

    expect(seen).toEqual([]);
    expect(onDeeplink).not.toHaveBeenCalled();
    expect(mockSdk.pending).toEqual([{ uri: openingLink, isDeferred: false }]);
  });
});
