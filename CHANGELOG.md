# Changelog

The major version follows the major version of the WiseTrack Android SDK, as the Flutter plugin's does. Minor and patch releases are changes to this package.

## 3.1.0

- Release `wisetrack-react-native` 3.1.0.
- Update platform SDKs: Android 3.2.1, iOS 3.0.1 via SwiftPM, and Web `wisetrack` ^2.5.1.
- Update the SDK version reported by the React Native package to 3.1.0.

## 3.0.0

First version.

- `WiseTrack` core API over the native Android and iOS SDKs: init, events, revenue events, screens, deeplinks, push tokens, tracking permission (iOS), advertising ID and referrer (Android), enable/disable, log listener.
- `WiseTrackProvider` and hooks with the same names and behaviour as `wisetrack-react`.
- Turbo Native Module; needs React Native 0.82 or later.
- Web through React Native for Web with the standalone WiseTrack JavaScript SDK (`wisetrack`, an optional peer dependency).
- Sandbox and Production tracking data are isolated by the underlying SDK on all three platforms.
- The iOS host resolves the WiseTrack binary with SwiftPM. Remove an existing direct `WiseTrackLib` CocoaPods dependency before installing.
