import { Linking, Platform } from 'react-native';
import type { EventSubscription } from 'react-native';
import NativeWiseTrack, { type Spec } from './nativeModule';
import { logger } from './logger';
import {
  RevenueCurrency,
  WTLogLevel,
  WTUserEnvironment,
  type DeeplinkHandler,
  type LogHandler,
  type WTInitialConfig,
  type WTParam,
  type WTScreen,
  type WTScreenType,
} from './types';
import { SDK_VERSION } from './version';
import { WTEvent } from './WTEvent';

const LINKING_ERROR =
  "The native module of 'wisetrack-react-native' was not found. " +
  'Rebuild the app after installing the package (run `pod install` on iOS). ' +
  'The package needs a development build and does not run in Expo Go.';

const SCREEN_TYPES: readonly WTScreenType[] = [
  'page',
  'dialog',
  'bottom_sheet',
  'webview',
  'other',
];

/** Links held for the first listener are capped so they cannot pile up. */
const MAX_PENDING_DEEPLINKS = 10;

function native(): Spec {
  if (NativeWiseTrack == null) {
    throw new Error(LINKING_ERROR);
  }
  return NativeWiseTrack;
}

function isOneOf<T extends string>(
  values: Record<string, T>,
  value: unknown
): value is T {
  return Object.values(values).includes(value as T);
}

function requireNonEmpty(value: unknown, message: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(message);
  }
  return value;
}

/** Drops `undefined`/`null` entries and rejects anything that is not a WTParam. */
function toNativeParams(
  params: Record<string, WTParam | undefined | null> | undefined,
  owner: string
): Record<string, WTParam> | undefined {
  if (params == null) return undefined;
  let result: Record<string, WTParam> | undefined;
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    const valid =
      typeof value === 'string' ||
      typeof value === 'boolean' ||
      (typeof value === 'number' && Number.isFinite(value));
    if (!valid) {
      throw new TypeError(
        `${owner}: param "${key}" must be a string, a finite number or a boolean.`
      );
    }
    result ??= {};
    result[key] = value;
  }
  return result;
}

function buildInitPayload(config: WTInitialConfig): Record<string, unknown> {
  if (config == null || typeof config !== 'object') {
    throw new Error('WiseTrack failed to initialize: config is missing.');
  }
  const appToken = requireNonEmpty(
    config.appToken,
    'WiseTrack failed to initialize: appToken is empty.'
  );
  const clientSecret = requireNonEmpty(
    config.clientSecret,
    'WiseTrack failed to initialize: clientSecret is empty.'
  );

  const userEnvironment =
    config.userEnvironment ?? WTUserEnvironment.PRODUCTION;
  if (!isOneOf(WTUserEnvironment, userEnvironment)) {
    throw new Error(
      `WiseTrack failed to initialize: unknown userEnvironment "${String(userEnvironment)}".`
    );
  }
  const logLevel = config.logLevel ?? WTLogLevel.WARN;
  if (!isOneOf(WTLogLevel, logLevel)) {
    throw new Error(
      `WiseTrack failed to initialize: unknown logLevel "${String(logLevel)}".`
    );
  }

  const payload: Record<string, unknown> = {
    sdkVersion: SDK_VERSION,
    appToken,
    clientSecret,
    userEnvironment,
    logLevel,
    trackingWaitingTime: config.trackingWaitingTime ?? 0,
    startTrackerAutomatically: config.startTrackerAutomatically ?? true,
    deeplinkEnabled: config.deeplinkEnabled ?? true,
    agentDiagnostics: config.agentDiagnostics ?? false,
    androidStore: config.android?.store ?? 'other',
    oaidEnabled: config.android?.oaidEnabled ?? false,
    iosStore: config.ios?.store ?? 'other',
    // `null` means "do not wait for the ATT answer"; a missing value means 30s.
    attWaitingInterval:
      config.ios?.attWaitingInterval === undefined
        ? 30
        : config.ios.attWaitingInterval,
    requestATTAutomatically: config.ios?.requestATTAutomatically ?? true,
  };
  if (config.customDeviceId != null) {
    payload.customDeviceId = config.customDeviceId;
  }
  if (config.defaultTracker != null) {
    payload.defaultTracker = config.defaultTracker;
  }
  if (Platform.OS === 'web') {
    payload.webAppVersion = requireNonEmpty(
      config.web?.appVersion,
      'WiseTrack failed to initialize: web.appVersion is required on web.'
    );
    payload.webAutoTrackScreens = config.web?.autoTrackScreens ?? false;
  }
  return payload;
}

