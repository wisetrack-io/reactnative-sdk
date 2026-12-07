import { Linking, Platform } from 'react-native';
import packageJson from '../../package.json';
import { logger } from '../logger';
import { RevenueCurrency, WTLogLevel, WTUserEnvironment } from '../types';
import { SDK_VERSION } from '../version';
import {
  addStartedListener,
  hasStarted,
  resetForTests,
  WiseTrack,
} from '../WiseTrack';
import { WTEvent } from '../WTEvent';

type Listener<T> = (event: T) => void;

function emitter<T>() {
  const listeners = new Set<Listener<T>>();
  const subscribe = jest.fn((listener: Listener<T>) => {
    listeners.add(listener);
    return { remove: () => listeners.delete(listener) };
  });
  return {
    subscribe,
    emit: (event: T) => [...listeners].forEach((listener) => listener(event)),
    count: () => listeners.size,
  };
}

const mockNative = {
  deeplink: emitter<{ url: string; isDeferred: boolean }>(),
  log: emitter<{ level: string; message: string }>(),
  agentLine: emitter<{ line: string }>(),
  module: {
    initSdk: jest.fn(async (_config: Record<string, unknown>) => {}),
    isInitialized: jest.fn(async () => true),
    isEnabled: jest.fn(async () => true),
    setEnabled: jest.fn(async () => {}),
    setLogLevel: jest.fn(async () => {}),
    startTracking: jest.fn(async () => {}),
    stopTracking: jest.fn(async () => {}),
    clearDataAndStop: jest.fn(async () => {}),
    trackEvent: jest.fn(async (_event: Record<string, unknown>) => {}),
    trackScreen: jest.fn(async (_screen: Record<string, unknown>) => {}),
    setFCMToken: jest.fn(async () => {}),
    setAPNSToken: jest.fn(async () => {}),
    isWiseTrackNotification: jest.fn(async () => true),
    handleDeeplink: jest.fn(async (_url: string, _isInitial: boolean) => {}),
    getLastDeeplink: jest.fn(async () => null),
    getDeferredDeeplink: jest.fn(async () => null),
    requestAppTrackingAuthorization: jest.fn(async () => true),
    getIdfa: jest.fn(async () => 'idfa'),
    getAdId: jest.fn(async () => 'adid'),
    getReferrer: jest.fn(async () => 'referrer'),
    setPackagesInfo: jest.fn(async () => {}),
    setLogForwarding: jest.fn(),
  },
};

jest.mock('../NativeWiseTrackReactNative', () => ({
  __esModule: true,
  get default() {
    return {
      ...mockNative.module,
      onDeeplink: mockNative.deeplink.subscribe,
      onLog: mockNative.log.subscribe,
      onAgentLine: mockNative.agentLine.subscribe,
    };
  },
}));

jest.mock('../logger', () => ({
  logger: { warn: jest.fn(), error: jest.fn() },
}));

const config = { appToken: 'token', clientSecret: 'secret' };

function setPlatform(os: 'ios' | 'android' | 'web') {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: os });
}

beforeEach(() => {
  jest.clearAllMocks();
  resetForTests();
  setPlatform('android');
});

