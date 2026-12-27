import React, { useState } from 'react';
import { Alert, View } from 'react-native';
import { Button, IconButton, Text } from 'react-native-paper';
import { newId, readState, usualRiders } from './ledger.js';
import { isNewer } from './version.js';
import {
  appVersion,
  askNotifications,
  exportBackup,
  importBackup,
  installUpdate,
  latestRelease,
} from './native';
import { editable, formatKm, parseNumber, today } from './format.js';
import { Card, Choices, Field, Hint, Row, Sheet, Toggle, styles } from './ui';

const WEEK = [
  [1, 'L'],
  [2, 'M'],
  [3, 'X'],
  [4, 'J'],
  [5, 'V'],
  [6, 'S'],
  [7, 'D'],
];

function PersonForm({ person, update, onClose }) {
  const [name, setName] = useState(person?.name || '');
  const [active, setActive] = useState(person?.active ?? true);
  return (
    <Sheet
      title={person ? person.name : 'Nueva persona'}
      onClose={onClose}
      onSave={() => {
        if (!name.trim()) return 'Escribe un nombre.';
        update((s) => {
          const id = person?.id || newId();
          const next = { id, name: name.trim(), active };
          return {
            ...s,
            people: person
              ? s.people.map((p) => (p.id === id ? next : p))
              : [...s.people, next],
            // Quien se añade después de crear las rutas viaja en ellas de principio a fin.
            routes: person
              ? s.routes
              : s.routes.map((r) => ({
                  ...r,
                  riders: {
                    ...r.riders,
                    [id]: { from: 0, to: r.legs.length, detour: 0, usual: true },
                  },
                })),
          };
        });
        onClose();
      }}
    >
      <Field label="Nombre" text value={name} onChange={setName} />
      {!!person && (
        <Toggle
          label="Sigue viajando contigo"
          detail="Si lo apagas deja de salir al apuntar viajes. Sus cuentas se conservan."
          value={active}
          onChange={setActive}
        />
      )}
    </Sheet>
  );
}