function buildEventPayload(event: WTEvent): Record<string, unknown> {
  if (event == null || typeof event !== 'object') {
    throw new TypeError(
      'WiseTrack.trackEvent: pass a WTEvent built with WTEvent.defaultEvent() or WTEvent.revenueEvent().'
    );
  }
  const name = requireNonEmpty(
    event.name,
    'WiseTrack.trackEvent: event name is empty.'
  );
  const payload: Record<string, unknown> = { type: 'default', name };
  const params = toNativeParams(event.params, 'WiseTrack.trackEvent');
  if (params) payload.params = params;

  const isRevenue = event.amount !== undefined || event.currency !== undefined;
  if (isRevenue) {
    if (typeof event.amount !== 'number' || !Number.isFinite(event.amount)) {
      throw new TypeError(
        'WiseTrack.trackEvent: revenue amount must be a finite number.'
      );
    }
    if (!isOneOf(RevenueCurrency, event.currency)) {
      throw new TypeError(
        `WiseTrack.trackEvent: unsupported revenue currency "${String(event.currency)}".`
      );
    }
    payload.type = 'revenue';
    payload.amount = event.amount;
    payload.currency = event.currency;
  }
  return payload;
}

/**
 * Sends an event or screen. As in `wisetrack-react`, an invalid one is dropped
 * with a warning instead of rejecting, so tracking never breaks the app.
 */
async function sendTracked(
  build: () => Record<string, unknown>,
  send: (module: Spec, payload: Record<string, unknown>) => Promise<void>
): Promise<void> {
  try {
    const payload = build();
    await send(native(), payload);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.warn(`${message} It was not sent.`);
  }
}

function buildScreenPayload(screen: WTScreen): Record<string, unknown> {
  if (screen == null || typeof screen !== 'object') {
    throw new TypeError('WiseTrack.trackScreen: pass a screen object.');
  }
  const name = requireNonEmpty(
    screen.name,
    'WiseTrack.trackScreen: screen name is empty.'
  );
  const type = screen.type ?? 'other';
  if (!SCREEN_TYPES.includes(type)) {
    throw new TypeError(
      `WiseTrack.trackScreen: unknown screen type "${String(type)}".`
    );
  }
  const payload: Record<string, unknown> = {
    name,
    type,
    isAuto: screen.isAuto === true,
  };
  if (screen.displayName != null) payload.displayName = screen.displayName;
  if (screen.trigger != null) payload.trigger = screen.trigger;
  const params = toNativeParams(screen.params, 'WiseTrack.trackScreen');
  if (params) payload.params = params;
  return payload;
}

// ---------------------------------------------------------------------------
// Module state. The native SDK is a process-wide singleton, so this is too.
// ---------------------------------------------------------------------------

let initPromise: Promise<void> | null = null;
let initEnvironment: WTUserEnvironment | null = null;
let started = false;
const startedListeners = new Set<(isStarted: boolean) => void>();

function setStarted(value: boolean): void {
  if (started === value) return;
  started = value;
  for (const listener of [...startedListeners]) {
    try {
      listener(value);
    } catch (error) {
      logger.error('A start/stop listener threw.', error);
    }
  }
}

