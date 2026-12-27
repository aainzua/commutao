import React, { useState } from 'react';
import { Alert, Share, View } from 'react-native';
import { Button, IconButton, Text, useTheme } from 'react-native-paper';
import {
  balance,
  canReopen,
  closeMonth,
  newId,
  removeTrip,
  reopenMonth,
  statement,
  summaryText,
  tripDescription,
} from './ledger.js';
import { splitTrip } from './costs.js';
import {
  formatKm,
  formatMoney,
  formatRate,
  longDate,
  monthLabel,
  parseCents,
  shiftMonth,
  shortDate,
  today,
} from './format.js';
import { Card, DateField, Field, Hint, Row, Sheet, styles } from './ui';
import TripForm from './TripForm';

const debt = (cents) =>
  cents < 0 ? `${formatMoney(-cents)} a su favor` : cents === 0 ? 'Al día' : formatMoney(cents);

function PaymentForm({ person, due, onClose, update }) {
  const [amount, setAmount] = useState(due > 0 ? (due / 100).toFixed(2).replace('.', ',') : '');
  const [note, setNote] = useState('');
  const [date, setDate] = useState(today());
  return (
    <Sheet
      title={`Pago de ${person.name}`}
      onClose={onClose}
      onSave={() => {
        const cents = parseCents(amount);
        if (!cents) return 'Indica un importe mayor que cero.';
        update((s) => ({
          ...s,
          payments: [...s.payments, { id: newId(), personId: person.id, date, cents, note }],
        }));
        onClose();
      }}
    >
      <DateField value={date} onChange={setDate} />
      <Field label="Importe" unit="€" value={amount} onChange={setAmount} />
      <Field label="Concepto (opcional)" text value={note} onChange={setNote} />
      <Hint>
        Si {person.name} ha pagado un depósito, un peaje o un parking, apúntalo aquí también: se
        descuenta de lo que debe.
      </Hint>
    </Sheet>
  );
}

function PersonSheet({ state, update, month, personId, onClose }) {
  const [paying, setPaying] = useState(false);
  const person = state.people.find((p) => p.id === personId);
  const mine = statement(state, month).people[personId] || { total: 0, lines: [] };
  const due = balance(state, personId);
  const payments = state.payments
    .filter((p) => p.personId === personId)
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  return (
    <Sheet title={person.name} onClose={onClose}>
      <Card title="Pendiente en total">
        <Text variant="displaySmall" style={styles.number}>
          {debt(due)}
        </Text>
        <View style={styles.wrap}>
          <Button mode="contained" icon="cash-check" onPress={() => setPaying(true)}>
            Apuntar pago
          </Button>
          <Button
            mode="outlined"
            icon="share-variant"
            onPress={() => Share.share({ message: summaryText(state, month, personId) })}
          >
            Enviar cuentas
          </Button>
        </View>
      </Card>
      <Card title={`Viajes de ${monthLabel(month)}`}>
        {mine.lines.map((l) => (
          <Row
            key={l.tripId}
            title={`${shortDate(l.date)} · ${l.direction}${l.late ? ' · olvidado' : ''}`}
            detail={`${l.routeName} · ${l.aboard} en el coche · ${formatRate(l.rate)}`}
            value={formatMoney(l.cents)}
          />
        ))}
        {!mine.lines.length && <Hint>No ha venido ningún día este mes.</Hint>}
        {!!mine.lines.length && <Row title="Total" value={formatMoney(mine.total)} />}
      </Card>
      {!!payments.length && (
        <Card title="Pagos">
          {payments.map((p) => (
            <Row
              key={p.id}
              title={longDate(p.date)}
              detail={p.note}
              value={formatMoney(p.cents)}
              right={
                <IconButton
                  icon="delete-outline"
                  accessibilityLabel="Borrar pago"
                  onPress={() =>
                    Alert.alert('¿Borrar este pago?', formatMoney(p.cents), [
                      { text: 'Cancelar' },
                      {
                        text: 'Borrar',
                        onPress: () =>
                          update((s) => ({
                            ...s,
                            payments: s.payments.filter((x) => x.id !== p.id),
                          })),
                      },
                    ])
                  }
                />
              }
            />
          ))}
        </Card>
      )}
      {paying && (
        <PaymentForm person={person} due={due} update={update} onClose={() => setPaying(false)} />
      )}
    </Sheet>
  );
}

