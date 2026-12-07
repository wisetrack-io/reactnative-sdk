# wisetrack-react-native

Official React Native SDK for [WiseTrack](https://wisetrack.io): attribution and analytics for Android, iOS and web, with a provider, hooks and full TypeScript types.

It uses WiseTrack Android SDK `io.wisetrack.sdk:core` 3.2.0, iOS SDK `WiseTrackLib` 3.0.0, and the standalone JavaScript SDK `wisetrack` 2.5.0 or later within major version 2. These releases isolate Sandbox and Production tracking data.

## Table of contents

- [Features](#features)
- [Requirements](#requirements)
- [Installation](#installation)
  - [Android](#android)
  - [iOS](#ios)
  - [Web](#web)
- [Quick start](#quick-start)
- [Tracking events](#tracking-events)
- [Tracking screens](#tracking-screens)
- [Deeplinks](#deeplinks)
- [Push and uninstall detection](#push-and-uninstall-detection)
- [Consent and control](#consent-and-control)
- [Logs and troubleshooting](#logs-and-troubleshooting)
- [API](#api)
- [Example](#example)
- [Contributing](#contributing)
- [License](#license)

## Features

- One TypeScript API for native Android, native iOS, and web apps.
- Initialization, custom and revenue events, screen tracking, and typed event maps.
- Deeplink and deferred-deeplink listeners, plus push-token forwarding for uninstall detection.
- Consent controls, tracking-permission support on iOS, platform store settings, and configurable logs.
- React provider and hooks, with direct `WiseTrack` methods available without React components.
- MIT-licensed React Native bridge; the underlying WiseTrack SDKs are proprietary and licensed separately.

## Requirements

- React 19.1.1 or later and React Native 0.82 or later (new architecture). Works with Expo development builds, not with Expo Go.
- Android 7.0 (API 24) or later.
- iOS 15.1 or later and Xcode 16 or later with Swift 6 for the native SDK's Swift package. Follow the Xcode requirement of your React Native version if it is newer.
- An app in the WiseTrack panel, with an app version whose **framework is `react_native`** for each platform you ship.

## Installation

```sh
npm install wisetrack-react-native
```

On iOS, install the React Native pods with `bundle exec pod install` from `ios/` when using Bundler, then build the generated `.xcworkspace` in Xcode. On Android, the React Native CLI autolinks the module.

### Android

The SDK adds the `INTERNET`, `ACCESS_NETWORK_STATE` and `AD_ID` permissions by itself. Everything else is optional and goes in `android/app/build.gradle`, only if you need it:

| Feature | Dependency |
|---|---|
| Advertising ID (`getAdId()`) | `com.google.android.gms:play-services-ads-identifier:18.2.0` |
| Google Play install referrer | `io.wisetrack.sdk:referrer:2.1.0` and `com.android.installreferrer:installreferrer:2.2` |
| Firebase installation ID | `com.google.firebase:firebase-installations:17.2.0` |
| Stores other than Google Play | `io.wisetrack.sdk:core-tools` (no version; it follows the SDK) |

`core-tools` must not be in a Google Play build. If you publish to several stores, add it per flavor (`myketImplementation "io.wisetrack.sdk:core-tools"`). The [Android SDK guide](https://github.com/wisetrack-io/android-sdk) lists the referrer libraries for CafeBazaar, Myket and Huawei.

An app for children should remove the advertising-ID permission:

```xml
<uses-permission android:name="com.google.android.gms.permission.AD_ID" tools:node="remove" />
```

For Google Play releases, include data handled by WiseTrack in the app's Data safety answers. The Android SDK can send device or other IDs (including the Advertising ID, an app-scoped install ID, and the Firebase installation ID if enabled), app interactions such as events, screens and sessions, app and device information, and install referrer data. It can also send a push token if your app passes one with `setFCMToken()`. Data is sent over HTTPS. Only report features and data that your app actually uses, and verify these disclosures against the WiseTrack Android SDK policy before submitting the store listing.

Google Play's SDK and Families policies apply to third-party SDKs too. The WiseTrack SDK guide says not to use the SDK in apps made for children because it uses the Advertising ID. In mixed-audience apps, follow Google Play's Families policy and start tracking only for eligible users. To delay tracking until your app has obtained any required consent, set `startTrackerAutomatically: false` and call `startTracking()` after consent.

See Google's [SDK requirements](https://support.google.com/googleplay/android-developer/answer/13323374) and [Advertising ID policy](https://support.google.com/googleplay/android-developer/answer/6048248).

### iOS

The React Native podspec uses `spm_dependency` to link the bridge against [the WiseTrack Swift package](https://github.com/wisetrack-io/ios-sdk-spm). The WiseTrack native iOS SDK provides its own `PrivacyInfo.xcprivacy` manifest. In Xcode, add `https://github.com/wisetrack-io/ios-sdk-spm.git` with the **Exact Version** rule at `3.0.0` and assign the `WiseTrackLib` product to the **app target**. Xcode then embeds the dynamic framework in the app bundle. Keep this version in sync when upgrading. Remove any older `pod 'WiseTrackLib'` declaration and reinstall Pods. CocoaPods handles React Native autolinking and Codegen.

Add to `Info.plist`:

```xml
<key>NSUserTrackingUsageDescription</key>
<string>We use this identifier to measure which campaigns bring users to the app.</string>
<key>BGTaskSchedulerPermittedIdentifiers</key>
<array>
  <string>io.wisetrack.sdk.bgtask</string>
</array>
<key>UIBackgroundModes</key>
<array>
  <string>fetch</string>
  <string>processing</string>
</array>
```

| Key | Why |
|---|---|
| `NSUserTrackingUsageDescription` | Shown in the App Tracking Transparency prompt. Without it the SDK skips the prompt and gets no IDFA. |
| `BGTaskSchedulerPermittedIdentifiers`, `UIBackgroundModes` | Let the SDK's background task run (heartbeat, uninstall detection). |

### Web

With [React Native for Web](https://necolas.github.io/react-native-web/), this package imports the standalone `wisetrack` npm SDK directly. It is an optional peer dependency so mobile-only apps can omit it. In a web app, install it alongside `wisetrack-react-native`:

```sh
npm install react-native-web react-dom 'wisetrack@^2.5.0'
```

Web has no app version to read, so pass it in the config as `web.appVersion`. The panel's web app version uses the site's host name as its package name (`localhost` while developing).

The package picks its web code by file name, so the bundler must try `.web.js` before `.js`. Expo's web build does this already. With Vite or webpack, list the web extensions first and resolve `react-native` to `react-native-web`:

```js
// Vite: vite.config.js
resolve: {
  extensions: ['.web.js', '.web.tsx', '.web.ts', '.js', '.tsx', '.ts', '.json'],
  alias: { 'react-native': 'react-native-web' },
}

// webpack 5: webpack.config.js
resolve: {
  extensions: ['.web.js', '.js', '.tsx', '.ts'],
  alias: { 'react-native': 'react-native-web' },
},
module: { rules: [{ test: /\.m?js$/, resolve: { fullySpecified: false } }] },
```

`fullySpecified: false` lets webpack resolve the package's one import without a file extension, which is what lets it choose the web file.

Differences on web:

- `init()` waits for the server and rejects if the server refuses, where Android and iOS resolve at once and only log server errors.
- After `clearDataAndStop()`, the SDK starts again only after the page reloads; `init()` rejects until then.
- Calls that only exist on phones (`getAdId`, `getIdfa`, `getReferrer`, `requestAppTrackingAuthorization`, `isWiseTrackNotification`) resolve `null` or `false`.

## Quick start

Wrap your app in the provider. It starts the SDK once, when it first mounts.

```tsx
import {
  WiseTrackProvider,
  WTAndroidStore,
  WTIOSStore,
  WTUserEnvironment,
} from 'wisetrack-react-native';

export default function App() {
  return (
    <WiseTrackProvider
      config={{
        appToken: 'YOUR_APP_TOKEN',
        clientSecret: 'YOUR_CLIENT_SECRET',
        userEnvironment: WTUserEnvironment.SANDBOX, // PRODUCTION for store builds
        android: { store: WTAndroidStore.PLAYSTORE },
        ios: { store: WTIOSStore.APPSTORE },
      }}
    >
      <Root />
    </WiseTrackProvider>
  );
}
```

The app version, package name and store that the SDK reports must match an app version in the panel exactly. The version and package name come from the build (`versionName` and `applicationId` on Android, `CFBundleShortVersionString` and the bundle identifier on iOS).

Without React, call the SDK directly:

```ts
import { WiseTrack } from 'wisetrack-react-native';

await WiseTrack.init({ appToken: '...', clientSecret: '...' });
```

### Configuration

| Option | Default | |
|---|---|---|
| `appToken`, `clientSecret` | required | From the WiseTrack panel. |
| `userEnvironment` | `PRODUCTION` | `SANDBOX` while integrating. |
| `logLevel` | `WARN` | `DEBUG`, `INFO`, `WARN` or `ERROR`. There is no "off". |
| `startTrackerAutomatically` | `true` | Set to `false` to wait for consent, then call `WiseTrack.startTracking()`. |
| `trackingWaitingTime` | `0` | Seconds to wait before tracking starts. |
| `deeplinkEnabled` | `true` | |
| `customDeviceId`, `defaultTracker` | none | |
| `agentDiagnostics` | `false` | Prints `[WT-AGENT]` diagnostics lines. Sandbox only. |
| `android.store` | `other` | `playstore`, `cafebazaar`, `myket`, `other`, or a custom name. |
| `android.oaidEnabled` | `false` | Needs `core-tools`. |
| `ios.store` | `other` | `appstore`, `sibche`, `sibapp`, `anardoni`, `sibirani`, `sibjo`, `other`, or a custom name. |
| `ios.attWaitingInterval` | `30` | Seconds to wait for the tracking-permission answer. `null` disables the wait. |
| `ios.requestATTAutomatically` | `true` | Let the SDK show the tracking-permission prompt. |
| `web.appVersion` | required on web | Must equal the web app version in the panel. |
| `web.autoTrackScreens` | `false` | Let the web SDK track a screen on every URL change. Off because the app tracks its screens from JS. |

Choose Sandbox or Production before initializing. To switch environments in a running Android app, restart the app. On web, reload the page.

## Tracking events

```tsx
import { RevenueCurrency, useTracker } from 'wisetrack-react-native';

function BuyButton() {
  const { trackEvent, trackRevenue } = useTracker();

  return (
    <Button
      title="Buy"
      onPress={() => {
        trackEvent('buy_pressed', { plan: 'pro' });
        trackRevenue('purchase', 9.99, RevenueCurrency.USD, { plan: 'pro' });
      }}
    />
  );
}
```

Params are strings, numbers or booleans; `undefined` values are dropped. Limits: event names and param keys up to 50 characters, param values up to 100, screen names up to 150. The SDK drops anything longer and logs why.

`getDefaultParams` on the provider adds params to every call. Per-call params win.

```tsx
<WiseTrackProvider config={config} getDefaultParams={() => ({ locale: 'en-US' })}>
```

Without hooks: `WiseTrack.trackEvent(WTEvent.defaultEvent('signup', { method: 'email' }))`.

## Tracking screens

The native SDKs cannot see React Native screens, so screens are reported from JavaScript:

```tsx
import { useTrackOnMount } from 'wisetrack-react-native';

function CheckoutScreen() {
  useTrackOnMount((t) =>
    t.trackScreen({ name: 'checkout', type: 'page', displayName: 'Checkout' })
  );
  // ...
}
```

`type` is `page`, `dialog`, `bottom_sheet`, `webview` or `other`. `useTrackOnChange` and `useTrackOnUnmount` cover the other lifecycle moments, and `useTrackScreen` returns a callback for manual calls.

## Deeplinks

`useDeeplink` receives each WiseTrack deeplink once, including the link that opened the app and a deferred deeplink resolved on first launch. Only WiseTrack links reach it; route your other links with React Native's `Linking` as usual.

```tsx
import { useDeeplink } from 'wisetrack-react-native';

function CampaignRedirect() {
  const navigation = useNavigation();
  useDeeplink((url, isDeferred) => {
    navigation.navigate('Campaign', { url, isDeferred });
  });
  return null;
}
```

Set up deep linking the way the [React Native docs](https://reactnative.dev/docs/linking) describe: intent filters on Android, URL types or Associated Domains on iOS, and the `RCTLinkingManager` calls in the iOS app delegate that the template already has. `WiseTrack.getLastDeeplink()` and `WiseTrack.getDeferredDeeplink()` return the stored values.

## Push and uninstall detection

The package does not depend on a push library. Pass the tokens from the one you use, and let WiseTrack claim its own silent messages:

```ts
import messaging from '@react-native-firebase/messaging';
import { WiseTrack } from 'wisetrack-react-native';

WiseTrack.setFCMToken(await messaging().getToken());
messaging().onTokenRefresh((token) => WiseTrack.setFCMToken(token));

const apnsToken = await messaging().getAPNSToken(); // iOS
if (apnsToken) WiseTrack.setAPNSToken(apnsToken);

messaging().setBackgroundMessageHandler(async (message) => {
  if (await WiseTrack.isWiseTrackNotification(message.data)) return;
  // handle your own message
});
```

## Consent and control

```ts
const { wiseTrack } = useWiseTrack();

await wiseTrack.setEnabled(false); // stop all tracking
await wiseTrack.startTracking(); // after consent, with startTrackerAutomatically: false
await wiseTrack.clearDataAndStop(); // delete stored data; the next init counts as a new install
```

On iOS, `wiseTrack.requestAppTrackingAuthorization()` shows the tracking-permission prompt yourself and resolves with the answer.

## Logs and troubleshooting

The native SDK reports server and network problems only as log lines. Listen for them, before init if you want the init lines:

```ts
const remove = WiseTrack.addLogListener((level, message) => {
  console.log(`[WiseTrack ${level}] ${message}`);
});
```

| What you see | Meaning |
|---|---|
| `SDK Config set`, then `SDK Authentication set` | Init succeeded. `WiseTrack.isInitialized()` now resolves `true`. |
| `Configuration failed: Application version not found or mismatch` | No app version in the panel matches this build's version, package name, store and framework (`react_native`). |
| `Configuration failed: SDK config not found` | This package version is not registered on the WiseTrack server yet. Contact WiseTrack support. |
| `The native module of 'wisetrack-react-native' was not found` | Rebuild the app after installing. On iOS run `pod install`. Expo Go is not supported. |

`isInitialized` from `useWiseTrack()` means the native SDK was started. It does not wait for the server; use the log lines or `wiseTrack.isInitialized()` for that.

## API

**Provider and hooks:** `WiseTrackProvider`, `useWiseTrack`, `useTracker`, `useTrackEvent`, `useTrackRevenue`, `useTrackScreen`, `useTrackOnMount`, `useTrackOnUnmount`, `useTrackOnChange`, `useDeeplink`.

**`WiseTrack`:** `init`, `isInitialized`, `isEnabled`, `setEnabled`, `setLogLevel`, `startTracking`, `stopTracking`, `clearDataAndStop`, `trackEvent`, `trackScreen`, `setFCMToken`, `setAPNSToken`, `isWiseTrackNotification`, `getLastDeeplink`, `getDeferredDeeplink`, `addDeeplinkListener`, `addLogListener`, and the platform-specific calls below. Every method returns a promise, except the two `add…Listener` methods, which return a function that removes the listener.

| Call | Android | iOS |
|---|---|---|
| `getAdId()`, `getReferrer()`, `setPackagesInfo()` | yes | resolves `null` / does nothing |
| `getIdfa()`, `requestAppTrackingAuthorization()`, `setAPNSToken()` | resolves `null` / `false` / does nothing | yes |

**Values:** `WTEvent`, `RevenueCurrency`, `WTUserEnvironment`, `WTLogLevel`, `WTAndroidStore`, `WTIOSStore`, `SDK_VERSION`.

**Typed event names:** augment `WiseTrackEventMap`, `WiseTrackRevenueMap` and `WiseTrackScreenMap` to have TypeScript check event names and their params.

```ts
declare module 'wisetrack-react-native' {
  interface WiseTrackEventMap {
    signup: { method: 'google' | 'email' };
    logout: void;
  }
}
```

## Example

See the [three-platform example](./example/README.md) for running the project, setting up the panel, and trying both Android store variants.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for the development workflow.

## License

The React Native wrapper is licensed under MIT. The underlying WiseTrack SDKs for Android, iOS, and web are proprietary and licensed separately under WiseTrack's SDK terms.
