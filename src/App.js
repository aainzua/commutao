import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  ScrollView,
  StatusBar,
  StyleSheet,
  useColorScheme,
  View,
} from 'react-native';
import {
  Button,
  FAB,
  Icon,
  PaperProvider,
  Snackbar,
  Text,
  TouchableRipple,
  useTheme,
} from 'react-native-paper';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { applyInbox, emptyState, readState, usualRiders } from './ledger.js';
import { monthLabel, today } from './format.js';
import { acknowledge, configureReminder, loadState, onInbox, readInbox, saveState } from './native';
import { darkTheme, lightTheme, oledTheme } from './theme';
import { Hint } from './ui';
import CarScreen from './CarScreen';
import MonthScreen from './MonthScreen';
import SettingsScreen from './SettingsScreen';
import TripForm from './TripForm';

const TABS = [
  ['month', 'Cuentas', 'wallet', 'wallet-outline'],
  ['car', 'Coche', 'car', 'car-outline'],
  ['settings', 'Ajustes', 'tune-variant', 'tune-variant'],
];

/** Lo que el aviso nativo necesita saber para preguntar sin arrancar React Native. */
function reminderConfig(state) {
  const route = state.routes.find((r) => r.id === state.reminder.routeId);
  const riders = route ? usualRiders(state, route) : [];
  return {
    ...state.reminder,
    enabled: state.reminder.enabled && riders.length > 0 && state.cars.length > 0,
    routeId: route?.id || '',
    routeName: route?.name || '',
    riderNames: riders.map((id) => state.people.find((p) => p.id === id).name).join(', '),
  };
}

function Workspace({ state, update, notice, message }) {
  const { colors, dark } = useTheme();
  const [tab, setTab] = useState('month');
  const [month, setMonth] = useState(today().slice(0, 7));
  const [adding, setAdding] = useState(false);
  const ready = state.cars.length > 0 && state.routes.length > 0;
  const screen = { state, update, message };

  return (
    <SafeAreaView
      style={[styles.root, { backgroundColor: colors.background }]}
      edges={['top', 'left', 'right']}
    >
      <StatusBar
        backgroundColor={colors.background}
        barStyle={dark ? 'light-content' : 'dark-content'}
      />
      <Text variant="titleLarge" style={styles.title}>
        Commutao
      </Text>
      <ScrollView key={tab} contentContainerStyle={styles.content}>
        {tab === 'month' && (
          <MonthScreen {...screen} month={month} setMonth={setMonth} goTo={setTab} />
        )}
        {tab === 'car' && <CarScreen {...screen} />}
        {tab === 'settings' && <SettingsScreen {...screen} />}
      </ScrollView>

      {tab === 'month' && ready && (
        <FAB icon="plus" label="Apuntar viaje" style={styles.fab} onPress={() => setAdding(true)} />
      )}

      <SafeAreaView
        edges={['bottom']}
        style={[styles.nav, { backgroundColor: colors.card, borderTopColor: colors.outlineVariant }]}
      >
        {TABS.map(([id, label, activeIcon, icon]) => {
          const active = tab === id;
          return (
            <TouchableRipple
              key={id}
              borderless
              style={styles.navItem}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => setTab(id)}
            >
              <View style={styles.navInner}>
                <View
                  style={[
                    styles.pill,
                    { backgroundColor: active ? colors.secondaryContainer : 'transparent' },
                  ]}
                >
                  <Icon
                    source={active ? activeIcon : icon}
                    size={22}
                    color={active ? colors.onSecondaryContainer : colors.onSurfaceVariant}
                  />
                </View>
                <Text variant="labelMedium">{label}</Text>
              </View>
            </TouchableRipple>
          );
        })}
      </SafeAreaView>

      {adding && (
        <TripForm
          state={state}
          update={update}
          onClose={() => setAdding(false)}
          onAdded={(savedMonth, count) => {
            setMonth(savedMonth);
            message(
              `${count === 1 ? 'Viaje apuntado' : `${count} viajes apuntados`} en ${monthLabel(savedMonth)}.`,
            );
          }}
        />
      )}
      <Snackbar visible={!!notice} onDismiss={() => message('')} duration={4000}>
        {notice}
      </Snackbar>
    </SafeAreaView>
  );
}

export default function App() {
  const systemDark = useColorScheme() === 'dark';
  const [state, setState] = useState(null);
  const [failed, setFailed] = useState(false);
  const [notice, message] = useState('');
  // La referencia es la verdad: encadena cambios seguidos sin esperar a que React pinte.
  const current = useRef(null);

  const commit = useCallback((next) => {
    current.current = next;
    setState(next);
    configureReminder(reminderConfig(next)).catch(() => {});
    return saveState(next).catch((error) => {
      message('No se ha podido guardar. Haz una copia desde Ajustes.');
      throw error;
    });
  }, []);

  const update = useCallback(
    (change) => {
      try {
        commit(change(current.current)).catch(() => {});
      } catch {
        message('No se ha podido hacer el cambio.');
      }
    },
    [commit],
  );

  const collect = useCallback(async () => {
    if (!current.current) return;
    const entries = await readInbox();
    if (!entries.length) return;
    const { state: next, added } = applyInbox(current.current, entries);
    // Se da por recibido solo cuando ya está en disco: si se corta antes, se repite sin duplicar.
    if (added) await commit(next);
    await acknowledge(entries);
    if (added) message(`${added} viajes apuntados desde el aviso.`);
  }, [commit]);

  const start = useCallback(async () => {
    try {
      const saved = await loadState();
      current.current = saved ? readState(saved) : emptyState();
      setFailed(false);
      setState(current.current);
      collect().catch(() => {});
    } catch {
      // No se pisa el fichero: podría recuperarse a mano.
      setFailed(true);
    }
  }, [collect]);

  useEffect(() => {
    start();
    const resume = () => collect().catch(() => {});
    const app = AppState.addEventListener('change', (status) => {
      if (status === 'active') resume();
    });
    const inbox = onInbox(resume);
    return () => {
      app.remove();
      inbox.remove();
    };
  }, [start, collect]);

  const mode = state?.theme || 'system';
  const theme =
    mode === 'oled'
      ? oledTheme
      : mode === 'dark' || (mode === 'system' && systemDark)
        ? darkTheme
        : lightTheme;

  return (
    <SafeAreaProvider>
      <PaperProvider theme={theme}>
        {state ? (
          <Workspace state={state} update={update} notice={notice} message={message} />
        ) : (
          <View style={[styles.loading, { backgroundColor: theme.colors.background }]}>
            {failed ? (
              <>
                <Hint warning>No se han podido leer los datos guardados. No se ha borrado nada.</Hint>
                <Button mode="contained" onPress={start}>
                  Reintentar
                </Button>
              </>
            ) : (
              <ActivityIndicator size="large" color={theme.colors.primary} />
            )}
          </View>
        )}
      </PaperProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  title: { fontWeight: '700', paddingHorizontal: 20, paddingVertical: 10 },
  content: { paddingHorizontal: 16, paddingBottom: 96, gap: 14 },
  fab: { position: 'absolute', right: 16, bottom: 96 },
  nav: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth },
  navItem: { flex: 1, paddingVertical: 8 },
  navInner: { alignItems: 'center', gap: 4 },
  pill: { width: 60, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  loading: { flex: 1, justifyContent: 'center', padding: 24, gap: 16 },
});
