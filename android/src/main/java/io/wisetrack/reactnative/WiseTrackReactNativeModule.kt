package io.wisetrack.reactnative

import android.app.Activity
import android.content.Intent
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.UiThreadUtil
import io.wisetrack.sdk.core.WiseTrack
import io.wisetrack.sdk.core.models.RevenueCurrency
import io.wisetrack.sdk.core.models.WTEvent
import io.wisetrack.sdk.core.models.WTInitialConfig
import io.wisetrack.sdk.core.models.WTLogLevel
import io.wisetrack.sdk.core.models.WTParam
import io.wisetrack.sdk.core.models.WTScreen
import io.wisetrack.sdk.core.models.WTScreenType
import io.wisetrack.sdk.core.models.WTStoreName
import io.wisetrack.sdk.core.models.WTUserEnvironment
import io.wisetrack.sdk.core.resources.WTLoggerOutput
import io.wisetrack.sdk.core.screen.WTScreenAutoTrackingConfig
import io.wisetrack.sdk.core.utils.wrapper.ResourceWrapper

/**
 * Bridges the JS `WiseTrack` object to the native WiseTrack Android SDK.
 *
 * Every SDK call runs on the main thread, as it does in a native app: the SDK
 * registers lifecycle observers, which Android only allows from that thread.
 */
