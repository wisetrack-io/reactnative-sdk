import { useEffect, useMemo, useState } from 'react';
import {
  Platform,
  SafeAreaView,
  ScrollView,
  Share,
  StatusBar,
  StyleSheet,
  Switch,
  Text,
  useColorScheme,
  useWindowDimensions,
  View,
} from 'react-native';
import {
  SDK_VERSION,
  WiseTrack,
  WTAndroidStore,
  WTIOSStore,
  WTLogLevel,
  WTUserEnvironment,
} from 'wisetrack-react-native';
import { credentials } from './credentials';
import { EventComposer } from './EventComposer';
import { createTheme, type Theme } from './playgroundTheme';
import { Action, Card, Field, Segments, Select } from './PlaygroundUI';

const environments = [
  { value: WTUserEnvironment.SANDBOX, label: 'Sandbox' },
  { value: WTUserEnvironment.PRODUCTION, label: 'Production' },
];
const levels = Object.values(WTLogLevel).map((value) => ({
  value,
  label: value.toUpperCase(),
}));
const androidStores = [
  { value: WTAndroidStore.PLAYSTORE, label: 'Google Play' },
  { value: WTAndroidStore.CAFEBAZAAR, label: 'Cafe Bazaar' },
  { value: WTAndroidStore.MYKET, label: 'Myket' },
  { value: WTAndroidStore.OTHER, label: 'Other' },
];
const iosStores = [
  { value: WTIOSStore.OTHER, label: 'Other' },
  { value: WTIOSStore.APPSTORE, label: 'App Store' },
  { value: WTIOSStore.SIBCHE, label: 'Sibche' },
  { value: WTIOSStore.SIBAPP, label: 'Sibapp' },
  { value: WTIOSStore.ANARDONI, label: 'Anardoni' },
  { value: WTIOSStore.SIBIRANI, label: 'Sibirani' },
  { value: WTIOSStore.SIBJO, label: 'Sibjo' },
];
const platformLabel = Platform.select({
  android: 'Android',
  ios: 'iOS',
  default: 'Web',
});
const maxLogLines = 200;
type LogLine = { level: WTLogLevel; message: string };
type Feedback = { text: string; error?: boolean };
type Phase = 'idle' | 'initializing' | 'ready' | 'error';

function fromTemplate(value: string) {
  return value === 'YOUR_APP_TOKEN' || value === 'YOUR_CLIENT_SECRET'
    ? ''
    : value;
}

async function copyLogs(text: string) {
  if (Platform.OS === 'web') {
    const { navigator } = globalThis as {
      navigator?: { clipboard?: { writeText(text: string): Promise<void> } };
    };
    if (!navigator?.clipboard)
      throw new Error('Clipboard access is unavailable on this page.');
    await navigator.clipboard.writeText(text);
    return;
  }
  await Share.share({ message: text });
}

