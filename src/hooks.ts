import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type DependencyList,
  type RefObject,
} from 'react';
import { logger } from './logger';
import type {
  DeeplinkHandler,
  RevenueCurrency,
  WTParam,
  WTScreen,
} from './types';
import { WTEvent } from './WTEvent';
import {
  WiseTrackContext,
  type GetDefaultParams,
  type GetDefaultParamsArgs,
  type WiseTrackContextValue,
} from './context';

/**
 * Params accepted by the tracking hooks. Values may be `undefined` — those
 * entries are stripped before reaching the SDK,
 * so you can pass optional values inline without filtering them out first.
 */
export type TrackingParams = Record<string, WTParam | undefined>;

/**
 * The shape a single mapped entry may declare for its params. Use `void` to
 * declare that an event/screen takes **no** params. Otherwise declare an object
 * of `WTParam` (`string | number | boolean`) values; mark individual keys
 * optional with `?` as usual.
 *
 * @example
 * ```ts
 * { method: "google" | "email"; referrer?: string }   // some required, some optional
 * void                                                 // no params at all
 * ```
 */
export type EventParamsShape = TrackingParams | void;

/**
 * Convenience shape for the event/revenue maps: a record of event name → params
 * shape (or `void`). Useful if you prefer defining a schema explicitly and
 * passing it as a generic argument, e.g. `useTracker<MyEvents>()`. For the
 * common case, augment {@link WiseTrackEventMap} / {@link WiseTrackRevenueMap}
 * instead.
 *
 * Note: this is intentionally **not** used as the generic *constraint* — TS
 * interfaces (which augmentation produces) don't satisfy an index signature, so
 * the maps are constrained to `object` instead.
 */
export type EventSchema = Record<string, EventParamsShape>;

/**
 * Convenience shape for the screen map: a record of screen name → params shape
 * (or `void`). Augment {@link WiseTrackScreenMap} for the common case.
 */
export type ScreenSchema = Record<string, EventParamsShape>;

/**
 * App-augmentable registry of **event** names and their param shapes, consumed
 * by {@link useTrackEvent} / {@link useTracker} / {@link useTrackOnChange} /
 * {@link useTrackOnMount} / {@link useTrackOnUnmount}.
 *
 * Augment it via TypeScript module augmentation to get autocompleted event
 * names and compile-time-checked params, while unmapped names keep working
 * (typed as optional {@link TrackingParams}) so you can adopt it incrementally.
 *
 * @example
 * ```ts
 * // wisetrack.d.ts (anywhere in your app's compilation)
 * import "wisetrack-react-native";
 *
 * declare module "wisetrack-react-native" {
 *   interface WiseTrackEventMap {
 *     signup: { method: "google" | "email" };
 *     logout: void; // takes no params
 *     page_view: { path: string; referrer?: string };
 *   }
 * }
 * ```
 */
// Empty by design: apps populate it via module augmentation.

export interface WiseTrackEventMap {}

/**
 * App-augmentable registry of **revenue** event names and their param shapes.
 * Mirrors {@link WiseTrackEventMap} but for {@link useTrackRevenue}. The
 * `amount` and `currency` arguments are always required; this only types the
 * trailing `params`.
 *
 * @example
 * ```ts
 * declare module "wisetrack-react-native" {
 *   interface WiseTrackRevenueMap {
 *     order_completed: { item_id: string; coupon?: string };
 *   }
 * }
 * ```
 */
// Empty by design: apps populate it via module augmentation.

export interface WiseTrackRevenueMap {}

/**
 * App-augmentable registry of **screen** names and their param shapes, consumed
 * by {@link useTrackScreen}. When a screen name is mapped, its `params` field is
 * type-checked (and required/forbidden as declared); unmapped names fall back to
 * the plain {@link WTScreen} shape.
 *
 * @example
 * ```ts
 * declare module "wisetrack-react-native" {
 *   interface WiseTrackScreenMap {
 *     product_detail: { product_id: string };
 *     home: void; // no params
 *   }
 * }
 * ```
 */
// Empty by design: apps populate it via module augmentation.

export interface WiseTrackScreenMap {}

/**
 * Resolves a mapped params shape `P` into the trailing tuple of a tracking
 * call: `void` → no argument, an optional shape (`Shape | void`) → optional
 * argument, otherwise a required argument.
 */
