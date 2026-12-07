import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { StrictMode, useState } from 'react';
import { Pressable, Text } from 'react-native';
import {
  useTracker,
  useTrackOnChange,
  useTrackOnMount,
  useTrackOnUnmount,
  useWiseTrack,
} from '../hooks';
import { logger } from '../logger';
import { RevenueCurrency, type WTScreen } from '../types';
import type { WTEvent } from '../WTEvent';
import {
  WiseTrackProvider,
  type WiseTrackProviderConfig,
} from '../WiseTrackProvider';

const mockSdk = {
  events: [] as WTEvent[],
  screens: [] as WTScreen[],
  initialized: false,
  startedListeners: new Set<(isStarted: boolean) => void>(),
  init: (): Promise<void> => {
    mockSdk.initialized = true;
    return Promise.resolve();
  },
  /** Matches `WiseTrack.clearDataAndStop()`. */
  stop: () => {
    mockSdk.initialized = false;
    mockSdk.startedListeners.forEach((listener) => listener(false));
  },
};

jest.mock('../WiseTrack', () => ({
  hasStarted: () => mockSdk.initialized,
  addStartedListener: (listener: (isStarted: boolean) => void) => {
    mockSdk.startedListeners.add(listener);
    return () => mockSdk.startedListeners.delete(listener);
  },
  WiseTrack: {
    init: () => mockSdk.init(),
    trackEvent: async (event: WTEvent) => {
      mockSdk.events.push(event);
    },
    trackScreen: async (screenData: WTScreen) => {
      mockSdk.screens.push(screenData);
    },
    addDeeplinkListener: () => () => {},
  },
}));

jest.mock('../logger', () => ({
  logger: { warn: jest.fn(), error: jest.fn() },
}));

const config: WiseTrackProviderConfig = {
  appToken: 'token',
  clientSecret: 'secret',
};

function resetSdk() {
  mockSdk.events.length = 0;
  mockSdk.screens.length = 0;
  mockSdk.initialized = false;
  mockSdk.startedListeners.clear();
  mockSdk.init = () => {
    mockSdk.initialized = true;
    return Promise.resolve();
  };
}

function eventNames() {
  return mockSdk.events.map((event) => event.name);
}

beforeEach(() => {
  resetSdk();
  jest.mocked(logger.warn).mockClear();
  jest.mocked(logger.error).mockClear();
});
afterEach(cleanup);

describe('lifecycle hooks', () => {
  it('fires useTrackOnMount once under StrictMode', async () => {
    function Probe() {
      useTrackOnMount((tracker) => tracker.trackEvent('mounted'));
      return null;
    }

    render(
      <StrictMode>
        <WiseTrackProvider config={config}>
          <Probe />
        </WiseTrackProvider>
      </StrictMode>
    );

    await waitFor(() => expect(eventNames()).toEqual(['mounted']));
  });

  it('fires useTrackOnChange once under StrictMode when fireOnMount is set', async () => {
    function Probe() {
      useTrackOnChange((tracker) => tracker.trackEvent('opened'), [], {
        fireOnMount: true,
      });
      return null;
    }

    render(
      <StrictMode>
        <WiseTrackProvider config={config}>
          <Probe />
        </WiseTrackProvider>
      </StrictMode>
    );

    await waitFor(() => expect(eventNames()).toEqual(['opened']));
  });

  it('fires useTrackOnUnmount once when the tree unmounts, including under StrictMode', async () => {
    function Probe() {
      useTrackOnUnmount((tracker) => tracker.trackEvent('gone'));
      return null;
    }

    const view = render(
      <StrictMode>
        <WiseTrackProvider config={config}>
          <Probe />
        </WiseTrackProvider>
      </StrictMode>
    );

    await Promise.resolve();
    expect(mockSdk.events).toEqual([]);

    view.unmount();

    await waitFor(() => expect(eventNames()).toEqual(['gone']));
  });

  it('skips a mount effect while enabled is false, then fires when it turns on', async () => {
    function Probe() {
      const [enabled, setEnabled] = useState(false);
      useTrackOnMount((tracker) => tracker.trackEvent('mounted'), { enabled });
      return (
        <Pressable role="button" onPress={() => setEnabled(true)}>
          <Text>enable</Text>
        </Pressable>
      );
    }

    render(
      <WiseTrackProvider config={config}>
        <Probe />
      </WiseTrackProvider>
    );

    await Promise.resolve();
    expect(mockSdk.events).toEqual([]);

    fireEvent.press(screen.getByRole('button', { name: 'enable' }));

    await waitFor(() => expect(eventNames()).toEqual(['mounted']));
  });

  it('does not fire an unmount effect that was disabled', async () => {
    function Probe() {
      useTrackOnUnmount((tracker) => tracker.trackEvent('gone'), {
        enabled: false,
      });
      return null;
    }

    const view = render(
      <WiseTrackProvider config={config}>
        <Probe />
      </WiseTrackProvider>
    );

    view.unmount();
    await Promise.resolve();
    await Promise.resolve();
    expect(mockSdk.events).toEqual([]);
  });
});

