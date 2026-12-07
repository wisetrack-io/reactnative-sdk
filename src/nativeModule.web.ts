import * as webSdkPackage from 'wisetrack';
import type { WTEventData, WTInitialConfig, WTScreen } from 'wisetrack';
import type { NativeLogEvent, Spec } from './NativeWiseTrackReactNative';

// The web SDK exports `ResourceWrapper`, but its
// type definitions leave it out.
const {
  WiseTrack: WebSdk,
  WTLogger,
  ResourceWrapper,
} = webSdkPackage as typeof webSdkPackage & {
  ResourceWrapper: { sdkVersion(version: string): void };
};

/**
 * The web version of the native module, on the WiseTrack web SDK. Bundlers pick
 * it over `nativeModule.ts` on web. Event and screen payloads already have the
 * web SDK's shape, so most calls pass straight through.
 */

const sdk = () => WebSdk.instance;

function toText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value instanceof Error) return value.message;
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    // Circular objects and BigInts.
    return String(value);
  }
}

// `WiseTrack.ts` subscribes to logs once, so one handler is enough. The web SDK
// cannot remove a log sink, so it gets exactly one.
let onLogLine: ((event: NativeLogEvent) => void | Promise<void>) | null = null;
WTLogger.addOutputEngine((level, _prefix, args) => {
  try {
    onLogLine?.({
      level: String(level).toLowerCase(),
      message: args.map(toText).join(' '),
    });
  } catch {
    // The SDK does not catch errors from a sink; one would break its own call.
  }
});

// The web SDK keeps its init state after `flush()`, so it cannot start again
// in the same page load. Refuse instead of reporting a start that did not happen.
let cleared = false;

const webModule: Spec = {
  async initSdk(config) {
    if (cleared) {
      throw new Error(
        'WiseTrack failed to initialize: on web the SDK starts again only after the page reloads.'
      );
    }
    const c = config as WTInitialConfig & {
      sdkVersion: string;
      webAppVersion: string;
      webAutoTrackScreens: boolean;
    };
    // Report this package's version, as Android and iOS do, not the web SDK's.
    ResourceWrapper.sdkVersion(c.sdkVersion);
    await sdk().init({
      appToken: c.appToken,
      clientSecret: c.clientSecret,
      appVersion: c.webAppVersion,
      appFrameWork: 'react_native',
      userEnvironment: c.userEnvironment,
      logLevel: c.logLevel,
      trackingWaitingTime: c.trackingWaitingTime,
      startTrackerAutomatically: c.startTrackerAutomatically,
      customDeviceId: c.customDeviceId,
      defaultTracker: c.defaultTracker,
      deeplinkEnabled: c.deeplinkEnabled,
      agentDiagnostics: c.agentDiagnostics,
      // The app tracks its screens from JS, as on Android and iOS.
      screenTrackingConfig: {
        autoTrackScreens: c.webAutoTrackScreens,
        autoTrackDialogs: false,
      },
    });
  },

  // Async, so the web SDK's sync results and throws become promises.
  isInitialized: async () => sdk().isInitialized(),
  isEnabled: async () => sdk().isEnabled(),
  setEnabled: async (enabled) => sdk().setEnabled(enabled),
  setLogLevel: async (level) =>
    sdk().setLogLevel(level as NonNullable<WTInitialConfig['logLevel']>),
  startTracking: async () => {
    await sdk().startTracking();
  },
  stopTracking: () => sdk().stopTracking(),
  clearDataAndStop: async () => {
    sdk().flush();
    cleared = true;
  },
  trackEvent: (event) => sdk().trackEvent(event as WTEventData),
  trackScreen: (screen) => sdk().trackScreen(screen as WTScreen),
  setFCMToken: (token) => sdk().setFCMToken(token),
  getLastDeeplink: async () => sdk().getLastDeeplink(),
  getDeferredDeeplink: async () => sdk().getDeferredDeeplink(),
  isWiseTrackNotification: async () => false,

  // Phone-only: `WiseTrack.ts` never calls these on web.
  setAPNSToken: async () => {},
  handleDeeplink: async () => {},
  requestAppTrackingAuthorization: async () => false,
  getIdfa: async () => null,
  getAdId: async () => null,
  getReferrer: async () => null,
  setPackagesInfo: async () => {},

  // The SDK keeps a link that arrives before the listener and delivers it then.
  onDeeplink: (handler) => {
    sdk().setOnDeeplinkListener((url, isDeferred) => {
      handler({ url, isDeferred });
    });
    return { remove: () => sdk().setOnDeeplinkListener(null) };
  },
  onLog: (handler) => {
    onLogLine = handler;
    return { remove: () => (onLogLine = null) };
  },
  // `onLog` starts and stops forwarding by itself.
  setLogForwarding: () => {},
  // The web SDK prints its `[WT-AGENT]` lines to the browser console itself.
  onAgentLine: () => ({ remove: () => {} }),
};

export default webModule;
export type { Spec };
