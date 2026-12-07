import Foundation
import UIKit
import WiseTrackLib

/// Calls the WiseTrack iOS SDK on behalf of the React Native module.
///
/// The SDK's public API is Swift-only, and a Turbo Module has to be written in
/// Objective-C++, so `WiseTrackReactNative.mm` forwards every call to this
/// class. This is the only file that imports `WiseTrackLib`.
///
/// Every SDK call runs on the main thread, as it does in a native app.
@objc(WiseTrackReactNativeImpl)
public final class WiseTrackReactNativeImpl: NSObject {
    public typealias Resolve = (Any?) -> Void
    public typealias Reject = (String?, String?, Error?) -> Void

    /// The SDK is a process-wide singleton and outlives a JS reload, which
    /// creates a new module instance. One shared object therefore owns the SDK
    /// callbacks, and the module that is alive sets the three handlers below.
    @objc public static let shared = WiseTrackReactNativeImpl()

    // The SDK calls back on its own queues while the module sets these from the
    // JS thread, so every access goes through `lock`.
    private let lock = NSLock()
    private var _onDeeplink: ((String, Bool) -> Void)?
    private var _onLog: ((String, String) -> Void)?
    private var _onAgentLine: ((String) -> Void)?
    private var _logForwarding = false

    @objc public var onDeeplink: ((String, Bool) -> Void)? {
        get { locked { _onDeeplink } }
        set { locked { _onDeeplink = newValue } }
    }

    @objc public var onLog: ((String, String) -> Void)? {
        get { locked { _onLog } }
        set { locked { _onLog = newValue } }
    }

    @objc public var onAgentLine: ((String) -> Void)? {
        get { locked { _onAgentLine } }
        set { locked { _onAgentLine = newValue } }
    }

    /// Whether SDK log lines are passed to `onLog`.
    @objc public var logForwarding: Bool {
        get { locked { _logForwarding } }
        set { locked { _logForwarding = newValue } }
    }

    private func locked<T>(_ body: () -> T) -> T {
        lock.lock()
        defer { lock.unlock() }
        return body()
    }

    private static var prepared = false
    private static var handledInitialURL = false
    private static var lastDeeplink: (url: URL, time: Date)?

    private override init() {
        super.init()
        // The SDK cannot remove a logger output, so add exactly one.
        WTLogger.shared.addOutput(output: LogOutput())
    }

    /// Registers the SDK's background task. iOS only allows that while the app
    /// is launching, long before JS calls `init`, so the module calls this from
    /// a launch notification. Safe to call more than once.
    @objc public static func prepareInitialization() {
        onMain {
            guard !prepared else { return }
            prepared = true
            WiseTrack.shared.prepareInitialization()
        }
    }

    // MARK: - Init and state

    @objc public func initSdk(_ config: [String: Any], resolve: @escaping Resolve, reject: @escaping Reject) {
        Self.onMain { [self] in
            guard let appToken = config["appToken"] as? String else {
                return reject(Self.invalidArguments, "init failed: appToken is required", nil)
            }
            guard let clientSecret = config["clientSecret"] as? String else {
                return reject(Self.invalidArguments, "init failed: clientSecret is required", nil)
            }

            // Tells the SDK, and through it the WiseTrack server, which wrapper
            // and wrapper version this is.
            ResourceWrapper.setSdkFramework(framework: "react_native")
            if let sdkVersion = config["sdkVersion"] as? String {
                ResourceWrapper.setSdkVersion(version: sdkVersion)
            }

            // `flatMap`, not `map`: an unknown store must fall back to `.other`, not nil.
            let storeName = (config["iosStore"] as? String)
                .flatMap { WTStoreName(rawValue: $0) } ?? .other
            let environment = (config["userEnvironment"] as? String)
                .flatMap { WTUserEnvironment(rawValue: $0) } ?? .production
            let agentDiagnostics = (config["agentDiagnostics"] as? Bool) ?? false

            if agentDiagnostics {
                // The app's stdout is not visible in Metro, so pass the lines to JS.
                WiseTrack.shared.setAgentDiagnosticsListener { [weak self] line in
                    self?.onAgentLine?(line)
                }
            } else {
                WiseTrack.shared.setAgentDiagnosticsListener(nil)
            }

            WiseTrack.shared.initialize(with: WTInitialConfig(
                appToken: appToken,
                clientSecret: clientSecret,
                storeName: storeName,
                environment: environment,
                logLevel: Self.logLevel(config["logLevel"] as? String),
                trackingWaitingTime: (config["trackingWaitingTime"] as? NSNumber)?.doubleValue ?? 0,
                startTrackerAutomatically: (config["startTrackerAutomatically"] as? Bool) ?? true,
                customDeviceId: config["customDeviceId"] as? String,
                defaultTracker: config["defaultTracker"] as? String,
                deeplinkEnabled: (config["deeplinkEnabled"] as? Bool) ?? true,
                // JS always sends this key: a number, or null for "do not wait".
                attWaitingInterval: (config["attWaitingInterval"] as? NSNumber)?.doubleValue,
                requestATTAutomatically: (config["requestATTAutomatically"] as? Bool) ?? true,
                // React Native renders every screen inside one view controller,
                // so the SDK's view-controller tracking would report nothing
                // useful. Screens are tracked from JS instead.
                screenTrackingConfig: WTScreenAutoTrackingConfig(enabled: false),
                agentDiagnostics: agentDiagnostics
            ))

            WiseTrack.shared.onDeeplinkReceived { [weak self] url, isDeferred in
                self?.onDeeplink?(url.absoluteString, isDeferred)
            }
            resolve(nil)
        }
    }