describe('provider startup', () => {
  it('calls onInitialized once under StrictMode when the SDK is already initialized', () => {
    mockSdk.initialized = true;
    const onInitialized = jest.fn();

    render(
      <StrictMode>
        <WiseTrackProvider config={config} onInitialized={onInitialized}>
          <Text>child</Text>
        </WiseTrackProvider>
      </StrictMode>
    );

    expect(onInitialized).toHaveBeenCalledTimes(1);
  });

  it('calls onInitialized once when init succeeds under StrictMode', async () => {
    const onInitialized = jest.fn();

    render(
      <StrictMode>
        <WiseTrackProvider config={config} onInitialized={onInitialized}>
          <Text>child</Text>
        </WiseTrackProvider>
      </StrictMode>
    );

    await waitFor(() => expect(onInitialized).toHaveBeenCalledTimes(1));
  });

  it('retries a failed init and runs onBeforeInit again', async () => {
    const onBeforeInit = jest.fn();
    mockSdk.init = () => Promise.reject(new Error('nope'));

    function Panel() {
      const { error, retry } = useWiseTrack();
      return (
        <>
          <Text>{error ? error.message : 'ready'}</Text>
          <Pressable role="button" onPress={retry}>
            <Text>retry</Text>
          </Pressable>
        </>
      );
    }

    render(
      <WiseTrackProvider config={config} onBeforeInit={onBeforeInit}>
        <Panel />
      </WiseTrackProvider>
    );

    await waitFor(() => expect(screen.getByText('nope')).toBeTruthy());
    expect(onBeforeInit).toHaveBeenCalledTimes(1);

    mockSdk.init = () => {
      mockSdk.initialized = true;
      return Promise.resolve();
    };
    fireEvent.press(screen.getByRole('button', { name: 'retry' }));

    await waitFor(() => expect(screen.getByText('ready')).toBeTruthy());
    expect(onBeforeInit).toHaveBeenCalledTimes(2);
  });

  it('reports a stop from clearDataAndStop and starts again on retry', async () => {
    const onBeforeInit = jest.fn();

    function Panel() {
      const { isInitialized, retry } = useWiseTrack();
      return (
        <>
          <Text>{isInitialized ? 'running' : 'stopped'}</Text>
          <Pressable role="button" onPress={retry}>
            <Text>retry</Text>
          </Pressable>
        </>
      );
    }

    render(
      <WiseTrackProvider config={config} onBeforeInit={onBeforeInit}>
        <Panel />
      </WiseTrackProvider>
    );

    await waitFor(() => expect(screen.getByText('running')).toBeTruthy());
    act(() => mockSdk.stop());
    expect(screen.getByText('stopped')).toBeTruthy();

    fireEvent.press(screen.getByRole('button', { name: 'retry' }));

    await waitFor(() => expect(screen.getByText('running')).toBeTruthy());
    expect(onBeforeInit).toHaveBeenCalledTimes(2);
  });
});

describe('getDefaultParams failures', () => {
  it.each(['throw', 'reject'])(
    'sends tracking calls without defaults on %s',
    async (failure) => {
      const { result } = renderHook(() => useTracker(), {
        wrapper: ({ children }) => (
          <WiseTrackProvider
            config={config}
            getDefaultParams={() => {
              const error = new Error('defaults unavailable');
              if (failure === 'throw') throw error;
              return Promise.reject(error);
            }}
          >
            {children}
          </WiseTrackProvider>
        ),
      });
      // Let the provider finish init so its state update happens inside act.
      await act(async () => {});
      await result.current.trackEvent('clicked', { own: true });
      await result.current.trackRevenue('purchased', 2, RevenueCurrency.USD, {
        own: true,
      });
      await result.current.trackScreen({
        name: 'modal',
        params: { own: true },
      });
      expect(mockSdk.screens).toEqual([
        { name: 'modal', params: { own: true } },
      ]);
      expect(
        mockSdk.events.map((event) => ({
          name: event.name,
          params: event.params,
          amount: event.amount,
          currency: event.currency,
        }))
      ).toEqual([
        {
          name: 'clicked',
          params: { own: true },
          amount: undefined,
          currency: undefined,
        },
        {
          name: 'purchased',
          params: { own: true },
          amount: 2,
          currency: RevenueCurrency.USD,
        },
      ]);
      expect(logger.warn).toHaveBeenCalledTimes(3);
    }
  );
});
