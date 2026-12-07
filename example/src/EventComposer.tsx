import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  RevenueCurrency,
  WiseTrack,
  WTEvent,
  type WTParam,
} from 'wisetrack-react-native';
import { Action, Card, Field, Segments, Select } from './PlaygroundUI';
import type { Theme } from './playgroundTheme';

const eventTypes = [
  { value: 'default', label: 'Default' },
  { value: 'revenue', label: 'Revenue' },
] as const;
type EventType = (typeof eventTypes)[number]['value'];
const currencies = Object.values(RevenueCurrency).map((value) => ({
  value,
  label: value,
}));

type Parameter = { id: number; key: string; value: string };

function parseValue(value: string): WTParam {
  if (value === 'true' || value === 'false') return value === 'true';
  if (
    /^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(value) &&
    Number.isFinite(Number(value))
  ) {
    return Number(value);
  }
  return value;
}

export function EventComposer({
  theme,
  ready,
  platform,
  compact,
}: {
  theme: Theme;
  ready: boolean;
  platform: string;
  compact: boolean;
}) {
  const { s } = theme;
  const [type, setType] = useState<EventType>('default');
  const [name, setName] = useState('demo_event');
  const [amount, setAmount] = useState('9.99');
  const [currency, setCurrency] = useState<RevenueCurrency>(
    RevenueCurrency.USD
  );
  const [nextId, setNextId] = useState(1);
  const [rows, setRows] = useState<Parameter[]>([
    { id: 0, key: 'source', value: 'example' },
  ]);
  const [message, setMessage] = useState<{ text: string; error?: boolean }>();
  const [sending, setSending] = useState(false);

  const updateParameter = (
    id: number,
    field: 'key' | 'value',
    value: string
  ) => {
    setRows((current) =>
      current.map((row) => (row.id === id ? { ...row, [field]: value } : row))
    );
  };

  const send = async () => {
    const eventName = name.trim();
    const entries = new Map<string, WTParam>([['platform', platform]]);
    const parameterKeys = new Set<string>();
    const fail = (text: string) => setMessage({ text, error: true });
    if (!eventName) return fail('Enter an event name.');

    for (const row of rows) {
      const key = row.key.trim();
      const value = row.value.trim();
      if (!key && !value) continue;
      if (!key || !value)
        return fail('Enter both a key and a value for each parameter.');
      if (parameterKeys.has(key))
        return fail(`Parameter keys must be unique. Check “${key}”.`);
      parameterKeys.add(key);
      entries.set(key, parseValue(value));
    }

    const price = Number(amount.trim().replace(',', '.'));
    if (type === 'revenue' && (!amount.trim() || !Number.isFinite(price))) {
      return fail('Enter a valid revenue amount.');
    }

    const params = Object.fromEntries(entries);
    const event =
      type === 'revenue'
        ? WTEvent.revenueEvent(eventName, price, currency, params)
        : WTEvent.defaultEvent(eventName, params);
    setSending(true);
    try {
      await WiseTrack.trackEvent(event);
      setMessage({
        text: `“${eventName}” submitted to the SDK. Check the log for delivery details.`,
      });
    } catch (reason) {
      fail(String(reason));
    } finally {
      setSending(false);
    }
  };

  return (
    <Card
      theme={theme}
      icon="↗"
      title="Event builder"
      description="Compose a default or revenue event."
    >
      <Segments
        theme={theme}
        label="Event type"
        options={eventTypes}
        value={type}
        onChange={(value) => {
          setName((current) => {
            if (value === 'revenue' && current === 'demo_event')
              return 'demo_purchase';
            if (value === 'default' && current === 'demo_purchase')
              return 'demo_event';
            return current;
          });
          setType(value);
          setMessage(undefined);
        }}
      />
      <Field
        theme={theme}
        label="Event name"
        placeholder="e.g. signup_complete"
        value={name}
        maxLength={50}
        count={`${name.length}/50`}
        onChangeText={setName}
      />
      {type === 'revenue' ? (
        <View style={compact ? styles.stack : styles.columns}>
          <View style={styles.grow}>
            <Field
              theme={theme}
              label="Amount"
              placeholder="0.00"
              keyboardType="decimal-pad"
              value={amount}
              onChangeText={setAmount}
            />
          </View>
          <View style={styles.grow}>
            <Select
              theme={theme}
              label="Currency"
              options={currencies}
              value={currency}
              onChange={setCurrency}
            />
          </View>
        </View>
      ) : null}
      <View style={styles.parameters}>
        <View style={s.labelRow}>
          <Text style={s.label}>Parameters</Text>
          <Action
            theme={theme}
            label="+ Add parameter"
            variant="quiet"
            onPress={() => {
              setRows((current) => [
                ...current,
                { id: nextId, key: '', value: '' },
              ]);
              setNextId(nextId + 1);
            }}
          />
        </View>
        {rows.map((row, index) => (
          <View key={row.id} style={styles.parameterRow}>
            <View style={styles.grow}>
              <Field
                theme={theme}
                label={`Key ${index + 1}`}
                placeholder="e.g. source"
                value={row.key}
                maxLength={50}
                onChangeText={(text) => updateParameter(row.id, 'key', text)}
              />
            </View>
            <View style={styles.grow}>
              <Field
                theme={theme}
                label={`Value ${index + 1}`}
                placeholder="e.g. example"
                value={row.value}
                maxLength={100}
                onChangeText={(text) => updateParameter(row.id, 'value', text)}
              />
            </View>
            <Action
              theme={theme}
              label="×"
              hint={`Remove parameter ${index + 1}`}
              onPress={() =>
                setRows((current) =>
                  current.filter((entry) => entry.id !== row.id)
                )
              }
            />
          </View>
        ))}
      </View>
      {message ? (
        <Text
          accessibilityLiveRegion="polite"
          style={message.error ? s.problem : s.feedback}
        >
          {message.text}
        </Text>
      ) : null}
      <View style={styles.footer}>
        <Action
          theme={theme}
          label={sending ? 'Submitting…' : 'Send event'}
          variant="primary"
          disabled={!ready || sending}
          onPress={send}
        />
        {!ready ? (
          <Text style={s.caption}>Initialize the SDK to send events.</Text>
        ) : null}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  columns: { flexDirection: 'row', gap: 12 },
  footer: { gap: 8 },
  grow: { flex: 1, minWidth: 0 },
  parameterRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  parameters: { gap: 10 },
  stack: { gap: 12 },
});