function RouteForm({ state, route, update, onClose }) {
  const [name, setName] = useState(route?.name || 'Trabajo');
  const [stops, setStops] = useState(route?.stops || ['Casa', 'Trabajo']);
  const [legs, setLegs] = useState(route?.legs.map((m) => editable(m / 1000)) || ['']);
  const people = state.people.filter((p) => p.active);
  const [riders, setRiders] = useState(() =>
    Object.fromEntries(
      people.map((p) => {
        const r = route?.riders[p.id];
        return [
          p.id,
          {
            usual: r?.usual ?? !route,
            from: r?.from ?? 0,
            to: r?.to ?? stops.length - 1,
            detour: editable((r?.detour || 0) / 1000 || ''),
          },
        ];
      }),
    ),
  );
  const last = stops.length - 1;

  const addStop = () => {
    // Quien iba hasta el final sigue yendo hasta el final.
    setStops([...stops.slice(0, last), '', stops[last]]);
    setLegs([...legs, '']);
    setRiders(
      Object.fromEntries(
        Object.entries(riders).map(([id, r]) => [id, r.to === last ? { ...r, to: last + 1 } : r]),
      ),
    );
  };
  const removeStop = (i) => {
    setStops(stops.filter((_, k) => k !== i));
    setLegs(legs.filter((_, k) => k !== i));
    setRiders(
      Object.fromEntries(
        Object.entries(riders).map(([id, r]) => {
          const from = r.from >= i && r.from > 0 ? r.from - 1 : r.from;
          const to = r.to >= i ? r.to - 1 : r.to;
          return [id, { ...r, from: from < to ? from : 0, to: Math.max(to, 1) }];
        }),
      ),
    );
  };
  const setRider = (id, change) => setRiders({ ...riders, [id]: { ...riders[id], ...change } });

  const save = () => {
    const km = legs.map(parseNumber);
    if (!name.trim() || stops.some((s) => !s.trim())) return 'Pon nombre a la ruta y a las paradas.';
    if (km.some((v) => !v)) return 'Indica los km de cada tramo.';
    const parsed = {};
    for (const [id, r] of Object.entries(riders)) {
      const detour = r.detour.trim() ? parseNumber(r.detour) : 0;
      if (detour === null) return 'Revisa los km de desvío.';
      parsed[id] = { ...r, detour: Math.round(detour * 1000) };
    }
    const next = {
      id: route?.id || newId(),
      name: name.trim(),
      stops: stops.map((s) => s.trim()),
      legs: km.map((v) => Math.round(v * 1000)),
      riders: { ...route?.riders, ...parsed },
    };
    update((s) => ({
      ...s,
      routes: route ? s.routes.map((r) => (r.id === route.id ? next : r)) : [...s.routes, next],
    }));
    onClose();
  };

  return (
    <Sheet title={route ? 'Editar ruta' : 'Nueva ruta'} onClose={onClose} onSave={save}>
      <Field label="Nombre" text value={name} onChange={setName} />
      <Hint>
        Pon la ida. La vuelta usa los mismos tramos al revés. Añade una parada si alguien sube o
        baja a mitad de camino.
      </Hint>
      <Card title="Recorrido">
        {stops.map((stop, i) => (
          <View key={i} style={{ gap: 12 }}>
            <View style={styles.between}>
              <View style={styles.flex}>
                <Field
                  label={i === 0 ? 'Salida' : i === last ? 'Llegada' : 'Parada'}
                  text
                  value={stop}
                  onChange={(v) => setStops(stops.map((s, k) => (k === i ? v : s)))}
                />
              </View>
              {i > 0 && i < last && (
                <IconButton
                  icon="delete-outline"
                  accessibilityLabel="Quitar parada"
                  onPress={() => removeStop(i)}
                />
              )}
            </View>
            {i < last && (
              <Field
                label={`Hasta ${stops[i + 1] || 'la siguiente'}`}
                unit="km"
                value={legs[i]}
                onChange={(v) => setLegs(legs.map((l, k) => (k === i ? v : l)))}
              />
            )}
          </View>
        ))}
        <Button icon="plus" onPress={addStop}>
          Añadir parada
        </Button>
      </Card>
      {people.map((p) => {
        const r = riders[p.id];
        return (
          <Card key={p.id} title={p.name}>
            <Toggle
              label="Suele venir"
              detail="Sale marcado al apuntar un viaje."
              value={r.usual}
              onChange={(usual) => setRider(p.id, { usual })}
            />
            {last > 1 && (
              <>
                <Text variant="labelLarge">Sube en</Text>
                <Choices
                  options={stops.slice(0, last).map((s, i) => [i, s || `Parada ${i}`])}
                  selected={[r.from]}
                  onToggle={(from) => setRider(p.id, { from, to: Math.max(r.to, from + 1) })}
                />
                <Text variant="labelLarge">Baja en</Text>
                <Choices
                  options={stops
                    .map((s, i) => [i, s || `Parada ${i}`])
                    .filter(([i]) => i > r.from)}
                  selected={[r.to]}
                  onToggle={(to) => setRider(p.id, { to })}
                />
              </>
            )}
            <Field
              label="Desvío solo por esta persona (opcional)"
              unit="km"
              value={r.detour}
              onChange={(detour) => setRider(p.id, { detour })}
              hint="Km de más respecto a tu camino normal. Los paga enteros."
            />
          </Card>
        );
      })}
      {!!route && (
        <Button
          icon="delete-outline"
          onPress={() =>
            Alert.alert('¿Borrar esta ruta?', 'Los viajes ya apuntados se conservan.', [
              { text: 'Cancelar' },
              {
                text: 'Borrar',
                onPress: () => {
                  update((s) => ({
                    ...s,
                    routes: s.routes.filter((r) => r.id !== route.id),
                    reminder:
                      s.reminder.routeId === route.id
                        ? { ...s.reminder, enabled: false, routeId: null }
                        : s.reminder,
                  }));
                  onClose();
                },
              },
            ])
          }
        >
          Borrar ruta
        </Button>
      )}
    </Sheet>
  );
}

function ReminderCard({ state, update, message }) {
  const { reminder } = state;
  const [time, setTime] = useState(
    `${reminder.hour}:${String(reminder.minute).padStart(2, '0')}`,
  );
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(time.trim());
  const route = state.routes.find((r) => r.id === reminder.routeId) || state.routes[0];
  const set = (change) => update((s) => ({ ...s, reminder: { ...s.reminder, ...change } }));
  return (
    <Card title="Recordatorio">
      <Toggle
        label="Preguntar cada día"
        detail="Apunta la ida y la vuelta de los de siempre desde el propio aviso."
        value={reminder.enabled}
        onChange={async (enabled) => {
          if (enabled && !(route && usualRiders(state, route).length)) {
            message('Antes crea una ruta con alguien que suela venir.');
            return;
          }
          if (enabled && !(await askNotifications())) {
            message('Activa las notificaciones de Commutao en los ajustes de Android.');
            return;
          }
          set({ enabled, routeId: route?.id || null });
        }}
      />
      {reminder.enabled && (
        <>
          <Field
            label="Hora"
            text
            value={time}
            onChange={(value) => {
              setTime(value);
              const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(value.trim());
              if (m) set({ hour: Number(m[1]), minute: Number(m[2]) });
            }}
            error={match ? '' : 'Usa el formato 18:30.'}
          />
          <Choices
            options={WEEK}
            selected={reminder.days}
            onToggle={(d) =>
              set({
                days: reminder.days.includes(d)
                  ? reminder.days.filter((x) => x !== d)
                  : [...reminder.days, d],
              })
            }
          />
          {state.routes.length > 1 && (
            <Choices
              options={state.routes.map((r) => [r.id, r.name])}
              selected={[route.id]}
              onToggle={(routeId) => set({ routeId })}
            />
          )}
        </>
      )}
    </Card>
  );
}

