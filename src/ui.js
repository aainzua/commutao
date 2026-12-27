import React, { useState } from 'react';
import { Modal, ScrollView, StyleSheet, View } from 'react-native';
import {
  Button,
  HelperText,
  Icon,
  IconButton,
  Switch,
  Text,
  TextInput,
  TouchableRipple,
  useTheme,
} from 'react-native-paper';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { longDate, shiftDay, today } from './format.js';

export function Card({ title, action, children, onPress, tone }) {
  const { colors } = useTheme();
  const body = (
    <View style={styles.cardBody}>
      {!!title && (
        <View style={styles.between}>
          <Text variant="titleMedium" style={[styles.bold, styles.flex]}>
            {title}
          </Text>
          {action}
        </View>
      )}
      {children}
    </View>
  );
  return (
    <View style={[styles.card, { backgroundColor: tone || colors.card }]}>
      {onPress ? (
        <TouchableRipple onPress={onPress} accessibilityRole="button">
          {body}
        </TouchableRipple>
      ) : (
        body
      )}
    </View>
  );
}

export function Row({ icon, title, detail, value, onPress, right }) {
  const { colors } = useTheme();
  const body = (
    <View style={styles.row}>
      {!!icon && (
        <View style={[styles.badge, { backgroundColor: colors.secondaryContainer }]}>
          <Icon source={icon} size={20} color={colors.onSecondaryContainer} />
        </View>
      )}
      <View style={styles.flex}>
        <Text variant="bodyLarge">{title}</Text>
        {!!detail && (
          <Text variant="bodySmall" style={{ color: colors.onSurfaceVariant }}>
            {detail}
          </Text>
        )}
      </View>
      {!!value && (
        <Text variant="titleMedium" style={styles.number}>
          {value}
        </Text>
      )}
      {right}
    </View>
  );
  return onPress ? (
    <TouchableRipple onPress={onPress} accessibilityRole="button" style={styles.rowTouch}>
      {body}
    </TouchableRipple>
  ) : (
    body
  );
}

export function Hint({ children, warning }) {
  const { colors } = useTheme();
  if (!warning)
    return (
      <Text variant="bodySmall" style={{ color: colors.onSurfaceVariant }}>
        {children}
      </Text>
    );
  return (
    <View style={[styles.warning, { backgroundColor: colors.warningContainer }]}>
      <Icon source="alert-outline" size={20} color={colors.onWarningContainer} />
      <Text variant="bodyMedium" style={[styles.flex, { color: colors.onWarningContainer }]}>
        {children}
      </Text>
    </View>
  );
}

export function Field({ label, value, onChange, unit, hint, text, error }) {
  return (
    <View>
      <TextInput
        mode="outlined"
        dense
        label={label}
        value={value}
        onChangeText={onChange}
        keyboardType={text ? 'default' : 'decimal-pad'}
        right={unit ? <TextInput.Affix text={unit} /> : undefined}
        error={!!error}
      />
      {(!!hint || !!error) && (
        <HelperText type={error ? 'error' : 'info'} padding="none">
          {error || hint}
        </HelperText>
      )}
    </View>
  );
}

export function Choices({ options, selected, onToggle }) {
  const { colors } = useTheme();
  return (
    <View style={styles.wrap}>
      {options.map(([id, label]) => {
        const active = selected.includes(id);
        return (
          <TouchableRipple
            key={String(id)}
            borderless
            onPress={() => onToggle(id)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: active }}
            style={[
              styles.choice,
              {
                backgroundColor: active ? colors.primaryContainer : 'transparent',
                borderColor: active ? colors.primary : colors.outlineVariant,
              },
            ]}
          >
            <Text
              variant="labelLarge"
              style={{ color: active ? colors.onPrimaryContainer : colors.onSurface }}
            >
              {label}
            </Text>
          </TouchableRipple>
        );
      })}
    </View>
  );
}

export function Toggle({ label, detail, value, onChange }) {
  return (
    <Row
      title={label}
      detail={detail}
      right={<Switch value={value} onValueChange={onChange} accessibilityLabel={label} />}
    />
  );
}

/** Los viajes y repostajes son casi siempre de hoy o ayer: basta con mover el día. */
export function DateField({ value, onChange, allowFuture }) {
  const { colors } = useTheme();
  const isToday = value === today();
  return (
    <View style={[styles.date, { borderColor: colors.outlineVariant }]}>
      <IconButton
        icon="chevron-left"
        accessibilityLabel="Día anterior"
        onPress={() => onChange(shiftDay(value, -1))}
      />
      <Text variant="titleMedium">{isToday ? `Hoy, ${longDate(value)}` : longDate(value)}</Text>
      <IconButton
        icon="chevron-right"
        accessibilityLabel="Día siguiente"
        disabled={isToday && !allowFuture}
        onPress={() => onChange(shiftDay(value, 1))}
      />
    </View>
  );
}

/** Formulario a pantalla completa. `onSave` devuelve un texto si hay algo que corregir. */
export function Sheet({ title, onClose, onSave, saveLabel = 'Guardar', children }) {
  const { colors } = useTheme();
  const [error, setError] = useState('');
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaProvider>
        <SafeAreaView style={[styles.flex, { backgroundColor: colors.background }]}>
          <View style={styles.sheetBar}>
            <IconButton icon="close" accessibilityLabel="Cerrar" onPress={onClose} />
            <Text variant="titleLarge" style={[styles.bold, styles.flex]} numberOfLines={1}>
              {title}
            </Text>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheetBody}>
            {children}
          </ScrollView>
          {!!onSave && (
            <View style={styles.sheetFooter}>
              {!!error && <Text style={{ color: colors.error }}>{error}</Text>}
              <Button
                mode="contained"
                contentStyle={styles.cta}
                onPress={() => setError(onSave() || '')}
              >
                {saveLabel}
              </Button>
            </View>
          )}
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

export const styles = StyleSheet.create({
  flex: { flex: 1 },
  bold: { fontWeight: '700' },
  number: { fontVariant: ['tabular-nums'], fontWeight: '700' },
  between: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  card: { borderRadius: 20, overflow: 'hidden' },
  cardBody: { padding: 16, gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  rowTouch: { marginHorizontal: -16, paddingHorizontal: 16 },
  badge: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  warning: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 14,
  },
  choice: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    minHeight: 44,
    justifyContent: 'center',
  },
  date: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: 14,
  },
  sheetBar: { flexDirection: 'row', alignItems: 'center', paddingRight: 16 },
  sheetBody: { padding: 16, gap: 16 },
  sheetFooter: { padding: 16, gap: 8 },
  cta: { height: 50 },
});