describe('init', () => {
  it('rejects an environment change while starting or already started', async () => {
    const sandbox = { ...config, userEnvironment: WTUserEnvironment.SANDBOX };
    const init = WiseTrack.init(sandbox);

    await expect(WiseTrack.init(config)).rejects.toThrow('another environment');
    await init;
    await expect(WiseTrack.init(config)).rejects.toThrow('another environment');
    expect(WiseTrack.init(sandbox)).toBe(init);
    expect(mockNative.module.initSdk).toHaveBeenCalledTimes(1);
  });
  it('sends the config with defaults, the framework version and platform options', async () => {
    await WiseTrack.init({
      ...config,
      userEnvironment: WTUserEnvironment.SANDBOX,
      android: { store: 'cafebazaar' },
      ios: { attWaitingInterval: null },
    });

    expect(mockNative.module.initSdk).toHaveBeenCalledTimes(1);
    expect(mockNative.module.initSdk.mock.calls[0]?.[0]).toEqual({
      sdkVersion: SDK_VERSION,
      appToken: 'token',
      clientSecret: 'secret',
      userEnvironment: 'sandbox',
      logLevel: 'warn',
      trackingWaitingTime: 0,
      startTrackerAutomatically: true,
      deeplinkEnabled: true,
      agentDiagnostics: false,
      androidStore: 'cafebazaar',
      oaidEnabled: false,
      iosStore: 'other',
      attWaitingInterval: null,
      requestATTAutomatically: true,
    });
    expect(hasStarted()).toBe(true);
  });

  it('defaults the ATT wait to 30 seconds when it is not set', async () => {
    await WiseTrack.init(config);
    expect(mockNative.module.initSdk.mock.calls[0]?.[0]).toMatchObject({
      attWaitingInterval: 30,
    });
  });

  it('returns the same promise for repeat calls and starts the SDK once', async () => {
    const first = WiseTrack.init(config);
    const second = WiseTrack.init(config);
    expect(second).toBe(first);
    await first;
    expect(mockNative.module.initSdk).toHaveBeenCalledTimes(1);
  });

  it('rejects empty credentials without calling native, and can be retried', async () => {
    await expect(
      WiseTrack.init({ appToken: ' ', clientSecret: 'secret' })
    ).rejects.toThrow('appToken is empty');
    await expect(
      WiseTrack.init({ appToken: 'token', clientSecret: '' })
    ).rejects.toThrow('clientSecret is empty');
    expect(mockNative.module.initSdk).not.toHaveBeenCalled();
    expect(hasStarted()).toBe(false);

    await WiseTrack.init(config);
    expect(mockNative.module.initSdk).toHaveBeenCalledTimes(1);
  });

  it('sends the web options on web, and needs web.appVersion there', async () => {
    setPlatform('web');
    await expect(WiseTrack.init(config)).rejects.toThrow(
      'web.appVersion is required on web'
    );

    await WiseTrack.init({ ...config, web: { appVersion: '1.0' } });
    expect(mockNative.module.initSdk.mock.calls[0]?.[0]).toMatchObject({
      webAppVersion: '1.0',
      webAutoTrackScreens: false,
    });
  });

  it('can be started again after clearDataAndStop', async () => {
    await WiseTrack.init(config);
    await WiseTrack.clearDataAndStop();
    expect(hasStarted()).toBe(false);
    await WiseTrack.init(config);
    expect(mockNative.module.initSdk).toHaveBeenCalledTimes(2);
  });

  it('tells started listeners about init and clearDataAndStop', async () => {
    const seen: boolean[] = [];
    const remove = addStartedListener((isStarted) => seen.push(isStarted));

    await WiseTrack.init(config);
    await WiseTrack.init(config);
    await WiseTrack.clearDataAndStop();
    expect(seen).toEqual([true, false]);

    remove();
    await WiseTrack.init(config);
    expect(seen).toEqual([true, false]);
  });
});

describe('events and screens', () => {
  it('sends a default event and drops undefined params', async () => {
    await WiseTrack.trackEvent(
      WTEvent.defaultEvent('signup', {
        method: 'email',
        count: 2,
        skipped: undefined as unknown as string,
      })
    );
    expect(mockNative.module.trackEvent).toHaveBeenCalledWith({
      type: 'default',
      name: 'signup',
      params: { method: 'email', count: 2 },
    });
  });

  it('sends a revenue event with amount and currency', async () => {
    await WiseTrack.trackEvent(
      WTEvent.revenueEvent('purchase', 9.99, RevenueCurrency.USD)
    );
    expect(mockNative.module.trackEvent).toHaveBeenCalledWith({
      type: 'revenue',
      name: 'purchase',
      amount: 9.99,
      currency: 'USD',
    });
  });

  it('drops invalid events and screens with a warning instead of rejecting', async () => {
    await WiseTrack.trackEvent(WTEvent.defaultEvent(''));
    await WiseTrack.trackEvent(
      WTEvent.revenueEvent('purchase', 1, 'XXX' as RevenueCurrency)
    );
    await WiseTrack.trackEvent(
      WTEvent.defaultEvent('e', { bad: {} as unknown as string })
    );
    await WiseTrack.trackScreen({ name: ' ' });

    expect(mockNative.module.trackEvent).not.toHaveBeenCalled();
    expect(mockNative.module.trackScreen).not.toHaveBeenCalled();
    const warnings = jest.mocked(logger.warn).mock.calls.map(([line]) => line);
    expect(warnings).toEqual([
      expect.stringContaining('event name is empty'),
      expect.stringContaining('unsupported revenue currency'),
      expect.stringContaining('param "bad"'),
      expect.stringContaining('screen name is empty'),
    ]);
  });

  it('logs a native failure instead of rejecting', async () => {
    mockNative.module.trackEvent.mockRejectedValueOnce(
      new Error('INVALID_ARGUMENTS')
    );
    await expect(
      WiseTrack.trackEvent(WTEvent.defaultEvent('e'))
    ).resolves.toBeUndefined();
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('INVALID_ARGUMENTS')
    );
  });

  it('sends a screen with its type defaulted to other', async () => {
    await WiseTrack.trackScreen({ name: 'home', displayName: 'Home' });
    expect(mockNative.module.trackScreen).toHaveBeenCalledWith({
      name: 'home',
      type: 'other',
      isAuto: false,
      displayName: 'Home',
    });
  });
});