type ParamsArgs<P> = [P] extends [void]
  ? []
  : void extends P
    ? [params?: Exclude<P, void>]
    : [params: P];

/** Trailing args for an event/revenue name `E` given schema `TMap`. */
type TrackEventArgs<TMap, E extends string> = E extends keyof TMap
  ? ParamsArgs<TMap[E]>
  : [params?: TrackingParams];

/**
 * Type of the `trackEvent` callback. Defaults to the globally-augmented
 * {@link WiseTrackEventMap}; pass an explicit map to override per call site.
 */
export type TypedTrackEvent<TMap extends object = WiseTrackEventMap> = <
  E extends string,
>(
  name: E,
  ...args: TrackEventArgs<TMap, E>
) => Promise<void>;

/**
 * Type of the `trackRevenue` callback. `amount` and `currency` are always
 * required; only the trailing `params` is driven by `TMap` (defaults to the
 * globally-augmented {@link WiseTrackRevenueMap}).
 */
export type TypedTrackRevenue<TMap extends object = WiseTrackRevenueMap> = <
  E extends string,
>(
  name: E,
  amount: number,
  currency: RevenueCurrency,
  ...args: TrackEventArgs<TMap, E>
) => Promise<void>;

/** Resolves the `params` field of a typed screen object for shape `P`. */
type ScreenParamsField<P> = [P] extends [void]
  ? { params?: never }
  : void extends P
    ? { params?: Exclude<P, void> }
    : { params: P };

/**
 * The screen object accepted for screen name `N`. `N` is inferred from the
 * `name` property (a plain position, so inference is reliable); the conditional
 * only drives the `params` field, leaving unmapped names as plain
 * {@link WTScreen}.
 */
type TrackScreenArg<TMap, N extends string> = {
  readonly name: N;
} & Omit<WTScreen, 'name' | 'params'> &
  (N extends keyof TMap
    ? ScreenParamsField<TMap[N]>
    : { params?: WTScreen['params'] });

/**
 * Type of the `trackScreen` callback. Defaults to the globally-augmented
 * {@link WiseTrackScreenMap}; mapped names get their `params` type-checked,
 * unmapped names accept any {@link WTScreen}.
 */
export type TypedTrackScreen<TMap extends object = WiseTrackScreenMap> = <
  N extends string,
>(
  screen: TrackScreenArg<TMap, N>
) => Promise<void>;

function mergeDefinedParams(
  ...sources: Array<TrackingParams | undefined>
): Record<string, WTParam> | undefined {
  let result: Record<string, WTParam> | undefined;
  for (const source of sources) {
    if (!source) continue;
    for (const [key, value] of Object.entries(source)) {
      if (value === undefined) continue;
      result ??= {};
      result[key] = value;
    }
  }
  return result;
}

async function resolveDefaultParams(
  ref: RefObject<GetDefaultParams | undefined>,
  ...args: GetDefaultParamsArgs
): Promise<TrackingParams | undefined> {
  try {
    return await ref.current?.(...args);
  } catch (error) {
    logger.warn(
      'getDefaultParams threw; sending without default params.',
      error
    );
    return undefined;
  }
}

function runTrackedEffect(effect: () => void | Promise<void>): void {
  void Promise.resolve()
    .then(effect)
    .catch((error: unknown) => {
      logger.error('Tracking effect rejected.', error);
    });
}

/**
 * The set of tracking callbacks returned by {@link useTracker}.
 *
 * The generic params let you bind the tracker to typed schemas. They default to
 * the globally-augmented {@link WiseTrackEventMap} / {@link WiseTrackRevenueMap}
 * / {@link WiseTrackScreenMap}, so most apps never pass them explicitly — they
 * just augment those interfaces once.
 */
export interface Tracker<
  TEvents extends object = WiseTrackEventMap,
  TRevenues extends object = WiseTrackRevenueMap,
  TScreens extends object = WiseTrackScreenMap,
> {
  /** Tracks a default (interactive) event. See {@link useTrackEvent}. */
  trackEvent: TypedTrackEvent<TEvents>;
  /** Tracks a revenue event. See {@link useTrackRevenue}. */
  trackRevenue: TypedTrackRevenue<TRevenues>;
  /** Manually tracks a screen view. See {@link useTrackScreen}. */
  trackScreen: TypedTrackScreen<TScreens>;
}

