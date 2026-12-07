# WiseTrack React Native example

The SDK Playground runs on Android, iOS, and web. Set up the SDK in the configuration card, build default or revenue events with typed parameters, and inspect tracking status and logs in the same workspace.

## Install JavaScript dependencies

Run the commands from the repository root with the Node version in `.nvmrc`.

```sh
nvm install
nvm use
corepack enable
yarn install --immutable
```

You can invoke the bundled Yarn directly with `node .yarn/releases/yarn-4.18.1.cjs` if you do not use Corepack.

## Web

```sh
yarn example web
```

Open [localhost:5173](http://localhost:5173/). Vite resolves the web adapter to the standalone `wisetrack` npm SDK. `yarn example build:web` builds the same example against the compiled library and writes to `example/dist/`.

## Android

Install JDK 17, Android SDK Platform 36, Build-Tools 36.0.0, NDK 27.0.12077973, CMake 3.22.1, and Platform-Tools. Start an emulator from Android Studio or connect a device with USB debugging enabled. Set `ANDROID_HOME` to your Android SDK directory.

```sh
yarn example android             # play → playstore
yarn example android:cafebazaar  # cafebazaar → cafebazaar
yarn example android:myket       # myket → myket
yarn example android:other       # other → other
```

The flavor sets the initial Android store. You can pick a different store in the SDK configuration card before initializing WiseTrack. All variants use `wisetrackreactnative.example` as the application ID, so installing another variant replaces the installed one. `yarn example build:android` builds all Android flavors for ARM64.

If Google Maven is unreachable or returns 404 for the Android Gradle Plugin, opt in to the Myket mirror for the example:

```sh
WISETRACK_USE_MYKET_MAVEN=1 yarn example build:android
```

Set the same environment variable for any of the flavor run commands above.

## iOS

Install Xcode 27.2 and a Simulator runtime. Install the Ruby and CocoaPods dependencies from the example's Gemfile.

```sh
cd example
bundle install
bundle exec pod install --project-directory=ios
cd ..
open -a Simulator
yarn example ios
```

React Native autolinking and Codegen use CocoaPods. Xcode resolves `ios-sdk-spm` version `3.0.0` through SwiftPM. The example's app target already links the package product so Xcode embeds `WiseTrackLib.framework` at build time. Open `example/ios/WisetrackReactNativeExample.xcworkspace` for native debugging.

`yarn example build:ios` builds for Simulator and checks that the framework is present in the app bundle.

## Connect to a test app

Enter the token and client secret for a WiseTrack test app in **SDK configuration**. To prefill these fields locally, use the git-ignored `example/src/credentials.ts` created by Yarn. Configure a test app version in the panel for each target with the framework `react_native` and version `1.0`, or enter the panel version in **Web app version** on web.

| Target  | Package name                   | Store                                                |
| ------- | ------------------------------ | ---------------------------------------------------- |
| Android | `wisetrackreactnative.example` | Editable, with a flavor default                      |
| iOS     | `wisetrackreactnative.example` | Your selection in the example, defaulting to `other` |
| Web     | `localhost`                    | `other`                                              |

Select **Sandbox**, then **Initialize SDK**. **Refresh status** checks whether the SDK authenticated. To change environments, restart the example and select the new environment before initializing.

To exercise native deep-link delivery with your configured WiseTrack links, the example registers the `wisetrack-example` URL scheme on both mobile targets. The log shows receive and tracking status in the example.