class WiseTrackReactNativeModule(reactContext: ReactApplicationContext) :
  NativeWiseTrackReactNativeSpec(reactContext), ActivityEventListener {

  private val appContext get() = reactApplicationContext.applicationContext

  init {
    currentModule = this
    reactContext.addActivityEventListener(this)
    UiThreadUtil.runOnUiThread {
      // Creates the SDK's internal singleton without a config, so calls made
      // before `initSdk` (for example from a headless push handler) are safe.
      WiseTrack.ensureInitialized(appContext)
      registerLoggerOnce()
    }
  }

  override fun invalidate() {
    reactApplicationContext.removeActivityEventListener(this)
    if (currentModule === this) currentModule = null
    super.invalidate()
  }

  /** Runs [block] on the main thread and settles [promise] with its result. */
  private fun onMain(promise: Promise, method: String, block: () -> Any?) {
    UiThreadUtil.runOnUiThread {
      try {
        WiseTrack.ensureInitialized(appContext)
        promise.resolve(block())
      } catch (e: Throwable) {
        promise.reject(ERROR_CODE, "$method failed: ${e.message}", e)
      }
    }
  }

  // -- Init and state ------------------------------------------------------

  override fun initSdk(config: ReadableMap, promise: Promise) = onMain(promise, "init") {
    val appToken = requireNotNull(config.string("appToken")) { "appToken is required" }
    val clientSecret = requireNotNull(config.string("clientSecret")) { "clientSecret is required" }
    val environment = when (config.string("userEnvironment")) {
      "sandbox" -> WTUserEnvironment.SANDBOX
      else -> WTUserEnvironment.PRODUCTION
    }
    check(selectedEnvironment == null || selectedEnvironment == environment) {
      "Restart the Android app before changing the WiseTrack environment."
    }

    // Tells the SDK, and through it the WiseTrack server, which wrapper and
    // wrapper version this is.
    ResourceWrapper(appContext).apply {
      setFramework(FRAMEWORK)
      config.string("sdkVersion")?.let { setVersion(it) }
    }

    val initialConfig = WTInitialConfig(
      appToken = appToken,
      clientSecret = clientSecret,
      environment = environment,
      storeName = storeName(config.string("androidStore")),
      trackingWaitingTime = config.double("trackingWaitingTime")?.toInt() ?: 0,
      startTrackerAutomatically = config.boolean("startTrackerAutomatically") ?: true,
      customDeviceId = config.string("customDeviceId"),
      defaultTracker = config.string("defaultTracker"),
      deeplinkEnabled = config.boolean("deeplinkEnabled") ?: true,
      logLevel = logLevel(config.string("logLevel")) ?: WTLogLevel.WARNING,
      oaidEnabled = config.boolean("oaidEnabled") ?: false,
      // React Native renders every screen inside one Activity, so the SDK's
      // Activity and Fragment tracking would report nothing useful. Screens
      // are tracked from JS instead.
      screenTrackingConfig = WTScreenAutoTrackingConfig(enabled = false),
    ).apply {
      agentDiagnostics = config.boolean("agentDiagnostics") ?: false
    }

    WiseTrack.initialize(appContext, initialConfig)
    selectedEnvironment = environment
    sdkStarted = true

    WiseTrack.setOnDeeplinkListener { intent, isDeferred ->
      intent.dataString?.let { url -> currentModule?.emitDeeplink(url, isDeferred) }
    }

    // The SDK reads the launch intent in Activity lifecycle callbacks, but JS
    // starts it after the first Activity has already resumed. Hand over the
    // intent that is current now; the SDK handles each intent only once.
    (pendingIntent ?: reactApplicationContext.currentActivity?.intent)?.let(::processIntent)
    pendingIntent = null
    null
  }

  override fun isInitialized(promise: Promise) = onMain(promise, "isInitialized") {
    WiseTrack.isInitialized
  }

  override fun isEnabled(promise: Promise) = onMain(promise, "isEnabled") {
    WiseTrack.isEnabled
  }

  override fun setEnabled(enabled: Boolean, promise: Promise) = onMain(promise, "setEnabled") {
    WiseTrack.setEnabled(enabled)
    null
  }

  override fun setLogLevel(level: String, promise: Promise) = onMain(promise, "setLogLevel") {
    WiseTrack.setLogLevel(requireNotNull(logLevel(level)) { "unknown log level '$level'" })
    null
  }

  override fun startTracking(promise: Promise) = onMain(promise, "startTracking") {
    WiseTrack.startTracking()
    null
  }

  override fun stopTracking(promise: Promise) = onMain(promise, "stopTracking") {
    WiseTrack.stopTracking()
    null
  }

  override fun clearDataAndStop(promise: Promise) = onMain(promise, "clearDataAndStop") {
    WiseTrack.clearDataAndStop()
    sdkStarted = false
    null
  }

  // -- Events and screens --------------------------------------------------

  override fun trackEvent(event: ReadableMap, promise: Promise) = onMain(promise, "trackEvent") {
    val name = requireNotNull(event.string("name")) { "event name is required" }
    val params = params(event.map("params"))

    val wtEvent = when (val type = event.string("type")) {
      "default" -> WTEvent.defaultEvent(name, params = params)
      "revenue" -> {
        val code = requireNotNull(event.string("currency")) { "revenue currency is required" }
        WTEvent.revenueEvent(
          name,
          currency = requireNotNull(RevenueCurrency.values().firstOrNull { it.name == code }) {
            "unsupported revenue currency '$code'"
          },
          amount = requireNotNull(event.double("amount")) { "revenue amount is required" },
          params = params,
        )
      }
      else -> throw IllegalArgumentException("unsupported event type '$type'")
    }
    WiseTrack.trackEvent(wtEvent)
    null
  }

  override fun trackScreen(screen: ReadableMap, promise: Promise) = onMain(promise, "trackScreen") {
    val wtScreen = WTScreen(
      name = requireNotNull(screen.string("name")) { "screen name is required" },
      type = when (screen.string("type")) {
        "page" -> WTScreenType.PAGE
        "dialog" -> WTScreenType.DIALOG
        "bottom_sheet" -> WTScreenType.BOTTOM_SHEET
        "webview" -> WTScreenType.WEB_VIEW
        else -> WTScreenType.OTHER
      },
      displayName = screen.string("displayName"),
      trigger = screen.string("trigger"),
      params = params(screen.map("params")),
    )
    wtScreen.isAuto = screen.boolean("isAuto") ?: false
    WiseTrack.trackScreen(wtScreen)
    null
  }

  // -- Push ----------------------------------------------------------------

  override fun setFCMToken(token: String, promise: Promise) = onMain(promise, "setFCMToken") {
    WiseTrack.setFCMToken(token)
    null
  }

  override fun setAPNSToken(token: String, promise: Promise) {
    // APNs does not exist on Android.
    promise.resolve(null)
  }

  override fun isWiseTrackNotification(payload: ReadableMap, promise: Promise) =
    onMain(promise, "isWiseTrackNotification") {
      // The SDK expects the FCM data payload, whose values are all strings.
      val data = payload.toHashMap()
        .filterValues { it != null }
        .mapValues { (_, value) -> value.toString() }
      WiseTrack.isWiseTrackNotificationPayload(data)
    }

  // -- Deeplinks -----------------------------------------------------------

  override fun handleDeeplink(url: String, isInitial: Boolean, promise: Promise) {
    // Android links arrive as Activity intents; see `onNewIntent` and `initSdk`.
    promise.resolve(null)
  }

  override fun getLastDeeplink(promise: Promise) = onMain(promise, "getLastDeeplink") {
    WiseTrack.getLastDeeplink()
  }

  override fun getDeferredDeeplink(promise: Promise) = onMain(promise, "getDeferredDeeplink") {
    WiseTrack.getDeferredDeeplink()
  }

  override fun onNewIntent(intent: Intent) {
    UiThreadUtil.runOnUiThread { processIntent(intent) }
  }

  override fun onActivityResult(
    activity: Activity,
    requestCode: Int,
    resultCode: Int,
    data: Intent?,
  ) = Unit

  private fun processIntent(intent: Intent) {
    if (intent.data == null) return
    if (sdkStarted) WiseTrack.processDeeplink(intent) else pendingIntent = intent
  }

  private fun emitDeeplink(url: String, isDeferred: Boolean) {
    emitOnDeeplink(
      Arguments.createMap().apply {
        putString("url", url)
        putBoolean("isDeferred", isDeferred)
      }
    )
  }

  // -- Identifiers ---------------------------------------------------------

  override fun requestAppTrackingAuthorization(promise: Promise) {
    // App Tracking Transparency is an iOS feature.
    promise.resolve(false)
  }

  override fun getIdfa(promise: Promise) {
    promise.resolve(null)
  }

  override fun getAdId(promise: Promise) = onMain(promise, "getAdId") {
    WiseTrack.getADID()
  }

  override fun getReferrer(promise: Promise) = onMain(promise, "getReferrer") {
    WiseTrack.getReferrer()
  }

  override fun setPackagesInfo(promise: Promise) = onMain(promise, "setPackagesInfo") {
    WiseTrack.setPackagesInfo()
    null
  }

  // -- Logging -------------------------------------------------------------

  override fun setLogForwarding(enabled: Boolean) {
    logForwarding = enabled
  }

  private fun emitLog(level: WTLogLevel, message: String) {
    emitOnLog(
      Arguments.createMap().apply {
        putString(
          "level",
          when (level) {
            WTLogLevel.DEBUG -> "debug"
            WTLogLevel.INFO -> "info"
            WTLogLevel.WARNING -> "warn"
            WTLogLevel.ERROR -> "error"
          },
        )
        putString("message", message)
      }
    )
  }

  // -- Conversions ---------------------------------------------------------

  private fun logLevel(level: String?): WTLogLevel? = when (level) {
    "debug" -> WTLogLevel.DEBUG
    "info" -> WTLogLevel.INFO
    "warn" -> WTLogLevel.WARNING
    "error" -> WTLogLevel.ERROR
    else -> null
  }

  private fun storeName(name: String?): WTStoreName {
    val value = name?.trim().orEmpty()
    return when {
      value.isEmpty() -> WTStoreName.fromString("other")
      value in KNOWN_STORES -> WTStoreName.fromString(value)
      else -> WTStoreName.Custom(value)
    }
  }

  private fun params(raw: ReadableMap?): Map<String, WTParam>? =
    raw?.toHashMap()
      ?.filterValues { it != null }
      ?.mapValues { (_, value) ->
        when (value) {
          is Number -> WTParam(value.toDouble())
          is Boolean -> WTParam(value)
          else -> WTParam(value.toString())
        }
      }

  private fun ReadableMap.string(key: String): String? =
    if (hasKey(key) && !isNull(key)) getString(key) else null

  private fun ReadableMap.boolean(key: String): Boolean? =
    if (hasKey(key) && !isNull(key)) getBoolean(key) else null

  private fun ReadableMap.double(key: String): Double? =
    if (hasKey(key) && !isNull(key)) getDouble(key) else null

  private fun ReadableMap.map(key: String): ReadableMap? =
    if (hasKey(key) && !isNull(key)) getMap(key) else null

  companion object {
    const val NAME = NativeWiseTrackReactNativeSpec.NAME

    private const val ERROR_CODE = "WISETRACK_ERROR"
    private const val FRAMEWORK = "react_native"
    private val KNOWN_STORES = setOf("playstore", "cafebazaar", "myket", "other")

    // The SDK is a process-wide singleton and outlives a JS reload, which
    // creates a new module instance. This state therefore lives here, not on
    // the instance.

    /** The module of the JS runtime that is alive now; receives SDK callbacks. */
    @Volatile
    private var currentModule: WiseTrackReactNativeModule? = null

    @Volatile
    private var logForwarding = false

    /** Main thread only. */
    private var sdkStarted = false
    // The Android SDK keeps its environment after clearDataAndStop and JS reloads.
    private var selectedEnvironment: WTUserEnvironment? = null

    /** A link that arrived before `initSdk`. Main thread only. */
    private var pendingIntent: Intent? = null

    private var loggerRegistered = false

    /** The SDK cannot remove a logger output, so add exactly one. Main thread only. */
    private fun registerLoggerOnce() {
      if (loggerRegistered) return
      loggerRegistered = true
      WiseTrack.addLoggerOutput(
        object : WTLoggerOutput {
          override fun log(level: WTLogLevel, tag: String, message: String, throwable: Throwable?) {
            if (logForwarding) currentModule?.emitLog(level, message)
          }
        }
      )
    }
  }
}