const deeplinkHandlers = new Set<DeeplinkHandler>();
let pendingDeeplinks: { url: string; isDeferred: boolean }[] = [];
let nativeDeeplinkSubscription: EventSubscription | null = null;
let linkingSubscription: EventSubscription | null = null;

const logHandlers = new Set<LogHandler>();
let nativeLogSubscription: EventSubscription | null = null;
let agentLineSubscription: EventSubscription | null = null;

function dispatchDeeplink(url: string, isDeferred: boolean): void {
  const handlers = [...deeplinkHandlers];
  if (handlers.length === 0) {
    pendingDeeplinks.push({ url, isDeferred });
    if (pendingDeeplinks.length > MAX_PENDING_DEEPLINKS) {
      pendingDeeplinks.shift();
    }
    return;
  }
  for (const handler of handlers) {
    try {
      handler(url, isDeferred);
    } catch (error) {
      logger.error('A deeplink listener threw.', error);
    }
  }
}

function attachNativeDeeplinkListener(module: Spec): void {
  if (nativeDeeplinkSubscription) return;
  nativeDeeplinkSubscription = module.onDeeplink((event) => {
    dispatchDeeplink(event.url, event.isDeferred);
  });
}

/**
 * iOS delivers links to React Native's `Linking` module, not to the SDK. Hand
 * each one over so the SDK can recognise WiseTrack links. Android reads them
 * from the Activity intent in native code.
 */
function startLinkForwarding(module: Spec): void {
  if (linkingSubscription) return;
  const forward = (url: string | null | undefined, isInitial: boolean) => {
    if (!url) return;
    module.handleDeeplink(url, isInitial).catch((error: unknown) => {
      logger.warn('Could not hand a link to the SDK.', error);
    });
  };
  linkingSubscription = Linking.addEventListener('url', ({ url }) => {
    forward(url, false);
  });
  Linking.getInitialURL()
    .then((url) => forward(url, true))
    .catch((error: unknown) => {
      logger.warn('Could not read the launch URL.', error);
    });
}

function attachAgentLines(module: Spec): void {
  if (agentLineSubscription) return;
  // The iOS app's stdout is not visible in Metro, so print the lines here.
  agentLineSubscription = module.onAgentLine((event) => {
    console.log(event.line);
  });
}

function init(config: WTInitialConfig): Promise<void> {
  const environment = config?.userEnvironment ?? WTUserEnvironment.PRODUCTION;
  if (initPromise) {
    if (initEnvironment !== environment) {
      return Promise.reject(
        new Error(
          'WiseTrack is already starting or started in another environment.'
        )
      );
    }
    return initPromise;
  }

  const promise = (async () => {
    const payload = buildInitPayload(config);
    const module = native();
    // Subscribe first: a deferred deeplink can resolve during init.
    attachNativeDeeplinkListener(module);
    if (payload.agentDiagnostics === true) attachAgentLines(module);
    await module.initSdk(payload);
    setStarted(true);
    if (Platform.OS === 'ios' && payload.deeplinkEnabled === true) {
      startLinkForwarding(module);
    }
  })();

  initPromise = promise;
  initEnvironment = environment;
  promise.catch(() => {
    // A failed init can be retried with another `init()` call.
    if (initPromise === promise) {
      initPromise = null;
      initEnvironment = null;
    }
  });
  return promise;
}

async function clearDataAndStop(): Promise<void> {
  await native().clearDataAndStop();
  initPromise = null;
  initEnvironment = null;
  setStarted(false);
}

function addDeeplinkListener(handler: DeeplinkHandler): () => void {
  deeplinkHandlers.add(handler);
  const pending = pendingDeeplinks;
  pendingDeeplinks = [];
  for (const event of pending) {
    try {
      handler(event.url, event.isDeferred);
    } catch (error) {
      logger.error('A deeplink listener threw.', error);
    }
  }
  return () => {
    deeplinkHandlers.delete(handler);
  };
}