/**
 * Returns the WiseTrack context: the SDK instance and its initialization status.
 *
 * Must be called from a component rendered inside a {@link WiseTrackProvider}.
 *
 * @example
 * ```tsx
 * const { wiseTrack, isInitialized } = useWiseTrack();
 * ```
 */
export function useWiseTrack(): WiseTrackContextValue {
  const context = useContext(WiseTrackContext);
  if (context === null) {
    throw new Error(
      'useWiseTrack must be used within a <WiseTrackProvider>. ' +
        'Wrap your app (or the relevant subtree) with <WiseTrackProvider config={...}>.'
    );
  }
  return context;
}

/**
 * Receives each WiseTrack deeplink once, including the link that opened the
 * app and a deferred deeplink resolved during init. Only links that belong to
 * WiseTrack are delivered; route other links with React Native's `Linking`.
 *
 * The provider holds a link that arrives before this hook is mounted (for
 * example a redirect rendered only after `isInitialized`, inside the
 * navigator) and delivers it to the first subscriber. Remounting does not
 * deliver it again. StrictMode's extra effect pass does not call `handler`
 * twice.
 *
 * @param handler - Called with the deeplink URL and whether it is deferred.
 *   Always the latest handler; an inline function does not go stale.
 *
 * @example
 * ```tsx
 * function CampaignRedirect() {
 *   const navigation = useNavigation();
 *
 *   useDeeplink((url, isDeferred) => {
 *     if (!isDeferred) return;
 *     navigation.navigate("Campaign", { url });
 *   });
 *
 *   return null;
 * }
 * ```
 */
export function useDeeplink(handler: DeeplinkHandler): void {
  const { subscribeDeeplink } = useWiseTrack();
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    return subscribeDeeplink((url, isDeferred) => {
      handlerRef.current(url, isDeferred);
    });
  }, [subscribeDeeplink]);
}

/**
 * Returns a stable callback that tracks a default (interactive) event. The
 * `WTEvent` is built internally via `WTEvent.defaultEvent`, so you only pass the
 * event name and optional params.
 *
 * @example
 * ```tsx
 * import { useTrackEvent } from "wisetrack-react-native";
 *
 * const trackEvent = useTrackEvent();
 * await trackEvent("signup", { method: "Google" });
 * ```
 *
 * Augment {@link WiseTrackEventMap} (or pass an explicit `TMap`) to get
 * autocompleted event names and compile-time-checked params.
 */
export function useTrackEvent<
  TMap extends object = WiseTrackEventMap,
>(): TypedTrackEvent<TMap> {
  const { wiseTrack, getDefaultParamsRef } = useWiseTrack();
  return useCallback(
    async (name: string, params?: TrackingParams) =>
      wiseTrack.trackEvent(
        WTEvent.defaultEvent(
          name,
          mergeDefinedParams(
            await resolveDefaultParams(getDefaultParamsRef, 'event', {
              name,
              params,
            }),
            params
          )
        )
      ),
    [wiseTrack, getDefaultParamsRef]
  ) as TypedTrackEvent<TMap>;
}

/**
 * Returns a stable callback that tracks a revenue event. The `WTEvent` is built
 * internally via `WTEvent.revenueEvent`, so you only pass the name, amount,
 * currency, and optional params.
 *
 * @example
 * ```tsx
 * import { useTrackRevenue, RevenueCurrency } from "wisetrack-react-native";
 *
 * const trackRevenue = useTrackRevenue();
 * await trackRevenue("order_completed", 99.99, RevenueCurrency.USD, {
 *   item_id: "SKU-123",
 * });
 * ```
 *
 * Augment {@link WiseTrackRevenueMap} (or pass an explicit `TMap`) to get
 * autocompleted revenue event names and compile-time-checked params.
 */
export function useTrackRevenue<
  TMap extends object = WiseTrackRevenueMap,
