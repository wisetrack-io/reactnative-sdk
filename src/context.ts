import { createContext, type RefObject } from 'react';
import type { RevenueCurrency, WTParam, WTScreen } from './types';
import type { WiseTrack } from './WiseTrack';

/**
 * The tracking scope passed to {@link GetDefaultParams}: `"event"` for
 * {@link useTrackEvent}, `"revenue"` for {@link useTrackRevenue}, and
 * `"screen"` for {@link useTrackScreen}.
 */
export type WiseTrackParamScope = 'event' | 'revenue' | 'screen';

/** Callback data passed to {@link GetDefaultParams} for {@link useTrackEvent}. */
export type GetDefaultParamsEventData = {
  name: string;
  params?: Record<string, WTParam | undefined>;
};

/** Callback data passed to {@link GetDefaultParams} for {@link useTrackRevenue}. */
export type GetDefaultParamsRevenueData = {
  name: string;
  amount: number;
  currency: RevenueCurrency;
  params?: Record<string, WTParam | undefined>;
};

/** Callback data passed to {@link GetDefaultParams} for {@link useTrackScreen}. */
export type GetDefaultParamsScreenData = WTScreen;

type GetDefaultParamsResult =
  | Record<string, WTParam | undefined>
  | undefined
  | Promise<Record<string, WTParam | undefined> | undefined>;

/**
 * Argument list for {@link GetDefaultParams}. A union of tuples, not overloads,
 * so `scope` and `data` stay correlated and `switch (scope)` narrows `data`.
 */
export type GetDefaultParamsArgs =
  | [scope: 'event', data: GetDefaultParamsEventData]
  | [scope: 'revenue', data: GetDefaultParamsRevenueData]
  | [scope: 'screen', data: GetDefaultParamsScreenData];

/**
 * Resolves provider-level default params for a given tracking scope. Called at
 * track-time with the scope and the hook callback's arguments so you can tailor
 * defaults per call. Should return (or resolve to) the params to merge for that
 * scope — return params common to every scope yourself if you need them. May be
 * async; tracking awaits it before sending. Per-call params override whatever
 * this resolves to (later wins).
 *
 * Values may be `undefined`; those entries are stripped before reaching the SDK,
 * so optional defaults can be returned inline without filtering them out first.
 */
export type GetDefaultParams = (
  ...args: GetDefaultParamsArgs
) => GetDefaultParamsResult;

/**
 * Internal subscriber used by {@link useDeeplink}.
 * A link is delivered once: live if this subscriber is mounted when it
 * arrives, otherwise to the first subscriber that mounts afterward.
 */
export type DeeplinkSubscriber = (url: string, isDeferred: boolean) => void;

/**
 * Value exposed by {@link WiseTrackProvider} through React context and consumed
 * by the {@link useWiseTrack} hook.
 */
export interface WiseTrackContextValue {
  /**
   * The WiseTrack SDK object. Use it to call any SDK method directly
   * (e.g. `wiseTrack.setEnabled(false)`).
   */
  wiseTrack: WiseTrack;
  /**
   * `true` once `WiseTrack.init()` has resolved: the native SDK accepted the
   * config and started. It does not mean the server has authenticated the app
   * yet; `wiseTrack.isInitialized()` reports that. Turns `false` again after
   * `wiseTrack.clearDataAndStop()`.
   */
  isInitialized: boolean;
  /**
   * The error thrown by `WiseTrack.init()`, or `null` if initialization
   * succeeded or has not finished yet.
   */
  error: Error | null;
  /**
   * Runs startup again, `onBeforeInit` then `init()`, after a failed init or
   * after `wiseTrack.clearDataAndStop()`. Does nothing while the SDK is
   * starting or running.
   */
  retry: () => void;
  /**
   * Live ref to the provider's default-params resolver. The tracking hooks call
   * it at track-time (not as a render dependency), so their callbacks stay
   * stable regardless of how `getDefaultParams` is passed or how often it
   * changes.
   *
   * See {@link GetDefaultParams}.
   */
  getDefaultParamsRef: RefObject<GetDefaultParams | undefined>;
  /**
   * Registers a deeplink listener. A link that arrived while no subscriber
   * was mounted is delivered once, then forgotten. Prefer {@link useDeeplink}.
   */
  subscribeDeeplink: (handler: DeeplinkSubscriber) => () => void;
}

/**
 * React context backing the WiseTrack provider. Prefer the {@link useWiseTrack}
 * hook over consuming this context directly.
 */
export const WiseTrackContext = createContext<WiseTrackContextValue | null>(
  null
);