const UPDATE_ERRORS = {
  network: 'No hay conexión. Inténtalo de nuevo.',
  service: 'GitHub no ha respondido bien. Inténtalo más tarde.',
  checksum: 'La descarga no coincide con la publicada y se ha descartado.',
};

function UpdateCard({ message }) {
  const [busy, setBusy] = useState('');
  const [release, setRelease] = useState(null);

  const attempt = async (step, action) => {
    setBusy(step);
    try {
      await action();
    } catch (error) {
      message(UPDATE_ERRORS[error.code] || UPDATE_ERRORS.service);
    } finally {
      setBusy('');
    }
  };

  const check = () =>
    attempt('check', async () => {
      const found = await latestRelease();
      // Sin APK y suma de comprobación publicados no hay nada que se pueda instalar.
      const usable = found?.apk && found.sums && isNewer(found.version, appVersion);
      setRelease(usable ? found : null);
      if (!usable) message('Ya tienes la última versión.');
    });

  const install = () =>
    attempt('install', async () => {
      if ((await installUpdate(release)) === 'permission')
        message('Permite instalar apps desde Commutao, vuelve aquí y pulsa otra vez.');
    });

  return (
    <Card title="Actualizaciones">
      <Hint>{`Versión instalada: ${appVersion}`}</Hint>
      {release ? (
        <>
          <Text variant="titleMedium">{`Versión ${release.version} disponible`}</Text>
          {!!release.notes && <Hint>{release.notes}</Hint>}
          <Button
            mode="contained"
            icon="download"
            loading={busy === 'install'}
            disabled={!!busy}
            onPress={install}
          >
            {busy === 'install' ? 'Descargando' : 'Descargar e instalar'}
          </Button>
        </>
      ) : (
        <Button
          mode="contained-tonal"
          icon="update"
          loading={busy === 'check'}
          disabled={!!busy}
          onPress={check}
        >
          Buscar actualizaciones
        </Button>
      )}
    </Card>
  );
}

export default function SettingsScreen({ state, update, message }) {
  const [form, setForm] = useState(null);

  const restore = async () => {
    try {
      const text = await importBackup();
      if (text === null) return;
      const next = readState(JSON.parse(text));
      Alert.alert(
        '¿Sustituir todos los datos?',
        `La copia tiene ${next.trips.length} viajes y ${next.people.length} personas. Lo que hay ahora en la app se pierde.`,
        [{ text: 'Cancelar' }, { text: 'Sustituir', onPress: () => update(() => next) }],
      );
    } catch {
      message('Ese fichero no es una copia de Commutao.');
    }
  };

  return (
    <>
      <Card
        title="Quién viaja contigo"
        action={
          <Button icon="plus" onPress={() => setForm({ type: 'person' })}>
            Añadir
          </Button>
        }
      >
        {state.people.map((p) => (
          <Row
            key={p.id}
            icon="account"
            title={p.name}
            detail={p.active ? '' : 'Ya no viaja'}
            onPress={() => setForm({ type: 'person', person: p })}
          />
        ))}
        {!state.people.length && <Hint>No hace falta que instalen nada.</Hint>}
      </Card>

      <Card
        title="Rutas"
        action={
          <Button icon="plus" onPress={() => setForm({ type: 'route' })}>
            Añadir
          </Button>
        }
      >
        {state.routes.map((r) => (
          <Row
            key={r.id}
            icon="map-marker-path"
            title={r.name}
            detail={`${r.stops.join(' → ')} · ${formatKm(r.legs.reduce((a, b) => a + b, 0))}`}
            onPress={() => setForm({ type: 'route', route: r })}
          />
        ))}
        {!state.routes.length && <Hint>Añade antes a las personas y luego la ruta.</Hint>}
      </Card>

      <ReminderCard state={state} update={update} message={message} />

      <Card title="Aspecto">
        <Choices
          options={[
            ['system', 'Sistema'],
            ['light', 'Claro'],
            ['dark', 'Oscuro'],
            ['oled', 'Negro'],
          ]}
          selected={[state.theme]}
          onToggle={(theme) => update((s) => ({ ...s, theme }))}
        />
      </Card>

      <Card title="Copia de seguridad">
        <Hint>
          Los datos están solo en este móvil y en su copia de Android, si la tienes activada.
        </Hint>
        <View style={styles.wrap}>
          <Button
            mode="contained-tonal"
            icon="download"
            onPress={async () => {
              try {
                if (await exportBackup(state, today())) message('Copia guardada.');
              } catch {
                message('No se ha podido guardar la copia.');
              }
            }}
          >
            Guardar copia
          </Button>
          <Button icon="upload" onPress={restore}>
            Recuperar
          </Button>
        </View>
      </Card>

      <UpdateCard message={message} />

      {form?.type === 'person' && (
        <PersonForm person={form.person} update={update} onClose={() => setForm(null)} />
      )}
      {form?.type === 'route' && (
        <RouteForm
          state={state}
          route={form.route}
          update={update}
          onClose={() => setForm(null)}
        />
      )}
    </>
  );
}