>(): TypedTrackRevenue<TMap> {
  const { wiseTrack, getDefaultParamsRef } = useWiseTrack();
  return useCallback(
    async (
      name: string,
      amount: number,
      currency: RevenueCurrency,
      params?: TrackingParams
    ) =>
      wiseTrack.trackEvent(
        WTEvent.revenueEvent(
          name,
          amount,
          currency,
          mergeDefinedParams(
            await resolveDefaultParams(getDefaultParamsRef, 'revenue', {
              name,
              amount,
              currency,
              params,
            }),
            params
          )
        )
      ),
    [wiseTrack, getDefaultParamsRef]
  ) as TypedTrackRevenue<TMap>;
}

/**
 * Returns a stable callback that tracks a screen view. Native automatic screen
 * tracking is off in React Native, so screens are reported from JS: with this
 * callback, or with {@link useTrackOnMount} in the screen component.
 *
 * @example
 * ```tsx
 * const trackScreen = useTrackScreen();
 * await trackScreen({ name: "checkout_step_2", type: "other", displayName: "Shipping" });
 * ```
 *
 * Augment {@link WiseTrackScreenMap} (or pass an explicit `TMap`) to type-check
 * the `params` of mapped screen names; unmapped names accept any {@link WTScreen}.
 */
export function useTrackScreen<
  TMap extends object = WiseTrackScreenMap,
>(): TypedTrackScreen<TMap> {
  const { wiseTrack, getDefaultParamsRef } = useWiseTrack();
  return useCallback(
    async (screen: WTScreen) =>
      wiseTrack.trackScreen({
        ...screen,
        params: mergeDefinedParams(
          await resolveDefaultParams(getDefaultParamsRef, 'screen', screen),
          screen.params
        ),
      }),
    [wiseTrack, getDefaultParamsRef]
  ) as TypedTrackScreen<TMap>;
}

/**
 * Convenience hook that bundles every tracking callback into one stable object.
 *
 * Returns `{ trackEvent, trackRevenue, trackScreen }`. The object is memoized,
 * so it is safe to use in dependency arrays. For initialization status use
 * {@link useWiseTrack}.
 *
 * @example
 * ```tsx
 * import { useTracker } from "wisetrack-react-native";
 *
 * const { trackEvent, trackRevenue, trackScreen } = useTracker();
 * await trackEvent("signup", { method: "Google" });
 * ```
 *
 * The generics default to the globally-augmented maps, so most callers use
 * `useTracker()` with no type args. Pass explicit schemas only when you want to
 * override them at a specific call site.
 */
export function useTracker<
  TEvents extends object = WiseTrackEventMap,
  TRevenues extends object = WiseTrackRevenueMap,
  TScreens extends object = WiseTrackScreenMap,
>(): Tracker<TEvents, TRevenues, TScreens> {
  const trackEvent = useTrackEvent<TEvents>();
  const trackRevenue = useTrackRevenue<TRevenues>();
  const trackScreen = useTrackScreen<TScreens>();
  return useMemo(
    () => ({ trackEvent, trackRevenue, trackScreen }),
    [trackEvent, trackRevenue, trackScreen]
  );
}

/**
 * Options for {@link useTrackOnChange}.
 */
export interface UseTrackOnChangeOptions {
  /**
   * Whether to fire on the first run. When `false`, the first eligible `deps`
   * value is recorded as a baseline *without* firing, so only subsequent
   * changes trigger the effect. Useful when the mount is already tracked
   * elsewhere (e.g. via {@link useTrackOnMount}) and you only care about later
   * transitions. Defaults to `false`.
   */
  fireOnMount?: boolean;
  /**
   * Master switch. While `false`, the effect never fires. Flipping it back to
   * `true` fires only if `deps` changed since the last fire (changes that
   * happened while disabled are caught on re-enable). Useful for gating on user
   * consent or a feature flag. Defaults to `true`.
   */
  enabled?: boolean;
  /**
   * When `true`, the first run waits until `isInitialized`. Defaults to
   * `false`: the effect sends immediately and the SDK queues the call until
   * tracking starts. Waiting drops the event if init fails, or if this
   * component unmounts before init finishes.
   */
  waitForInit?: boolean;
}