export default function MonthScreen({ state, update, month, setMonth, goTo }) {
  const { colors } = useTheme();
  const [person, setPerson] = useState(null);
  const [trip, setTrip] = useState(null);
  const result = statement(state, month);
  const car = state.cars[0];
  const current = today().slice(0, 7);
  const trips = state.trips
    .filter((t) => t.month === month)
    .sort((a, b) => (a.date + a.direction < b.date + b.direction ? 1 : -1));
  const people = state.people.filter(
    (p) => p.active || result.people[p.id] || balance(state, p.id) !== 0,
  );
  const owed = result.total - result.driver;

  const steps = [
    [!!car, 'Tu coche y lo que cuesta', 'car', 'car'],
    [!!car?.fills.length, 'El depósito que estás usando', 'gas-station', 'car'],
    [!!state.people.length, 'Quién viaja contigo', 'account-group', 'settings'],
    [!!state.routes.length, 'La ruta al trabajo', 'map-marker-path', 'settings'],
  ];
  const pending = steps.filter(([done]) => !done);

  const confirmClose = () =>
    Alert.alert(
      `¿Cerrar ${monthLabel(month)}?`,
      (month === current ? 'El mes aún no ha terminado. ' : '') +
        'Los importes quedan fijos. Lo que apuntes después con fecha de este mes se sumará al siguiente.',
      [
        { text: 'Cancelar' },
        { text: 'Cerrar mes', onPress: () => update((s) => closeMonth(s, month, today())) },
      ],
    );

  return (
    <>
      {!!pending.length && (
        <Card title="Para empezar">
          {steps.map(([done, label, icon, tab]) => (
            <Row
              key={label}
              icon={done ? 'check' : icon}
              title={label}
              detail={done ? 'Listo' : 'Falta'}
              onPress={() => goTo(tab)}
            />
          ))}
        </Card>
      )}

      <View style={styles.between}>
        <IconButton
          icon="chevron-left"
          accessibilityLabel="Mes anterior"
          onPress={() => setMonth(shiftMonth(month, -1))}
        />
        <Text variant="titleMedium" style={styles.bold}>
          {monthLabel(month)}
        </Text>
        <IconButton
          icon="chevron-right"
          accessibilityLabel="Mes siguiente"
          disabled={month >= shiftMonth(current, 1)}
          onPress={() => setMonth(shiftMonth(month, 1))}
        />
      </View>

      <Card tone={colors.primaryContainer}>
        <Text variant="labelLarge" style={{ color: colors.onPrimaryContainer }}>
          {result.closed ? 'Mes cerrado · les tocaba' : 'Les toca este mes'}
        </Text>
        <Text variant="displayMedium" style={[styles.number, { color: colors.onPrimaryContainer }]}>
          {formatMoney(owed)}
        </Text>
        <Text variant="bodyMedium" style={{ color: colors.onPrimaryContainer }}>
          {`${result.trips} viajes · ${formatKm(result.meters)} · tú pones ${formatMoney(result.driver)}`}
        </Text>
      </Card>

      {!!result.missingFuel.length && (
        <Hint warning>
          Falta el precio del depósito, así que estos importes no incluyen el combustible.
        </Hint>
      )}

      {!!people.length && (
        <Card title="Por persona">
          {people.map((p) => (
            <Row
              key={p.id}
              icon="account"
              title={p.name}
              detail={balance(state, p.id) ? `Pendiente en total: ${debt(balance(state, p.id))}` : 'Al día'}
              value={formatMoney(result.people[p.id]?.total || 0)}
              onPress={() => setPerson(p.id)}
            />
          ))}
        </Card>
      )}

      <Card title="Viajes">
        {trips.map((t) => {
          const split = splitTrip(
            state.cars.find((c) => c.id === t.carId),
            t,
          );
          const names = t.riders
            .map((r) => state.people.find((p) => p.id === r.id)?.name)
            .join(', ');
          return (
            <Row
              key={t.id}
              icon={t.direction === 'ida' ? 'arrow-right' : 'arrow-left'}
              title={`${shortDate(t.date)} · ${names || 'Solo tú'}`}
              detail={`${t.routeName}, ${t.direction} · ${tripDescription(t, split)}`}
              // En un mes cerrado el importe válido es el congelado, que está en cada persona.
              value={result.closed ? '' : formatMoney(split.total)}
              onPress={result.closed ? undefined : () => setTrip(t)}
            />
          );
        })}
        {!trips.length && <Hint>Todavía no hay viajes en este mes.</Hint>}
      </Card>

      {!result.closed && !!trips.length && month <= current && (
        <Button
          mode="outlined"
          icon="lock-check-outline"
          disabled={!!result.missingFuel.length}
          onPress={confirmClose}
        >
          Cerrar mes
        </Button>
      )}
      {canReopen(state, month) && (
        <Button
          icon="lock-open-variant-outline"
          onPress={() =>
            Alert.alert(
              '¿Reabrir el mes?',
              'Los importes se recalcularán con los datos actuales y pueden cambiar.',
              [
                { text: 'Cancelar' },
                { text: 'Reabrir', onPress: () => update((s) => reopenMonth(s, month)) },
              ],
            )
          }
        >
          Reabrir mes
        </Button>
      )}

      {!!person && (
        <PersonSheet
          state={state}
          update={update}
          month={month}
          personId={person}
          onClose={() => setPerson(null)}
        />
      )}
      {!!trip && (
        <TripForm
          state={state}
          update={update}
          trip={trip}
          onClose={() => setTrip(null)}
          onRemove={() => {
            update((s) => removeTrip(s, trip.id));
            setTrip(null);
          }}
        />
      )}
    </>
  );
}
