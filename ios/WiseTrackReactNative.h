#import <WiseTrackReactNativeSpec/WiseTrackReactNativeSpec.h>

@interface WiseTrackReactNative : NativeWiseTrackReactNativeSpecBase <NativeWiseTrackReactNativeSpec>

/// Registers the WiseTrack SDK's background task. The module calls this by
/// itself while the app launches. Call it from
/// `application:didFinishLaunchingWithOptions:` only if the SDK logs that the
/// background task could not be registered. Safe to call more than once.
+ (void)prepareInitialization;

@end
