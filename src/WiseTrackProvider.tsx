import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  WiseTrackContext,
  type DeeplinkSubscriber,
  type GetDefaultParams,
  type WiseTrackContextValue,
} from './context';
import { logger } from './logger';
import type { DeeplinkHandler, WTInitialConfig } from './types';
import { WiseTrack, addStartedListener, hasStarted } from './WiseTrack';

/** Links held for the first `useDeeplink` subscriber are capped, as in the SDK. */
const MAX_PENDING_DEEPLINKS = 10;

/**
 * Config accepted by {@link WiseTrackProvider}. Identical to `WTInitialConfig`.
 */
export type WiseTrackProviderConfig = WTInitialConfig;

/**
 * Props for {@link WiseTrackProvider}.
 */
export interface WiseTrackProviderProps {
  /**
   * The configuration used to initialize the WiseTrack SDK.
   *
   * The SDK is a singleton and is initialized only once, so this config is
   * read when the provider first mounts. Subsequent changes are ignored.
   */
  config: WiseTrackProviderConfig;
  /**
   * Called right before the SDK is initialized, with the config. Use it for
   * any setup that must happen before tracking starts, such as adding a log
   * listener. May return a promise; initialization waits for it. If it throws
   * or rejects, `init()` is skipped and {@link WiseTrackProviderProps.onError}
   * is called. Not called if the SDK was already started elsewhere.
   */
  onBeforeInit?: (config: WTInitialConfig) => void | Promise<void>;
  /**
   * Called when the SDK receives a WiseTrack deeplink, including the link that
   * opened the app and a deferred deeplink. The latest callback is always
   * used. Each link is delivered once.
   *
   * A handler that needs the navigator should use {@link useDeeplink}. That
   * hook receives the same links. If it is not mounted yet, the link stays
   * in memory until the first subscriber, then it is forgotten.
   */
  onDeeplink?: DeeplinkHandler;
  /**
   * Called once, when `WiseTrack.init()` resolves. StrictMode's extra effect
   * pass does not call it again.
   *
   * It means the native SDK accepted the config and started. The server
   * handshake continues in the background and reports problems only through
   * log lines; see `WiseTrack.addLogListener`.
   */
  onInitialized?: () => void;
  /**
   * Called if SDK initialization fails: invalid config, a missing native
   * module, or an error thrown by `onBeforeInit`.
   */
  onError?: (error: Error) => void;
  /**
   * Resolver for params merged into tracking hooks. Called at track-time with
   * the scope (`"event"`, `"revenue"`, or `"screen"`) and the hook callback's
   * arguments so you can tailor defaults per call. Should return (or resolve to)
   * the defaults for that scope. May be async — tracking awaits it before
   * sending. Per-call params override whatever it returns.
   *
   * @example
   * ```tsx
   * <WiseTrackProvider
   *   config={...}
   *   getDefaultParams={(scope, data) => {
   *     const shared = { locale: "en-US" };
   *     switch (scope) {
   *       case "event":
   *         return { ...shared, event_name: data.name };
   *       case "revenue":
   *         return { ...shared, amount: data.amount };
   *       case "screen":
   *         return { ...shared, screen_name: data.name };
   *     }
   *   }}
   * >
   * ```
   */
  getDefaultParams?: GetDefaultParams;
  children?: ReactNode;
}

function deliverDeeplink(
  subscriber: DeeplinkSubscriber,
  url: string,
  isDeferred: boolean
): void {
  try {
    subscriber(url, isDeferred);
  } catch (error) {
    logger.error('A useDeeplink handler threw.', error);
  }
}

/**
 * Initializes the WiseTrack SDK and exposes it to descendants via React context.
 *
 * Mount this once near the root of your app. Children can then read the SDK and
 * its status with {@link useWiseTrack}, or track via {@link useTrackEvent} /
 * {@link useTrackScreen}.
 *
 * @example
 * ```tsx
 * import { WiseTrackProvider } from "wisetrack-react-native";
 *
 * export default function App() {
 *   return (
 *     <WiseTrackProvider
 *       config={{
 *         appToken: "YOUR_APP_TOKEN",
 *         clientSecret: "YOUR_CLIENT_SECRET",
 *       }}
 *     >
 *       <Root />
 *     </WiseTrackProvider>
 *   );
 * }
 * ```
 */
