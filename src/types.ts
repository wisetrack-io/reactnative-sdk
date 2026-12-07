/**
 * The environment the SDK reports to. Use `SANDBOX` while integrating and
 * `PRODUCTION` for store builds.
 */
export const WTUserEnvironment = {
  SANDBOX: 'sandbox',
  PRODUCTION: 'production',
} as const;
export type WTUserEnvironment =
  (typeof WTUserEnvironment)[keyof typeof WTUserEnvironment];

/**
 * How much the native SDK logs. There is no "off" level; `ERROR` is the
 * quietest.
 */
export const WTLogLevel = {
  DEBUG: 'debug',
  INFO: 'info',
  WARN: 'warn',
  ERROR: 'error',
} as const;
export type WTLogLevel = (typeof WTLogLevel)[keyof typeof WTLogLevel];

/** Android stores known to WiseTrack. Any other string is a custom store. */
export const WTAndroidStore = {
  PLAYSTORE: 'playstore',
  CAFEBAZAAR: 'cafebazaar',
  MYKET: 'myket',
  OTHER: 'other',
} as const;
export type WTAndroidStore =
  (typeof WTAndroidStore)[keyof typeof WTAndroidStore];

/** iOS stores known to WiseTrack. Any other string is a custom store. */
export const WTIOSStore = {
  APPSTORE: 'appstore',
  SIBCHE: 'sibche',
  SIBAPP: 'sibapp',
  ANARDONI: 'anardoni',
  SIBIRANI: 'sibirani',
  SIBJO: 'sibjo',
  OTHER: 'other',
} as const;
export type WTIOSStore = (typeof WTIOSStore)[keyof typeof WTIOSStore];

/** Currencies accepted by revenue events. */
export const RevenueCurrency = {
  USD: 'USD',
  EUR: 'EUR',
  JPY: 'JPY',
  GBP: 'GBP',
  AUD: 'AUD',
  CAD: 'CAD',
  CHF: 'CHF',
  CNY: 'CNY',
  SEK: 'SEK',
  NZD: 'NZD',
  MXN: 'MXN',
  SGD: 'SGD',
  HKD: 'HKD',
  NOK: 'NOK',
  KRW: 'KRW',
  TRY: 'TRY',
  RUB: 'RUB',
  INR: 'INR',
  BRL: 'BRL',
  ZAR: 'ZAR',
  IRR: 'IRR',
  AED: 'AED',
  IQD: 'IQD',
  SAR: 'SAR',
  OMR: 'OMR',
  BTC: 'BTC',
  ETH: 'ETH',
  LTC: 'LTC',
} as const;
export type RevenueCurrency =
  (typeof RevenueCurrency)[keyof typeof RevenueCurrency];

/** A value attached to an event or screen. */
export type WTParam = string | number | boolean;

/** The kind of screen a {@link WTScreen} describes. Defaults to `other`. */
export type WTScreenType =
  'page' | 'dialog' | 'bottom_sheet' | 'webview' | 'other';

/** A screen view. See `WiseTrack.trackScreen`. */
export interface WTScreen {
  /** Stable screen name, at most 150 characters. */
  readonly name: string;
  readonly type?: WTScreenType;
  /** Human-readable name. The SDK derives one from `name` when omitted. */
  readonly displayName?: string;
  readonly params?: Record<string, WTParam>;
  /** Set by automatic screen tracking. Leave unset for manual calls. */
  readonly isAuto?: boolean;
  /** What caused the screen view, for automatic screen tracking. */
  readonly trigger?: string;
}

/** Android-only init options. Ignored on iOS. */
export interface WTAndroidConfig {
  /**
   * The store this build is published on. Must equal the store of the Android
   * app version defined in the WiseTrack panel. Defaults to `other`. Every
   * store except Google Play also needs the `core-tools` artifact.
   */
  store?: WTAndroidStore | (string & {});
  /**
   * Collect the OAID on devices without Google Play services. Needs the
   * `core-tools` and `oaid` artifacts; without them it does nothing.
   */
  oaidEnabled?: boolean;
}

/** iOS-only init options. Ignored on Android. */
export interface WTIOSConfig {
  /**
   * The store this build is published on. Must equal the store of the iOS app
   * version defined in the WiseTrack panel. Defaults to `other`.
   */
  store?: WTIOSStore | (string & {});
  /**
   * Seconds to wait for the user's App Tracking Transparency answer before
   * authenticating. Defaults to 30. `null` disables the wait.
   */
  attWaitingInterval?: number | null;
  /**
   * Let the SDK show the App Tracking Transparency prompt itself. Defaults to
   * `true`. Needs `NSUserTrackingUsageDescription` in Info.plist.
   */
  requestATTAutomatically?: boolean;
}

/** Web-only init options (React Native for Web). Ignored on Android and iOS. */
export interface WTWebConfig {
  /**
   * The app version. Required on web, where there is no app version to read.
   * Must equal the version of the web app version defined in the WiseTrack
   * panel, whose package name is the site's host name (e.g. `localhost`).
   */
  appVersion: string;
  /**
   * Let the web SDK track a screen on every URL change. Defaults to `false`,
   * because a React Native app tracks its screens from JS, as on Android and iOS.
   */
  autoTrackScreens?: boolean;
}

/** Configuration for `WiseTrack.init`. */
export interface WTInitialConfig {
  /** App token from the WiseTrack panel. */
  appToken: string;
  /** Client secret from the WiseTrack panel. */
  clientSecret: string;
  /** Defaults to `PRODUCTION`. */
  userEnvironment?: WTUserEnvironment;
  /** Defaults to `WARN`. Use `DEBUG` while integrating. */
  logLevel?: WTLogLevel;
  /** Seconds to wait before tracking starts automatically. Defaults to 0. */
  trackingWaitingTime?: number;
  /**
   * Start tracking as soon as the SDK is ready. Defaults to `true`. Set it to
   * `false` to wait for consent, then call `WiseTrack.startTracking()`.
   */
  startTrackerAutomatically?: boolean;
  /** Your own device identifier, if you have one. */
  customDeviceId?: string;
  /** Tracker token attributed to installs that have no other source. */
  defaultTracker?: string;
  /** Handle WiseTrack deeplinks. Defaults to `true`. */
  deeplinkEnabled?: boolean;
  /**
   * Print machine-readable `[WT-AGENT]` diagnostics lines. Only takes effect
   * with `SANDBOX`. Defaults to `false`.
   */
  agentDiagnostics?: boolean;
  android?: WTAndroidConfig;
  ios?: WTIOSConfig;
  /** Required when the app runs on web. */
  web?: WTWebConfig;
}

/** Called with the deeplink URL and whether it is a deferred deeplink. */
export type DeeplinkHandler = (url: string, isDeferred: boolean) => void;

/** Called with each SDK log line that passes the configured log level. */
export type LogHandler = (level: WTLogLevel, message: string) => void;
