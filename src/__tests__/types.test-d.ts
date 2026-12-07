// This file is checked by `tsc` (yarn typecheck), not executed by Jest.
// It resolves the package by its public name, as an app does.
import {
  RevenueCurrency,
  WiseTrack,
  WTAndroidStore,
  WTEvent,
  WTLogLevel,
  type GetDefaultParams,
  type TypedTrackEvent,
  type TypedTrackRevenue,
  type TypedTrackScreen,
  type WTInitialConfig,
} from 'wisetrack-react-native';

declare module 'wisetrack-react-native' {
  interface WiseTrackEventMap {
    required_event: { id: string };
    void_event: void;
    optional_event: { source: string } | void;
  }
  interface WiseTrackRevenueMap {
    required_revenue: { id: string };
    void_revenue: void;
    optional_revenue: { source: string } | void;
  }
  interface WiseTrackScreenMap {
    required_screen: { id: string };
    void_screen: void;
    optional_screen: { source: string } | void;
  }
}

export const defaults: GetDefaultParams = (scope, data) => {
  const shared = { locale: 'en-US' };
  switch (scope) {
    case 'event':
      // @ts-expect-error Event data has no amount.
      void data.amount;
      return { ...shared, event_name: data.name };
    case 'revenue':
      return { ...shared, amount: data.amount, currency: data.currency };
    case 'screen':
      // @ts-expect-error Screen data has no currency.
      void data.currency;
      return {
        ...shared,
        screen_name: data.name,
        display_name: data.displayName,
      };
  }
};

declare const event: TypedTrackEvent;
declare const revenue: TypedTrackRevenue;
declare const screen: TypedTrackScreen;
event('required_event', { id: '1' });
// @ts-expect-error Required params must be supplied.
event('required_event');
// @ts-expect-error Mapped params must have the declared type.
event('required_event', { id: 1 });
event('void_event');
// @ts-expect-error Void events accept no params.
event('void_event', {});
event('optional_event');
event('optional_event', { source: 'app' });
// @ts-expect-error Optional params still enforce their shape.
event('optional_event', { source: 1 });
revenue('required_revenue', 1, RevenueCurrency.USD, { id: '1' });
// @ts-expect-error Required revenue params must be supplied.
revenue('required_revenue', 1, RevenueCurrency.USD);
revenue('void_revenue', 1, RevenueCurrency.USD);
// @ts-expect-error Void revenue accepts no params.
revenue('void_revenue', 1, RevenueCurrency.USD, {});
revenue('optional_revenue', 1, RevenueCurrency.USD);
revenue('optional_revenue', 1, RevenueCurrency.USD, { source: 'app' });
// @ts-expect-error Optional revenue params enforce their shape.
revenue('optional_revenue', 1, RevenueCurrency.USD, { source: 1 });
screen({ name: 'required_screen', params: { id: '1' } });
// @ts-expect-error Required screen params must be supplied.
screen({ name: 'required_screen' });
screen({ name: 'void_screen' });
// @ts-expect-error Void screens accept no params.
screen({ name: 'void_screen', params: {} });
screen({ name: 'optional_screen' });
screen({ name: 'optional_screen', params: { source: 'app' } });
// @ts-expect-error Optional screen params enforce their shape.
screen({ name: 'optional_screen', params: { source: 1 } });
event('unmapped', { custom: true });
declare const widened: string;
event(widened, { arbitrary: true });

// Core API
export const config: WTInitialConfig = {
  appToken: 'token',
  clientSecret: 'secret',
  logLevel: WTLogLevel.DEBUG,
  android: { store: WTAndroidStore.MYKET },
  ios: { store: 'my-custom-store', attWaitingInterval: null },
};
// @ts-expect-error clientSecret is required.
export const incomplete: WTInitialConfig = { appToken: 'token' };
// @ts-expect-error `none` is not a native log level.
export const noLogs: WTInitialConfig = { ...config, logLevel: 'none' };

void WiseTrack.trackEvent(WTEvent.revenueEvent('p', 1, RevenueCurrency.IRR));
// @ts-expect-error The currency must be one of RevenueCurrency.
void WiseTrack.trackEvent(WTEvent.revenueEvent('p', 1, 'XYZ'));
// @ts-expect-error Params are strings, numbers or booleans.
void WiseTrack.trackEvent(WTEvent.defaultEvent('e', { nested: {} }));
void WiseTrack.trackScreen({ name: 'home', type: 'bottom_sheet' });
// @ts-expect-error Unknown screen type.
void WiseTrack.trackScreen({ name: 'home', type: 'router' });

const remove: () => void = WiseTrack.addDeeplinkListener(
  (url: string, isDeferred: boolean) => console.log(url, isDeferred)
);
remove();