export function WiseTrackProvider({
  config,
  onBeforeInit,
  onInitialized,
  onError,
  onDeeplink,
  getDefaultParams,
  children,
}: WiseTrackProviderProps) {
  const [isInitialized, setIsInitialized] = useState(() => hasStarted());
  const [error, setError] = useState<Error | null>(null);
  const errorRef = useRef(error);
  errorRef.current = error;

  // Guards against double initialization (e.g. React StrictMode in dev).
  const initStarted = useRef(false);
  // `onInitialized` is once per provider instance. StrictMode re-runs the
  // effect without resetting refs, so this stops the second pass.
  const notifiedInitRef = useRef(false);
  const [attempt, setAttempt] = useState(0);
  const configRef = useRef<WTInitialConfig>(config);
  // Init finishes asynchronously, so these must be the latest callbacks, not
  // the ones from the render that started `init()`.
  const callbacksRef = useRef({
    onBeforeInit,
    onInitialized,
    onError,
    onDeeplink,
  });

  callbacksRef.current = {
    onBeforeInit,
    onInitialized,
    onError,
    onDeeplink,
  };

  // This provider keeps one SDK deeplink listener while mounted and fans each
  // link out to `onDeeplink` and to `useDeeplink` subscribers. A link that
  // arrives with no `useDeeplink` mounted is held here for the first
  // subscriber, then dropped. Remounting a subscriber does not see it again.
  const providerMountedRef = useRef(false);
  const removeDeeplinkListenerRef = useRef<(() => void) | null>(null);
  const deeplinkSubscribersRef = useRef(new Set<DeeplinkSubscriber>());
  const pendingDeeplinksRef = useRef<{ url: string; isDeferred: boolean }[]>(
    []
  );
  const installDeeplinkListenerRef = useRef<() => void>(() => {});

  installDeeplinkListenerRef.current = () => {
    if (!providerMountedRef.current || removeDeeplinkListenerRef.current) {
      return;
    }
    removeDeeplinkListenerRef.current = WiseTrack.addDeeplinkListener(
      (url, isDeferred) => {
        // A throwing handler must not keep the link from the others.
        try {
          callbacksRef.current.onDeeplink?.(url, isDeferred);
        } catch (handlerError) {
          logger.error('onDeeplink threw.', handlerError);
        }
        const subscribers = [...deeplinkSubscribersRef.current];
        if (subscribers.length === 0) {
          const pending = pendingDeeplinksRef.current;
          pending.push({ url, isDeferred });
          if (pending.length > MAX_PENDING_DEEPLINKS) pending.shift();
          return;
        }
        for (const subscriber of subscribers) {
          deliverDeeplink(subscriber, url, isDeferred);
        }
      }
    );
  };

  const subscribeDeeplink = useCallback((handler: DeeplinkSubscriber) => {
    deeplinkSubscribersRef.current.add(handler);
    installDeeplinkListenerRef.current();
    const pending = pendingDeeplinksRef.current.splice(0);
    for (const event of pending) {
      deliverDeeplink(handler, event.url, event.isDeferred);
    }
    return () => {
      deeplinkSubscribersRef.current.delete(handler);
    };
  }, []);

  // Shared across StrictMode's mount → unmount → remount so `onBeforeInit`
  // runs once and the surviving mount still waits for it before `init()`.
  const beforeInitGate = useRef<Promise<void> | null>(null);

  // Set when `WiseTrack.clearDataAndStop()` stops the SDK, so `retry()` can
  // start it again.
  const stoppedRef = useRef(false);

  useEffect(
    () =>
      addStartedListener((isStarted) => {
        stoppedRef.current = !isStarted;
        if (!isStarted) notifiedInitRef.current = false;
        setIsInitialized(isStarted);
      }),
    []
  );

  const retry = useCallback(() => {
    if (hasStarted() || (!errorRef.current && !stoppedRef.current)) return;
    stoppedRef.current = false;
    initStarted.current = false;
    beforeInitGate.current = null;
    notifiedInitRef.current = false;
    setError(null);
    setAttempt((current) => current + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    providerMountedRef.current = true;

    const releaseDeeplinkListener = () => {
      providerMountedRef.current = false;
      // Detach so a link that arrives after unmount is not delivered here.
      // StrictMode runs this cleanup and then this effect again, which
      // reinstalls the listener before `init()` can emit.
      removeDeeplinkListenerRef.current?.();
      removeDeeplinkListenerRef.current = null;
    };

    const notifyInitialized = () => {
      if (notifiedInitRef.current) return;
      notifiedInitRef.current = true;
      callbacksRef.current.onInitialized?.();
    };

    installDeeplinkListenerRef.current();

    if (hasStarted()) {
      // State already reflects this via the lazy useState initializer.
      notifyInitialized();
      return releaseDeeplinkListener;
    }

    // `onBeforeInit` is the only true once-only side effect, so it is the only
    // thing guarded by `initStarted`. `WiseTrack.init()` is idempotent (it
    // returns the same in-flight promise on repeat calls), so wiring up the
    // promise handlers on every mount is safe — this is what makes StrictMode's
    // mount → unmount → remount cycle resolve correctly: the live (second)
    // mount gets a non-cancelled handler that actually flips `isInitialized`.
    if (!initStarted.current) {
      initStarted.current = true;
      beforeInitGate.current = (async () => {
        await callbacksRef.current.onBeforeInit?.(configRef.current);
      })();
    }

    void beforeInitGate.current
      ?.then(() => {
        if (cancelled) return;
        return WiseTrack.init(configRef.current).then(() => {
          if (cancelled) return;
          setIsInitialized(true);
          notifyInitialized();
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const normalized = err instanceof Error ? err : new Error(String(err));
        setError(normalized);
        callbacksRef.current.onError?.(normalized);
      });

    return () => {
      cancelled = true;
      releaseDeeplinkListener();
    };
    // `attempt` bumps only from `retry()`. Config and callbacks are read via refs.
  }, [attempt]);

  // Keep the latest `getDefaultParams` in a ref so the tracking callbacks can
  // call it at track-time instead of depending on it. This sidesteps the
  // inline-function identity problem entirely: callbacks never need to be
  // recreated, no matter how `getDefaultParams` is passed or how often it changes.
  const getDefaultParamsRef = useRef<GetDefaultParams | undefined>(
    getDefaultParams
  );
  getDefaultParamsRef.current = getDefaultParams;

  const value = useMemo<WiseTrackContextValue>(
    () => ({
      wiseTrack: WiseTrack,
      isInitialized,
      error,
      retry,
      getDefaultParamsRef,
      subscribeDeeplink,
    }),
    [isInitialized, error, retry, subscribeDeeplink]
  );

  return (
    <WiseTrackContext.Provider value={value}>
      {children}
    </WiseTrackContext.Provider>
  );
}
