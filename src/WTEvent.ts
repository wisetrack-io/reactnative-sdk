import type { RevenueCurrency, WTParam } from './types';

/**
 * An event to send with `WiseTrack.trackEvent`. Build one with
 * {@link WTEvent.defaultEvent} or {@link WTEvent.revenueEvent}.
 *
 * Limits enforced by the SDK: name and param keys at most 50 characters, param
 * values at most 100. An event outside these limits is dropped with a log
 * line.
 */
export class WTEvent {
  readonly name: string;
  readonly params: Record<string, WTParam>;
  readonly amount?: number;
  readonly currency?: RevenueCurrency;

  private constructor(
    name: string,
    params: Record<string, WTParam> | undefined,
    amount?: number,
    currency?: RevenueCurrency
  ) {
    this.name = name;
    this.params = params ?? {};
    this.amount = amount;
    this.currency = currency;
  }

  /** An event with no revenue attached. */
  static defaultEvent(name: string, params?: Record<string, WTParam>): WTEvent {
    return new WTEvent(name, params);
  }

  /** An event that reports revenue in the given currency. */
  static revenueEvent(
    name: string,
    amount: number,
    currency: RevenueCurrency,
    params?: Record<string, WTParam>
  ): WTEvent {
    return new WTEvent(name, params, amount, currency);
  }
}
