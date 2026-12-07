import { TurboModuleRegistry } from 'react-native';
import type { CodegenTypes, TurboModule } from 'react-native';

/**
 * Native module contract. This file is read by React Native's code generator,
 * which produces the Kotlin base class and the Objective-C protocol the native
 * sides implement. It is internal: apps use the `WiseTrack` object instead.
 *
 * The init config, event, screen and notification payloads cross as untyped
 * objects. `WiseTrack.ts` builds them, so their shape is fixed in one place,
 * and each native side reads them by key.
 */

export type NativeDeeplinkEvent = {
  url: string;
  isDeferred: boolean;
};

export type NativeLogEvent = {
  /** `debug` | `info` | `warn` | `error` */
  level: string;
  message: string;
};

export type NativeAgentLineEvent = {
  line: string;
};

export interface Spec extends TurboModule {
  initSdk(config: CodegenTypes.UnsafeObject): Promise<void>;
  isInitialized(): Promise<boolean>;
  isEnabled(): Promise<boolean>;
  setEnabled(enabled: boolean): Promise<void>;
  setLogLevel(level: string): Promise<void>;
  startTracking(): Promise<void>;
  stopTracking(): Promise<void>;
  clearDataAndStop(): Promise<void>;

  trackEvent(event: CodegenTypes.UnsafeObject): Promise<void>;
  trackScreen(screen: CodegenTypes.UnsafeObject): Promise<void>;

  setFCMToken(token: string): Promise<void>;
  /** iOS only. Resolves without effect on Android. */
  setAPNSToken(token: string): Promise<void>;
  isWiseTrackNotification(payload: CodegenTypes.UnsafeObject): Promise<boolean>;

  /**
   * iOS only: hands a URL from React Native's `Linking` to the SDK. Android
   * reads links from the Activity intent natively, so this is a no-op there.
   */
  handleDeeplink(url: string, isInitial: boolean): Promise<void>;
  getLastDeeplink(): Promise<string | null>;
  getDeferredDeeplink(): Promise<string | null>;

  /** iOS only. Resolves `false` on Android. */
  requestAppTrackingAuthorization(): Promise<boolean>;
  /** iOS only. Resolves `null` on Android. */
  getIdfa(): Promise<string | null>;
  /** Android only. Resolves `null` on iOS. */
  getAdId(): Promise<string | null>;
  /** Android only. Resolves `null` on iOS. */
  getReferrer(): Promise<string | null>;
  /** Android only. Resolves without effect on iOS. */
  setPackagesInfo(): Promise<void>;

  /** Turns forwarding of SDK log lines to `onLog` on or off. */
  setLogForwarding(enabled: boolean): void;

  readonly onDeeplink: CodegenTypes.EventEmitter<NativeDeeplinkEvent>;
  readonly onLog: CodegenTypes.EventEmitter<NativeLogEvent>;
  readonly onAgentLine: CodegenTypes.EventEmitter<NativeAgentLineEvent>;
}

export default TurboModuleRegistry.get<Spec>('WiseTrackReactNative');