/**
 * Runs a tracking effect on mount (when `fireOnMount` is set) and again every
 * time the supplied `deps` change — without requiring the component to remount.
 *
 * This is the hook to reach for when a single mounted component represents
 * different things over time, e.g. a product page where only a route param
 * changes when navigating from product 1 to product 2. A mount-only hook would
 * fire just once; this fires for each distinct `deps` value, so both the
 * product 1 and product 2 views are tracked.
 *
 * The `effect` receives the {@link Tracker}, so you can raise any combination of
 * events from the same change (e.g. a screen view *and* a revenue event).
 *
 * Behavior details:
 * - Sends on the first eligible run. The SDK queues calls made before `init()`
 *   finishes, so a view that mounts and unmounts during startup is still
 *   recorded. Pass `waitForInit: true` to delay until `isInitialized` instead;
 *   if init fails, that run never happens.
 * - StrictMode-safe: the dev double-invoke does not double-fire, because runs
 *   are de-duplicated by comparing `deps` (via `Object.is`) against the last
 *   value that actually fired.
 * - Always calls the latest `effect` closure, so it never reads stale props.
 *
 * @param effect - Tracking effect to run; receives the {@link Tracker}.
 * @param deps - Keys that identify a distinct value; a change fires the effect.
 *   Keep the array the same length on every render.
 * @param options - See {@link UseTrackOnChangeOptions}.
 *
 * @example
 * ```tsx
 * function ProductPage({ productId }: { productId: string }) {
 *   // Initial view on mount — see {@link useTrackOnMount}.
 *   useTrackOnMount((t) => {
 *     t.trackScreen({ name: "product_detail", params: { product_id: productId } });
 *   });
 *
 *   // Later switches only (default: fireOnMount is false).
 *   useTrackOnChange(
 *     (t) => t.trackEvent("product_switched", { product_id: productId }),
 *     [productId],
 *   );
 *
 *   // Mount + every change in one hook — opt in with fireOnMount: true.
 *   useTrackOnChange(
 *     (t) => {
 *       t.trackScreen({ name: "product_detail", params: { product_id: productId } });
 *       t.trackRevenue("product_viewed", 0, RevenueCurrency.USD, { product_id: productId });
 *     },
 *     [productId],
 *     { fireOnMount: true },
 *   );
 * }
 * ```
 */
export function useTrackOnChange<
  TEvents extends object = WiseTrackEventMap,
  TRevenues extends object = WiseTrackRevenueMap,
  TScreens extends object = WiseTrackScreenMap,