    @objc public func isInitialized(_ resolve: @escaping Resolve) {
        Self.onMain { resolve(WiseTrack.shared.isInitialized) }
    }

    @objc public func isEnabled(_ resolve: @escaping Resolve) {
        Self.onMain { resolve(WiseTrack.shared.isEnabled) }
    }

    @objc public func setEnabled(_ enabled: Bool, resolve: @escaping Resolve) {
        Self.onMain {
            WiseTrack.shared.setEnabled(enabled: enabled)
            resolve(nil)
        }
    }

    @objc public func setLogLevel(_ level: String, resolve: @escaping Resolve, reject: @escaping Reject) {
        Self.onMain {
            guard let logLevel = Self.logLevel(level) else {
                return reject(Self.invalidArguments, "setLogLevel failed: unknown log level '\(level)'", nil)
            }
            WiseTrack.shared.setLogLevel(logLevel)
            resolve(nil)
        }
    }

    @objc public func startTracking(_ resolve: @escaping Resolve) {
        Self.onMain {
            WiseTrack.shared.startTracking()
            resolve(nil)
        }
    }

    @objc public func stopTracking(_ resolve: @escaping Resolve) {
        Self.onMain {
            WiseTrack.shared.stopTracking()
            resolve(nil)
        }
    }

    @objc public func clearDataAndStop(_ resolve: @escaping Resolve) {
        Self.onMain {
            WiseTrack.shared.clearDataAndStop()
            resolve(nil)
        }
    }

    // MARK: - Events and screens

    @objc public func trackEvent(_ event: [String: Any], resolve: @escaping Resolve, reject: @escaping Reject) {
        Self.onMain {
            guard let name = event["name"] as? String else {
                return reject(Self.invalidArguments, "trackEvent failed: event name is required", nil)
            }
            let params = Self.params(event["params"])

            switch event["type"] as? String {
            case "default":
                WiseTrack.shared.trackEvent(WTEvent.default(for: name, params: params))
            case "revenue":
                guard let code = event["currency"] as? String,
                      let currency = RevenueCurrency(rawValue: code) else {
                    return reject(
                        Self.invalidArguments,
                        "trackEvent failed: unsupported revenue currency '\(event["currency"] ?? "nil")'",
                        nil
                    )
                }
                guard let amount = (event["amount"] as? NSNumber)?.doubleValue else {
                    return reject(Self.invalidArguments, "trackEvent failed: revenue amount is required", nil)
                }
                WiseTrack.shared.trackEvent(
                    WTEvent.revenue(for: name, currency: currency, amount: amount, params: params)
                )
            default:
                return reject(
                    Self.invalidArguments,
                    "trackEvent failed: unsupported event type '\(event["type"] ?? "nil")'",
                    nil
                )
            }
            resolve(nil)
        }
    }

    @objc public func trackScreen(_ screen: [String: Any], resolve: @escaping Resolve, reject: @escaping Reject) {
        Self.onMain {
            guard let name = screen["name"] as? String else {
                return reject(Self.invalidArguments, "trackScreen failed: screen name is required", nil)
            }
            WiseTrack.shared.trackScreen(WTScreen(
                name: name,
                type: Self.screenType(screen["type"] as? String),
                displayName: screen["displayName"] as? String,
                trigger: screen["trigger"] as? String,
                isAuto: (screen["isAuto"] as? Bool) == true,
                params: Self.params(screen["params"])
            ))
            resolve(nil)
        }
    }

    // MARK: - Push