function addLogListener(handler: LogHandler): () => void {
  const module = native();
  logHandlers.add(handler);
  if (!nativeLogSubscription) {
    nativeLogSubscription = module.onLog((event) => {
      for (const current of [...logHandlers]) {
        try {
          current(event.level as WTLogLevel, event.message);
        } catch (error) {
          console.error('[WiseTrack] A log listener threw.', error);
        }
      }
    });
    module.setLogForwarding(true);
  }
  return () => {
    if (!logHandlers.delete(handler) || logHandlers.size > 0) return;
    nativeLogSubscription?.remove();
    nativeLogSubscription = null;
    module.setLogForwarding(false);
  };
}

/**
 * The WiseTrack SDK. One instance per app process; every method talks to the
 * native Android or iOS SDK.
 *
 * Methods return promises. `trackEvent` and `trackScreen` never reject: an
 * invalid event or screen is dropped with a warning, as in `wisetrack-react`.
 * Other methods reject when the arguments are invalid or the native module is
 * not linked. The native SDKs themselves report server and network problems
 * only through log lines: see {@link WiseTrack.addLogListener}.
 */
export const WiseTrack = {
  /**
   * Starts the SDK. Call it once, as early as possible.
   *
   * On Android and iOS the promise resolves when the native SDK has accepted
   * the config and started its background setup. It does not wait for the
   * server: use {@link WiseTrack.isInitialized} to check that authentication
   * finished, and a log listener to see why it did not.
   *
   * On web the promise waits for the server, and rejects if the server refuses
   * (for example an app version that is not in the panel).
   *
   * Repeat calls return the same promise. After a rejected init, or after
   * {@link WiseTrack.clearDataAndStop} on Android and iOS, the next call starts
   * again.
   */
  init,

  /** `true` once the native SDK has authenticated with the server. */
  async isInitialized(): Promise<boolean> {
    return native().isInitialized();
  },

  async isEnabled(): Promise<boolean> {
    return native().isEnabled();
  },

  /** Turns all tracking on or off. Has no effect before {@link WiseTrack.init}. */
  async setEnabled(enabled: boolean): Promise<void> {
    await native().setEnabled(enabled === true);
  },

  async setLogLevel(level: WTLogLevel): Promise<void> {
    if (!isOneOf(WTLogLevel, level)) {
      throw new TypeError(
        `WiseTrack.setLogLevel: unknown level "${String(level)}".`
      );
    }
    await native().setLogLevel(level);
  },

  /** Only needed when `startTrackerAutomatically` is `false`. */
  async startTracking(): Promise<void> {
    await native().startTracking();
  },

  async stopTracking(): Promise<void> {
    await native().stopTracking();
  },

  /**
   * Deletes everything the SDK stored and stops it. The next
   * {@link WiseTrack.init} counts as a new install.
   *
   * On web the SDK cannot be started again in the same page load: the web SDK
   * keeps its init state after clearing. It starts again on the next page load.
   */
  clearDataAndStop,

  /** Never rejects: an invalid event is dropped with a warning. */
  trackEvent(event: WTEvent): Promise<void> {
    return sendTracked(
      () => buildEventPayload(event),
      (module, payload) => module.trackEvent(payload)
    );
  },

  /** Never rejects: an invalid screen is dropped with a warning. */
  trackScreen(screen: WTScreen): Promise<void> {
    return sendTracked(
      () => buildScreenPayload(screen),
      (module, payload) => module.trackScreen(payload)
    );
  },

  /** Passes the Firebase Cloud Messaging token, used for uninstall detection. */
  async setFCMToken(token: string): Promise<void> {
    await native().setFCMToken(
      requireNonEmpty(token, 'WiseTrack.setFCMToken: token is empty.')
    );
  },

  /** iOS only: passes the APNs device token. Does nothing on Android. */
  async setAPNSToken(token: string): Promise<void> {
    const value = requireNonEmpty(
      token,
      'WiseTrack.setAPNSToken: token is empty.'
    );
    if (Platform.OS !== 'ios') return;
    await native().setAPNSToken(value);
  },

  /**
   * Whether a push message is WiseTrack's own (uninstall detection). Pass the
   * message's data payload; when this resolves `true`, do not show or handle
   * the message.
   */
  async isWiseTrackNotification(
    data: Record<string, unknown> | null | undefined
  ): Promise<boolean> {
    if (data == null || typeof data !== 'object') return false;
    return native().isWiseTrackNotification(data);
  },

  /** The last WiseTrack deeplink the SDK saw, if any. */
  async getLastDeeplink(): Promise<string | null> {
    return native().getLastDeeplink();
  },

  /** The deferred deeplink resolved for this install, if any. */
  async getDeferredDeeplink(): Promise<string | null> {
    return native().getDeferredDeeplink();
  },

  /**
   * Listens for WiseTrack deeplinks, including deferred ones. Only links that
   * belong to WiseTrack reach the listener; route other links yourself.
   *
   * A link that arrives while nothing is listening is held and delivered to
   * the first listener, once. Returns a function that removes the listener.
   */
  addDeeplinkListener,

  /**
   * iOS only: shows the App Tracking Transparency prompt and resolves with
   * whether tracking was authorised. Rejects when
   * `NSUserTrackingUsageDescription` is missing from Info.plist. Resolves
   * `false` on Android.
   */
  async requestAppTrackingAuthorization(): Promise<boolean> {
    if (Platform.OS !== 'ios') return false;
    return native().requestAppTrackingAuthorization();
  },

  /** iOS only. Resolves `null` on Android or when the IDFA is unavailable. */
  async getIdfa(): Promise<string | null> {
    if (Platform.OS !== 'ios') return null;
    return native().getIdfa();
  },

  /**
   * Android only: the advertising ID. Resolves `null` on iOS, before the SDK
   * has read it, or when the app does not include an advertising-ID library.
   */
  async getAdId(): Promise<string | null> {
    if (Platform.OS !== 'android') return null;
    return native().getAdId();
  },

  /** Android only: the install referrer. Resolves `null` on iOS. */
  async getReferrer(): Promise<string | null> {
    if (Platform.OS !== 'android') return null;
    return native().getReferrer();
  },

  /**
   * Android only: sends the installed-apps list. Needs the `core-tools`
   * artifact, which must not be in Google Play builds. Does nothing on iOS.
   */
  async setPackagesInfo(): Promise<void> {
    if (Platform.OS !== 'android') return;
    await native().setPackagesInfo();
  },

  /**
   * Listens for the SDK's log lines, filtered by the configured log level.
   * Add the listener before {@link WiseTrack.init} to see the init lines.
   * Returns a function that removes the listener.
   */
  addLogListener,
} as const;

export type WiseTrack = typeof WiseTrack;

/** Internal: whether `init()` has completed in this JS runtime. */
export function hasStarted(): boolean {
  return started;
}

/**
 * Internal: calls `listener(true)` when `init()` completes and `listener(false)`
 * after `clearDataAndStop()`. Returns a function that removes the listener.
 */
export function addStartedListener(
  listener: (isStarted: boolean) => void
): () => void {
  startedListeners.add(listener);
  return () => {
    startedListeners.delete(listener);
  };
}

/** Internal: resets module state between tests. */
export function resetForTests(): void {
  initPromise = null;
  initEnvironment = null;
  started = false;
  startedListeners.clear();
  deeplinkHandlers.clear();
  pendingDeeplinks = [];
  nativeDeeplinkSubscription?.remove();
  nativeDeeplinkSubscription = null;
  linkingSubscription?.remove();
  linkingSubscription = null;
  logHandlers.clear();
  nativeLogSubscription?.remove();
  nativeLogSubscription = null;
  agentLineSubscription?.remove();
  agentLineSubscription = null;
}