>(
  effect: (
    tracker: Tracker<TEvents, TRevenues, TScreens>
  ) => void | Promise<void>,
  deps: DependencyList,
  options?: UseTrackOnChangeOptions
): void {
  const {
    fireOnMount = false,
    enabled = true,
    waitForInit = false,
  } = options ?? {};

  const tracker = useTracker<TEvents, TRevenues, TScreens>();
  const { isInitialized } = useWiseTrack();

  const effectRef = useRef(effect);
  effectRef.current = effect;

  const lastFiredDepsRef = useRef<DependencyList | null>(null);

  useEffect(() => {
    if (!enabled || (waitForInit && !isInitialized)) return;

    const prev = lastFiredDepsRef.current;
    const isInitialRun = prev === null;

    if (!isInitialRun) {
      const unchanged =
        prev.length === deps.length &&
        prev.every((value, index) => Object.is(value, deps[index]));
      if (unchanged) return;
    }

    // Record the baseline before deciding whether to fire, so a skipped initial
    // run still anchors future change detection.
    lastFiredDepsRef.current = deps;

    if (isInitialRun && !fireOnMount) return;

    runTrackedEffect(() => effectRef.current(tracker));
    // `effect` is read via a ref; `deps` is spread so the effect re-runs when
    // the caller's keys change. StrictMode double-invokes are de-duplicated
    // above via `lastFiredDepsRef`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, fireOnMount, waitForInit, isInitialized, tracker, ...deps]);
}

/**
 * Options for {@link useTrackOnMount} and {@link useTrackOnUnmount}.
 */
export interface UseTrackLifecycleOptions {
  /**
   * Master switch. While `false`, the effect never fires. Defaults to `true`.
   */
  enabled?: boolean;
  /**
   * When `true`, the effect waits until `isInitialized`. Defaults to `false`:
   * the effect sends immediately and the SDK queues the call until tracking
   * starts. Waiting drops the event if init fails, or if this component
   * unmounts before init finishes.
   */
  waitForInit?: boolean;
}

/**
 * Runs a tracking effect once, on mount. StrictMode-safe: the dev double-invoke
 * does not double-fire. The SDK queues the call if initialization has not
 * finished; pass `waitForInit: true` to delay until `isInitialized` instead.
 *
 * Use this for a screen or modal opening, or any one-shot analytics tied to
 * mount. For updates while the component stays mounted, use
 * {@link useTrackOnChange}. For cleanup analytics, use {@link useTrackOnUnmount}.
 *
 * The `effect` receives the {@link Tracker}, so you can raise any combination of
 * events from the same mount.
 *
 * @param effect - Tracking effect to run; receives the {@link Tracker}.
 * @param options - See {@link UseTrackLifecycleOptions}.
 *
 * @example
 * ```tsx
 * function CheckoutModal() {
 *   useTrackOnMount((t) => {
 *     t.trackScreen({ name: "checkout_modal", type: "dialog", displayName: "Checkout" });
 *     t.trackEvent("checkout_started");
 *   });
 * }
 * ```
 */
export function useTrackOnMount<
  TEvents extends object = WiseTrackEventMap,
  TRevenues extends object = WiseTrackRevenueMap,
  TScreens extends object = WiseTrackScreenMap,
>(
  effect: (
    tracker: Tracker<TEvents, TRevenues, TScreens>
  ) => void | Promise<void>,
  options?: UseTrackLifecycleOptions
): void {
  const { enabled = true, waitForInit = false } = options ?? {};

  const tracker = useTracker<TEvents, TRevenues, TScreens>();
  const { isInitialized } = useWiseTrack();
  const ready = !waitForInit || isInitialized;

  const firedRef = useRef(false);
  const effectRef = useRef(effect);
  effectRef.current = effect;

  useEffect(() => {
    if (!enabled || !ready || firedRef.current) return;
    firedRef.current = true;
    runTrackedEffect(() => effectRef.current(tracker));
  }, [enabled, ready, tracker]);
}

/**
 * Runs a tracking effect when the component unmounts. The SDK queues the call
 * if initialization has not finished. Pass `waitForInit: true` to skip the
 * event when this component unmounts before `isInitialized`.
 *
 * Always calls the latest `effect` closure via a ref, so it never reads stale
 * props at unmount time.
 *
 * Behavior details:
 * - StrictMode-safe: React's dev-time mount → cleanup → remount cycle does not
 *   double-fire. Cleanup is deferred to a microtask and skipped when a new
 *   effect run has already happened (same generation guard used for effect
 *   re-runs when `enabled` / `waitForInit` / `isInitialized` change).
 *
 * @param effect - Tracking effect to run; receives the {@link Tracker}.
 * @param options - See {@link UseTrackLifecycleOptions}.
 *
 * @example
 * ```tsx
 * function TimerSession({ sessionId }: { sessionId: string }) {
 *   useTrackOnUnmount((t) =>
 *     t.trackEvent("session_ended", { session_id: sessionId }),
 *   );
 * }
 * ```
 */
export function useTrackOnUnmount<
  TEvents extends object = WiseTrackEventMap,
  TRevenues extends object = WiseTrackRevenueMap,
  TScreens extends object = WiseTrackScreenMap,
>(
  effect: (
    tracker: Tracker<TEvents, TRevenues, TScreens>
  ) => void | Promise<void>,
  options?: UseTrackLifecycleOptions
): void {
  const { enabled = true, waitForInit = false } = options ?? {};

  const tracker = useTracker<TEvents, TRevenues, TScreens>();
  const { isInitialized } = useWiseTrack();

  const effectRef = useRef(effect);
  effectRef.current = effect;

  const generationRef = useRef(0);

  useEffect(() => {
    const generation = ++generationRef.current;

    if (!enabled || (waitForInit && !isInitialized)) return;

    return () => {
      const genAtCleanup = generation;
      // A resolved promise is a microtask; `queueMicrotask` is not in the
      // type definitions React Native ships.
      void Promise.resolve().then(() => {
        // Read the live generation: a newer effect cancels this deferred cleanup.
        // eslint-disable-next-line react-hooks/exhaustive-deps
        if (generationRef.current !== genAtCleanup) return;
        runTrackedEffect(() => effectRef.current(tracker));
      });
    };
  }, [enabled, waitForInit, isInitialized, tracker]);
}
