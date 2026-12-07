import { useState, type ReactNode } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';

import type { Theme } from './playgroundTheme';

type Option<T extends string> = { value: T; label: string };

export function Card({
  theme,
  icon,
  title,
  description,
  children,
}: {
  theme: Theme;
  icon: string;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  const { s } = theme;
  return (
    <View style={s.card}>
      <View style={s.cardHeader}>
        <View accessible={false} style={s.cardMark}>
          <Text style={s.glyph}>{icon}</Text>
        </View>
        <View style={styles.grow}>
          <Text accessibilityRole="header" style={s.title}>
            {title}
          </Text>
          {description ? <Text style={s.body}>{description}</Text> : null}
        </View>
      </View>
      {children}
    </View>
  );
}

export function Action({
  theme,
  label,
  onPress,
  disabled,
  variant = 'outline',
  hint,
}: {
  theme: Theme;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  variant?: 'outline' | 'primary' | 'quiet';
  hint?: string;
}) {
  const { s } = theme;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={hint ?? label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        s.button,
        variant === 'primary' && s.primary,
        variant === 'quiet' && s.quiet,
        disabled && s.dim,
        pressed && s.pressed,
      ]}
    >
      <Text
        style={[
          s.buttonText,
          variant === 'primary' && s.primaryText,
          variant === 'quiet' && s.quietText,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function Field({
  theme,
  label,
  count,
  accessory,
  ...props
}: TextInputProps & {
  theme: Theme;
  label: string;
  count?: string;
  accessory?: ReactNode;
}) {
  const [focused, setFocused] = useState(false);
  const { c, s } = theme;
  return (
    <View style={s.field}>
      <View style={s.labelRow}>
        <Text style={s.label}>{label}</Text>
        {count ? <Text style={s.caption}>{count}</Text> : null}
      </View>
      <View style={[s.box, focused && s.focus]}>
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={c.muted}
          selectionColor={c.accent}
          autoCapitalize="none"
          autoCorrect={false}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={s.input}
          {...props}
        />
        {accessory}
      </View>
    </View>
  );
}

export function Segments<T extends string>({
  theme,
  label,
  options,
  value,
  onChange,
  disabled,
}: {
  theme: Theme;
  label: string;
  options: readonly Option<T>[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  const { s } = theme;
  return (
    <View style={s.field}>
      <Text style={s.label}>{label}</Text>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={label}
        style={s.segments}
      >
        {options.map((option) => {
          const checked = option.value === value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityState={{ checked, disabled }}
              disabled={disabled}
              onPress={() => onChange(option.value)}
              style={[s.segment, checked && s.activeSegment]}
            >
              <Text style={[s.segmentText, checked && s.selectedText]}>
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function Select<T extends string>({
  theme,
  label,
  options,
  value,
  onChange,
  disabled,
}: {
  theme: Theme;
  label: string;
  options: readonly Option<T>[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const { s } = theme;
  const selected =
    options.find((option) => option.value === value)?.label ?? value;
  const close = () => setOpen(false);

  return (
    <View style={s.field}>
      <Text style={s.label}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${selected}`}
        accessibilityState={{ expanded: open, disabled }}
        disabled={disabled}
        onPress={() => setOpen(true)}
        style={[s.box, s.select]}
      >
        <Text style={s.value}>{selected}</Text>
        {!disabled ? <Text style={s.chevron}>⌄</Text> : null}
      </Pressable>
      <Modal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={close}
      >
        <View style={s.modalLayer}>
          <Pressable
            accessible={false}
            style={StyleSheet.absoluteFill}
            onPress={close}
          />
          <View accessibilityViewIsModal style={s.modalCard}>
            <View style={s.labelRow}>
              <Text accessibilityRole="header" style={s.title}>
                {label}
              </Text>
              <Action
                theme={theme}
                label="Close"
                variant="quiet"
                onPress={close}
              />
            </View>
            <ScrollView keyboardShouldPersistTaps="handled">
              {options.map((option) => {
                const checked = option.value === value;
                return (
                  <Pressable
                    key={option.value}
                    accessibilityRole="radio"
                    accessibilityState={{ checked }}
                    onPress={() => {
                      onChange(option.value);
                      close();
                    }}
                    style={[s.option, checked && s.activeSegment]}
                  >
                    <Text style={s.value}>{option.label}</Text>
                    {checked ? <Text style={s.glyph}>✓</Text> : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({ grow: { flex: 1 } });