describe('platform-only calls', () => {
  it('skips iOS-only calls on Android', async () => {
    await expect(WiseTrack.getIdfa()).resolves.toBeNull();
    await expect(WiseTrack.requestAppTrackingAuthorization()).resolves.toBe(
      false
    );
    await WiseTrack.setAPNSToken('apns');
    expect(mockNative.module.getIdfa).not.toHaveBeenCalled();
    expect(
      mockNative.module.requestAppTrackingAuthorization
    ).not.toHaveBeenCalled();
    expect(mockNative.module.setAPNSToken).not.toHaveBeenCalled();
    await expect(WiseTrack.getAdId()).resolves.toBe('adid');
  });

  it('skips Android-only calls on iOS', async () => {
    setPlatform('ios');
    await expect(WiseTrack.getAdId()).resolves.toBeNull();
    await expect(WiseTrack.getReferrer()).resolves.toBeNull();
    await WiseTrack.setPackagesInfo();
    expect(mockNative.module.getAdId).not.toHaveBeenCalled();
    expect(mockNative.module.getReferrer).not.toHaveBeenCalled();
    expect(mockNative.module.setPackagesInfo).not.toHaveBeenCalled();
    await expect(WiseTrack.getIdfa()).resolves.toBe('idfa');
  });

  it('treats a missing push payload as not a WiseTrack notification', async () => {
    await expect(WiseTrack.isWiseTrackNotification(undefined)).resolves.toBe(
      false
    );
    expect(mockNative.module.isWiseTrackNotification).not.toHaveBeenCalled();
  });
});

describe('deeplinks', () => {
  it('delivers a link to every listener', async () => {
    await WiseTrack.init(config);
    const first = jest.fn();
    const second = jest.fn();
    WiseTrack.addDeeplinkListener(first);
    const removeSecond = WiseTrack.addDeeplinkListener(second);

    mockNative.deeplink.emit({ url: 'app://a', isDeferred: false });
    removeSecond();
    mockNative.deeplink.emit({ url: 'app://b', isDeferred: true });

    expect(first.mock.calls).toEqual([
      ['app://a', false],
      ['app://b', true],
    ]);
    expect(second.mock.calls).toEqual([['app://a', false]]);
  });

  it('holds a link that arrives with no listener for the first one, once', async () => {
    await WiseTrack.init(config);
    mockNative.deeplink.emit({ url: 'app://early', isDeferred: true });

    const first = jest.fn();
    const second = jest.fn();
    WiseTrack.addDeeplinkListener(first);
    WiseTrack.addDeeplinkListener(second);

    expect(first.mock.calls).toEqual([['app://early', true]]);
    expect(second).not.toHaveBeenCalled();
  });

  it('hands Linking URLs to the SDK on iOS only', async () => {
    const getInitialURL = jest
      .spyOn(Linking, 'getInitialURL')
      .mockResolvedValue('app://launch');
    const urlListeners: ((event: { url: string }) => void)[] = [];
    const addEventListener = jest
      .spyOn(Linking, 'addEventListener')
      .mockImplementation(((_type: string, listener: never) => {
        urlListeners.push(listener);
        return { remove: () => {} };
      }) as never);

    await WiseTrack.init(config);
    expect(addEventListener).not.toHaveBeenCalled();

    resetForTests();
    setPlatform('ios');
    await WiseTrack.init(config);
    await Promise.resolve();
    urlListeners.forEach((listener) => listener({ url: 'app://later' }));

    expect(mockNative.module.handleDeeplink.mock.calls).toEqual([
      ['app://launch', true],
      ['app://later', false],
    ]);

    getInitialURL.mockRestore();
    addEventListener.mockRestore();
  });

  it('does not hand over links when deeplinks are disabled', async () => {
    setPlatform('ios');
    const addEventListener = jest.spyOn(Linking, 'addEventListener');
    await WiseTrack.init({ ...config, deeplinkEnabled: false });
    expect(addEventListener).not.toHaveBeenCalled();
    addEventListener.mockRestore();
  });
});

describe('logs', () => {
  it('turns native forwarding on for the first listener and off after the last', () => {
    const first = jest.fn();
    const second = jest.fn();
    const removeFirst = WiseTrack.addLogListener(first);
    const removeSecond = WiseTrack.addLogListener(second);
    expect(mockNative.module.setLogForwarding.mock.calls).toEqual([[true]]);

    mockNative.log.emit({ level: 'info', message: 'SDK Config set' });
    expect(first).toHaveBeenCalledWith(WTLogLevel.INFO, 'SDK Config set');
    expect(second).toHaveBeenCalledWith(WTLogLevel.INFO, 'SDK Config set');

    removeFirst();
    expect(mockNative.module.setLogForwarding).toHaveBeenCalledTimes(1);
    removeSecond();
    expect(mockNative.module.setLogForwarding.mock.calls).toEqual([
      [true],
      [false],
    ]);
    expect(mockNative.log.count()).toBe(0);
  });

  it('rejects an unknown log level', async () => {
    await expect(
      WiseTrack.setLogLevel('verbose' as WTLogLevel)
    ).rejects.toThrow('unknown level');
  });
});

describe('version', () => {
  it('matches package.json', () => {
    expect(SDK_VERSION).toBe(packageJson.version);
  });
});