export default function App({
  androidStore: defaultAndroidStore = WTAndroidStore.OTHER,
}: {
  androidStore?: WTAndroidStore;
}) {
  const { width, fontScale } = useWindowDimensions();
  const systemTheme = useColorScheme();
  const [isDark, setIsDark] = useState(systemTheme === 'dark');
  const theme = useMemo(() => createTheme(isDark), [isDark]);
  const { c, s } = theme;
  const wide = width >= 980 && fontScale <= 1.25;
  const compact = width < 430 || fontScale > 1.25;

  const [environment, setEnvironment] = useState<WTUserEnvironment>(
    WTUserEnvironment.PRODUCTION
  );
  const [level, setLevel] = useState<WTLogLevel>(WTLogLevel.DEBUG);
  const [appToken, setAppToken] = useState(() =>
    fromTemplate(credentials.appToken)
  );
  const [clientSecret, setClientSecret] = useState(() =>
    fromTemplate(credentials.clientSecret)
  );
  const [secretVisible, setSecretVisible] = useState(false);
  const [androidStore, setAndroidStore] = useState(defaultAndroidStore);
  const [iosStore, setIosStore] = useState<WTIOSStore>(WTIOSStore.OTHER);
  const [version, setVersion] = useState('1.0');
  const [autoStart, setAutoStart] = useState(true);
  const [phase, setPhase] = useState<Phase>('idle');
  const [setupError, setSetupError] = useState('');
  const [lines, setLines] = useState<LogLine[]>([]);
  const [lastLink, setLastLink] = useState('');
  const ready = phase === 'ready';
  const locked = ready || phase === 'initializing';

  useEffect(() => {
    try {
      return WiseTrack.addLogListener((lineLevel, message) => {
        setLines((current) =>
          [...current, { level: lineLevel, message }].slice(-maxLogLines)
        );
      });
    } catch (reason) {
      setLines([{ level: WTLogLevel.ERROR, message: String(reason) }]);
      return undefined;
    }
  }, []);

  useEffect(
    () =>
      WiseTrack.addDeeplinkListener((url, deferred) => {
        setLastLink(deferred ? `${url} (deferred)` : url);
      }),
    []
  );

  const initialize = async () => {
    if (locked) return;
    if (!fromTemplate(appToken.trim()) || !fromTemplate(clientSecret.trim())) {
      setSetupError(
        'Enter your app token and client secret from the WiseTrack panel.'
      );
      return;
    }
    if (Platform.OS === 'web' && !version.trim()) {
      setSetupError('Enter the app version registered for this site.');
      return;
    }
    setSetupError('');
    setPhase('initializing');
    try {
      await WiseTrack.init({
        appToken: appToken.trim(),
        clientSecret: clientSecret.trim(),
        userEnvironment: environment,
        logLevel: level,
        startTrackerAutomatically: autoStart,
        android: { store: androidStore },
        ios: { store: iosStore, requestATTAutomatically: false },
        web: { appVersion: version.trim() },
      });
      setPhase('ready');
      await WiseTrack.trackScreen({
        name: 'demo',
        type: 'page',
        params: { platform: Platform.OS },
      });
    } catch (reason) {
      setSetupError(String(reason));
      setPhase('error');
    }
  };

  const phaseLabel = {
    idle: 'Not initialized',
    initializing: 'Initializing',
    ready: 'SDK initialized',
    error: 'Initialization failed',
  }[phase];

  return (
    <SafeAreaView style={[layout.safe, { backgroundColor: c.canvas }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <View
        style={[
          layout.nav,
          { backgroundColor: c.surface, borderColor: c.line },
        ]}
      >
        <View style={layout.navContent}>
          <View style={s.row}>
            <View accessible={false} style={layout.brandMark}>
              <View style={[layout.brandBar, layout.lowBar]} />
              <View style={[layout.brandBar, layout.middleBar]} />
              <View style={[layout.brandBar, layout.highBar]} />
            </View>
            <Text style={s.title}>WiseTrack</Text>
          </View>
          <View style={s.row}>
            {!compact ? (
              <Text style={[s.caption, s.mono]}>v{SDK_VERSION}</Text>
            ) : null}
            <Action
              theme={theme}
              label={isDark ? 'Light mode' : 'Dark mode'}
              onPress={() => setIsDark(!isDark)}
            />
          </View>
        </View>
      </View>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={layout.scroll}
      >
        <View style={layout.page}>
          <View style={[layout.hero, compact && layout.compactHero]}>
            <View pointerEvents="none" accessible={false} style={layout.orbit}>
              <View style={layout.innerOrbit} />
            </View>
            <View style={layout.heroCopy}>
              <Text style={layout.heroLabel}>
                REACT NATIVE · {platformLabel.toUpperCase()}
              </Text>
              <Text
                accessibilityRole="header"
                style={[layout.heroTitle, compact && layout.smallTitle]}
              >
                SDK Playground
              </Text>
              <Text style={layout.heroBody}>
                Configure WiseTrack and test tracking on this device.
              </Text>
            </View>
            <View style={layout.heroStatus}>
              <View
                style={[
                  layout.dot,
                  phase === 'error' && layout.errorDot,
                  ready && layout.readyDot,
                ]}
              />
              <Text style={layout.statusText} accessibilityLiveRegion="polite">
                {phaseLabel}
              </Text>
            </View>
          </View>

          <View style={[layout.columns, wide && layout.wideColumns]}>
            <View style={wide ? layout.leftColumn : undefined}>
              <Card
                theme={theme}
                icon="↹"
                title="SDK configuration"
                description="Set up the connection before tracking."
              >
                <Segments
                  theme={theme}
                  label="Environment"
                  options={environments}
                  value={environment}
                  onChange={setEnvironment}
                  disabled={locked}
                />
                <Select
                  theme={theme}
                  label="Log level"
                  options={levels}
                  value={level}
                  onChange={setLevel}
                  disabled={locked}
                />
                <Field
                  theme={theme}
                  label="App token"
                  value={appToken}
                  onChangeText={setAppToken}
                  placeholder="Enter app token"
                  editable={!locked}
                  autoComplete="off"
                />
                <Field
                  theme={theme}
                  label="Client secret"
                  value={clientSecret}
                  onChangeText={setClientSecret}
                  placeholder="Enter client secret"
                  editable={!locked}
                  autoComplete="off"
                  secureTextEntry={!secretVisible}
                  accessory={
                    <Action
                      theme={theme}
                      label={secretVisible ? 'Hide' : 'Show'}
                      hint={
                        secretVisible
                          ? 'Hide client secret'
                          : 'Show client secret'
                      }
                      variant="quiet"
                      onPress={() => setSecretVisible(!secretVisible)}
                    />
                  }
                />
                {Platform.OS === 'android' ? (
                  <Select
                    theme={theme}
                    label="Android store"
                    options={androidStores}
                    value={androidStore}
                    onChange={setAndroidStore}
                    disabled={locked}
                  />
                ) : Platform.OS === 'ios' ? (
                  <Select
                    theme={theme}
                    label="iOS store"
                    options={iosStores}
                    value={iosStore}
                    onChange={setIosStore}
                    disabled={locked}
                  />
                ) : (
                  <Field
                    theme={theme}
                    label="Web app version"
                    value={version}
                    onChangeText={setVersion}
                    placeholder="e.g. 1.0"
                    editable={!locked}
                  />
                )}
                <View style={[layout.switchRow, { borderColor: c.line }]}>
                  <View style={layout.grow}>
                    <Text style={s.label}>Start tracker automatically</Text>
                    <Text style={s.caption}>
                      Start tracking after initialization.
                    </Text>
                  </View>
                  <Switch
                    accessibilityLabel="Start tracker automatically"
                    value={autoStart}
                    onValueChange={setAutoStart}
                    disabled={locked}
                    trackColor={{ false: c.line, true: c.primary }}
                  />
                </View>
                {setupError ? (
                  <Text accessibilityLiveRegion="polite" style={s.problem}>
                    {setupError}
                  </Text>
                ) : null}
                <Action
                  theme={theme}
                  variant="primary"
                  disabled={locked}
                  onPress={initialize}
                  label={
                    ready
                      ? 'SDK initialized'
                      : locked
                        ? 'Initializing…'
                        : 'Initialize SDK'
                  }
                />
              </Card>
            </View>

            <View style={[layout.rightColumn, wide && layout.grow]}>
              <EventComposer
                theme={theme}
                ready={ready}
                platform={Platform.OS}
                compact={compact}
              />
              <Toolkit
                theme={theme}
                ready={ready}
                hasCoreTools={
                  Platform.OS === 'android' &&
                  defaultAndroidStore !== WTAndroidStore.PLAYSTORE
                }
                lastLink={lastLink}
              />
            </View>
          </View>

          <SdkLog theme={theme} lines={lines} onClear={() => setLines([])} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function Toolkit({
  theme,
  ready,
  hasCoreTools,
  lastLink,
}: {
  theme: Theme;
  ready: boolean;
  hasCoreTools: boolean;
  lastLink: string;
}) {
  const { s } = theme;
  const [feedback, setFeedback] = useState<Feedback>();
  const [details, setDetails] = useState<{ label: string; value: string }[]>(
    []
  );
  const [showToken, setShowToken] = useState(false);
  const [token, setToken] = useState('');

  const run = async (action: () => Promise<unknown>, success: string) => {
    try {
      await action();
      setFeedback({ text: success });
    } catch (reason) {
      setFeedback({ text: String(reason), error: true });
    }
  };

  const refresh = async () => {
    try {
      const [authenticated, enabled, adId, idfa, referrer] = await Promise.all([
        WiseTrack.isInitialized(),
        WiseTrack.isEnabled(),
        WiseTrack.getAdId(),
        WiseTrack.getIdfa(),
        WiseTrack.getReferrer(),
      ]);
      setDetails([
        { label: 'Authenticated', value: authenticated ? 'Yes' : 'Pending' },
        { label: 'Tracking enabled', value: enabled ? 'Yes' : 'No' },
        ...(Platform.OS === 'android'
          ? [
              { label: 'Advertising ID', value: adId ?? 'Unavailable' },
              { label: 'Install referrer', value: referrer ?? 'Unavailable' },
            ]
          : []),
        ...(Platform.OS === 'ios'
          ? [{ label: 'IDFA', value: idfa ?? 'Unavailable' }]
          : []),
      ]);
      setFeedback(undefined);
    } catch (reason) {
      setFeedback({ text: String(reason), error: true });
    }
  };

  return (
    <Card
      theme={theme}
      icon="⌘"
      title="SDK tools"
      description="Control tracking and inspect the current session."
    >
      <View style={s.wrap}>
        <Action
          theme={theme}
          label="Track test screen"
          disabled={!ready}
          onPress={() =>
            run(
              () =>
                WiseTrack.trackScreen({
                  name: 'demo_dialog',
                  type: 'dialog',
                  params: { platform: Platform.OS },
                }),
              'Test screen submitted to the SDK.'
            )
          }
        />
        <Action
          theme={theme}
          label="Refresh status"
          disabled={!ready}
          onPress={refresh}
        />
        <Action
          theme={theme}
          label="Start tracking"
          disabled={!ready}
          onPress={() => run(WiseTrack.startTracking, 'Start requested.')}
        />
        <Action
          theme={theme}
          label="Stop tracking"
          disabled={!ready}
          onPress={() => run(WiseTrack.stopTracking, 'Stop requested.')}
        />
        <Action
          theme={theme}
          label={showToken ? 'Hide FCM token field' : 'Set FCM token'}
          onPress={() => setShowToken(!showToken)}
        />
        {hasCoreTools ? (
          <Action
            theme={theme}
            label="Set packages info"
            disabled={!ready}
            onPress={() =>
              run(WiseTrack.setPackagesInfo, 'Package info requested.')
            }
          />
        ) : null}
        {Platform.OS === 'ios' ? (
          <Action
            theme={theme}
            label="Request tracking permission"
            disabled={!ready}
            onPress={async () => {
              try {
                const allowed =
                  await WiseTrack.requestAppTrackingAuthorization();
                setFeedback({
                  text: allowed
                    ? 'Tracking permission granted.'
                    : 'Tracking permission is off.',
                });
              } catch (reason) {
                setFeedback({ text: String(reason), error: true });
              }
            }}
          />
        ) : null}
      </View>
      {showToken ? (
        <View style={layout.toolsField}>
          <Field
            theme={theme}
            label="FCM token"
            placeholder="Enter a test device token"
            value={token}
            onChangeText={setToken}
            autoComplete="off"
            secureTextEntry
          />
          <Action
            theme={theme}
            label="Apply token"
            disabled={!ready || !token.trim()}
            onPress={() =>
              run(
                () => WiseTrack.setFCMToken(token.trim()),
                'FCM token submitted to the SDK.'
              )
            }
          />
        </View>
      ) : null}
      {details.length || lastLink ? (
        <View style={layout.details}>
          {details.map(({ label, value }) => (
            <Text key={label} style={s.body}>
              {label} · {value}
            </Text>
          ))}
          {lastLink ? (
            <Text selectable style={s.body}>
              Last deep link · {lastLink}
            </Text>
          ) : null}
        </View>
      ) : null}
      {feedback ? (
        <Text
          accessibilityLiveRegion="polite"
          style={feedback.error ? s.problem : s.feedback}
        >
          {feedback.text}
        </Text>
      ) : null}
    </Card>
  );
}

function SdkLog({
  theme,
  lines,
  onClear,
}: {
  theme: Theme;
  lines: LogLine[];
  onClear: () => void;
}) {
  const [feedback, setFeedback] = useState<Feedback>();
  const { s } = theme;
  return (
    <Card theme={theme} icon="≡" title="SDK log">
      <View style={s.wrap}>
        <Action
          theme={theme}
          label={Platform.OS === 'web' ? 'Copy log' : 'Share log'}
          disabled={!lines.length}
          onPress={async () => {
            try {
              await copyLogs(
                lines
                  .map(
                    ({ level, message }) => `${level.toUpperCase()} ${message}`
                  )
                  .join('\n')
              );
              if (Platform.OS === 'web') setFeedback({ text: 'Log copied.' });
            } catch (reason) {
              setFeedback({ text: String(reason), error: true });
            }
          }}
        />
        <Action
          theme={theme}
          label="Clear log"
          disabled={!lines.length}
          onPress={() => {
            onClear();
            setFeedback(undefined);
          }}
        />
      </View>
      <ScrollView
        nestedScrollEnabled
        style={layout.console}
        contentContainerStyle={layout.consoleContent}
      >
        <Text selectable style={[layout.logText, s.mono]}>
          {lines.length
            ? lines
                .map(
                  ({ level, message }) => `${level.toUpperCase()}  ${message}`
                )
                .join('\n\n')
            : 'SDK messages will appear here after initialization.'}
        </Text>
      </ScrollView>
      {feedback ? (
        <Text
          accessibilityLiveRegion="polite"
          style={feedback.error ? s.problem : s.feedback}
        >
          {feedback.text}
        </Text>
      ) : null}
    </Card>
  );
}

const layout = StyleSheet.create({
  safe: {
    flex: 1,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight ?? 0) : 0,
  },
  nav: { borderBottomWidth: 1, paddingHorizontal: 18 },
  navContent: {
    width: '100%',
    maxWidth: 1120,
    alignSelf: 'center',
    minHeight: 65,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  brandMark: {
    width: 35,
    height: 35,
    borderRadius: 10,
    backgroundColor: '#00675d',
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 2,
    paddingBottom: 9,
  },
  brandBar: { width: 4, borderRadius: 2, backgroundColor: '#dcf8ef' },
  lowBar: { height: 7 },
  middleBar: { height: 12 },
  highBar: { height: 17 },
  scroll: {
    flexGrow: 1,
    paddingHorizontal: 16,
    paddingTop: 24,
    paddingBottom: 48,
  },
  page: { width: '100%', maxWidth: 1120, alignSelf: 'center', gap: 18 },
  hero: {
    position: 'relative',
    overflow: 'hidden',
    backgroundColor: '#102d37',
    borderRadius: 22,
    paddingHorizontal: 28,
    paddingVertical: 26,
    minHeight: 153,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
  },
  compactHero: {
    paddingHorizontal: 20,
    paddingVertical: 21,
    alignItems: 'flex-start',
    flexDirection: 'column',
    gap: 12,
  },
  heroCopy: { gap: 6, flexShrink: 1, minWidth: 0 },
  heroLabel: {
    color: '#98e2ce',
    letterSpacing: 1.35,
    fontSize: 11,
    fontWeight: '700',
  },
  heroTitle: {
    color: '#f5fbfb',
    fontSize: 40,
    fontWeight: '700',
    letterSpacing: -1.6,
  },
  smallTitle: { fontSize: 32, letterSpacing: -0.9 },
  heroBody: { color: '#c4d6db', fontSize: 14, lineHeight: 20 },
  orbit: {
    position: 'absolute',
    right: -40,
    top: -99,
    width: 332,
    height: 332,
    borderRadius: 166,
    borderWidth: 1,
    borderColor: '#315b60',
    alignItems: 'center',
    justifyContent: 'center',
  },
  innerOrbit: {
    width: 248,
    height: 248,
    borderRadius: 124,
    borderWidth: 1,
    borderColor: '#315b60',
  },
  heroStatus: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 20,
    borderColor: '#466c6f',
    borderWidth: 1,
    backgroundColor: '#1e424a',
  },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#e9c579' },
  readyDot: { backgroundColor: '#8ce3cf' },
  errorDot: { backgroundColor: '#ffac9a' },
  statusText: { color: '#f5fbfb', fontSize: 13, fontWeight: '600' },
  columns: { gap: 18 },
  wideColumns: { flexDirection: 'row', alignItems: 'flex-start' },
  leftColumn: { width: '37%' },
  rightColumn: { gap: 18 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  grow: { flex: 1, minWidth: 0 },
  toolsField: { gap: 8 },
  details: { gap: 3 },
  console: {
    backgroundColor: '#102d37',
    borderRadius: 10,
    minHeight: 64,
    maxHeight: 260,
  },
  consoleContent: { padding: 14 },
  logText: { color: '#d3e6e9', fontSize: 12, lineHeight: 19 },
});