    @objc public func setFCMToken(_ token: String, resolve: @escaping Resolve) {
        Self.onMain {
            WiseTrack.shared.setFCMToken(token: token)
            resolve(nil)
        }
    }

    @objc public func setAPNSToken(_ token: String, resolve: @escaping Resolve) {
        Self.onMain {
            WiseTrack.shared.setAPNSToken(token: token)
            resolve(nil)
        }
    }

    @objc public func isWiseTrackNotification(_ payload: [String: Any], resolve: @escaping Resolve) {
        Self.onMain {
            resolve(WiseTrack.shared.isWiseTrackNotificationPayload(userInfo: payload))
        }
    }

    // MARK: - Deeplinks

    /// Hands a URL that React Native's `Linking` module received to the SDK.
    /// The SDK only observes it; the app's own link handling is unaffected.
    @objc public func handleDeeplink(
        _ urlString: String,
        isInitial: Bool,
        resolve: @escaping Resolve,
        reject: @escaping Reject
    ) {
        Self.onMain {
            guard let url = URL(string: urlString) else {
                return reject(Self.invalidArguments, "handleDeeplink failed: invalid URL", nil)
            }
            if isInitial {
                // A JS reload reads the same launch URL again; report it once.
                guard !Self.handledInitialURL else { return resolve(nil) }
                Self.handledInitialURL = true
            }
            // The launch URL can also arrive as a `url` event; forward it once.
            if let last = Self.lastDeeplink, last.url == url, Date().timeIntervalSince(last.time) < 1 {
                return resolve(nil)
            }
            Self.lastDeeplink = (url, Date())
            WiseTrack.shared.handleDeepLink(with: url)
            resolve(nil)
        }
    }

    @objc public func getLastDeeplink(_ resolve: @escaping Resolve) {
        Self.onMain { resolve(WiseTrack.shared.getLastDeeplink()) }
    }

    @objc public func getDeferredDeeplink(_ resolve: @escaping Resolve) {
        Self.onMain { resolve(WiseTrack.shared.getDeferredDeeplink()) }
    }

    // MARK: - Identifiers

    @objc public func requestAppTrackingAuthorization(_ resolve: @escaping Resolve, reject: @escaping Reject) {
        Self.onMain {
            // Asking for tracking permission without this key crashes the app.
            guard Bundle.main.object(forInfoDictionaryKey: "NSUserTrackingUsageDescription") is String else {
                return reject(
                    "MISSING_INFO_PLIST_KEY",
                    "requestAppTrackingAuthorization failed: add NSUserTrackingUsageDescription to Info.plist",
                    nil
                )
            }
            WiseTrack.shared.requestAppTrackingAuthorization { isAuthorized in
                resolve(isAuthorized)
            }
        }
    }

    @objc public func getIdfa(_ resolve: @escaping Resolve) {
        Self.onMain { resolve(WiseTrack.shared.getIDFA()) }
    }

    // MARK: - Conversions

    private static let invalidArguments = "INVALID_ARGUMENTS"

    private static func onMain(_ work: @escaping () -> Void) {
        if Thread.isMainThread {
            work()
        } else {
            DispatchQueue.main.async(execute: work)
        }
    }

    /// Levels are mapped by name. The SDK's raw values are not part of its
    /// public interface, so they are never used.
    private static func logLevel(_ name: String?) -> WTLogLevel? {
        switch name {
        case "debug": return .debug
        case "info": return .info
        case "warn": return .warning
        case "error": return .error
        default: return nil
        }
    }

    fileprivate static func logLevelName(_ level: WTLogLevel) -> String {
        switch level {
        case .debug: return "debug"
        case .info: return "info"
        case .warning: return "warn"
        case .error: return "error"
        @unknown default: return "info"
        }
    }

    private static func screenType(_ name: String?) -> WTScreenType {
        switch name {
        case "page": return .page
        case "dialog": return .dialog
        case "bottom_sheet": return .bottomSheet
        case "webview": return .webView
        default: return .other
        }
    }

    private static func params(_ raw: Any?) -> [String: WTParam]? {
        return (raw as? [String: Any])?
            .filter { !($0.value is NSNull) }
            .mapValues { WTParam.convert(value: $0) }
    }
}

private final class LogOutput: WTLoggerOutput {
    func log(level: WTLogLevel, message: String, error: Error?) {
        let impl = WiseTrackReactNativeImpl.shared
        guard impl.logForwarding, let onLog = impl.onLog else { return }
        onLog(WiseTrackReactNativeImpl.logLevelName(level), message)
    }
}
