import webModule from '../nativeModule.web';

type LogEngine = (level: string, prefix: string, args: unknown[]) => void;

type DeeplinkListener = (url: string, isDeferred: boolean) => void;

// Built inside the factory: `nativeModule.web` adds its log sink while it
// loads, before this file's own top-level code runs.
jest.mock('wisetrack', () => {
  const web = {
    engines: [] as LogEngine[],
    deeplinkListener: null as DeeplinkListener | null,
    instance: {
      init: jest.fn(async (_config: Record<string, unknown>) => {}),
      setOnDeeplinkListener: jest.fn((listener: DeeplinkListener) => {
        web.deeplinkListener = listener;
      }),
      trackEvent: jest.fn(async (_event: Record<string, unknown>) => {}),
      trackScreen: jest.fn(async (_screen: Record<string, unknown>) => {}),
      flush: jest.fn(),
      isInitialized: jest.fn(() => true),
    },
    sdkVersion: jest.fn((_version: string) => {}),
  };
  return {
    WiseTrack: { instance: web.instance },
    ResourceWrapper: { sdkVersion: web.sdkVersion },
    WTLogger: {
      addOutputEngine: (engine: LogEngine) => web.engines.push(engine),
    },
    mockWeb: web,
  };
});

const { mockWeb } = jest.requireMock<{
  mockWeb: {
    engines: LogEngine[];
    deeplinkListener: DeeplinkListener | null;
    instance: Record<string, jest.Mock>;
    sdkVersion: jest.Mock;
  };
}>('wisetrack');

const payload = {
  sdkVersion: '3.1.0',
  appToken: 'token',
  clientSecret: 'secret',
  userEnvironment: 'sandbox',
  logLevel: 'debug',
  trackingWaitingTime: 0,
  startTrackerAutomatically: true,
  deeplinkEnabled: true,
  agentDiagnostics: false,
  webAppVersion: '1.0',
  webAutoTrackScreens: false,
};

beforeEach(() => {
  jest.clearAllMocks();
});

describe('web module', () => {
  it('starts the web SDK as react_native, with URL screen tracking off', async () => {
    await webModule.initSdk(payload);
    expect(mockWeb.sdkVersion).toHaveBeenCalledWith('3.1.0');
    expect(mockWeb.sdkVersion.mock.invocationCallOrder[0]).toBeLessThan(
      mockWeb.instance.init!.mock.invocationCallOrder[0]!
    );
    expect(mockWeb.instance.init).toHaveBeenCalledWith({
      appToken: 'token',
      clientSecret: 'secret',
      appVersion: '1.0',
      appFrameWork: 'react_native',
      userEnvironment: 'sandbox',
      logLevel: 'debug',
      trackingWaitingTime: 0,
      startTrackerAutomatically: true,
      deeplinkEnabled: true,
      agentDiagnostics: false,
      screenTrackingConfig: {
        autoTrackScreens: false,
        autoTrackDialogs: false,
      },
    });
  });

  it('passes deeplinks from the web SDK to the subscriber until removed', () => {
    const seen: string[] = [];
    const subscription = webModule.onDeeplink((event) => {
      seen.push(`${event.url} ${event.isDeferred}`);
    });
    mockWeb.deeplinkListener?.('https://example.com/a', true);
    subscription.remove();
    mockWeb.deeplinkListener?.('https://example.com/b', false);
    expect(seen).toEqual(['https://example.com/a true']);
  });

  it('forwards log lines to the subscriber until removed', () => {
    const seen: string[] = [];
    const subscription = webModule.onLog((event) => {
      seen.push(`${event.level} ${event.message}`);
    });
    const engine = mockWeb.engines[0]!;

    engine('WARN', '[WT]', ['Event dropped:', { name: 'x' }]);
    engine('error', '[WT]', ['Init failed:', new Error('1006')]);
    subscription.remove();
    engine('info', '[WT]', ['not seen']);

    expect(seen).toEqual([
      'warn Event dropped: {"name":"x"}',
      'error Init failed: 1006',
    ]);
  });

  it('never throws from the log sink, whatever the SDK logs', () => {
    const seen: string[] = [];
    const subscription = webModule.onLog((event) => {
      seen.push(event.message);
    });
    const engine = mockWeb.engines[0]!;
    const circular: Record<string, unknown> = {};
    circular.self = circular;

    expect(() =>
      engine('warn', '[WT]', ['values:', circular, undefined, 10n])
    ).not.toThrow();
    expect(seen).toEqual(['values: [object Object] undefined 10']);

    subscription.remove();
    webModule.onLog(() => {
      throw new Error('listener failed');
    });
    expect(() => engine('info', '[WT]', ['x'])).not.toThrow();
  });

  it('sends events and screens as plain objects', async () => {
    const event = {
      type: 'revenue',
      name: 'buy',
      amount: 9.99,
      currency: 'USD',
    };
    const screen = { name: 'home', type: 'page', isAuto: false };
    await webModule.trackEvent(event);
    await webModule.trackScreen(screen);
    expect(mockWeb.instance.trackEvent).toHaveBeenCalledWith(event);
    expect(mockWeb.instance.trackScreen).toHaveBeenCalledWith(screen);
  });

  it('resolves empty for phone-only calls', async () => {
    await expect(webModule.getAdId()).resolves.toBeNull();
    await expect(webModule.getIdfa()).resolves.toBeNull();
    await expect(webModule.requestAppTrackingAuthorization()).resolves.toBe(
      false
    );
    await expect(webModule.isWiseTrackNotification({})).resolves.toBe(false);
  });

  it('maps clearDataAndStop to flush, and refuses to start again before a reload', async () => {
    await webModule.clearDataAndStop();
    expect(mockWeb.instance.flush).toHaveBeenCalledTimes(1);

    await expect(webModule.initSdk(payload)).rejects.toThrow(
      'starts again only after the page reloads'
    );
    expect(mockWeb.instance.init).not.toHaveBeenCalled();
  });
});
