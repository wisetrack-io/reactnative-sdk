/**
 * The module `WiseTrack.ts` talks to. On Android and iOS it is the Turbo Module;
 * on web, bundlers pick `nativeModule.web.ts`, which runs the web SDK instead.
 */
export { default } from './NativeWiseTrackReactNative';
export type { Spec } from './NativeWiseTrackReactNative';
