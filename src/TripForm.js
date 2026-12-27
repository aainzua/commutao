import React, { useState } from 'react';
import { Alert } from 'react-native';
import { Button, Text } from 'react-native-paper';
import { addTrips, settlementMonth, updateTrip, usualRiders } from './ledger.js';
import { monthOf, splitTrip } from './costs.js';
import { editable, formatMoney, formatRate, longDate, monthLabel, parseCents, today } from './format.js';
import { Card, Choices, DateField, Field, Hint, Row, Sheet } from './ui';

const flip = (list, id) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

/** Alta de un día o, con `trip`, corrección de un viaje ya apuntado. */
export default function TripForm({ state, update, trip, onClose, onRemove, onAdded }) {
  const [date, setDate] = useState(trip?.date || today());
  const [routeId, setRouteId] = useState(trip?.routeId || state.routes[0]?.id);
  const route = state.routes.find((r) => r.id === routeId);
  const [directions, setDirections] = useState(['ida', 'vuelta']);
  const [riders, setRiders] = useState(
    trip ? trip.riders.map((r) => r.id) : route ? usualRiders(state, route) : [],
  );
  const [extra, setExtra] = useState(
    editable(trip ? trip.extras.reduce((sum, e) => sum + e.cents, 0) / 100 || '' : ''),
  );

  const cents = extra.trim() ? parseCents(extra) : 0;
  const extras = cents ? [{ label: 'Peaje y parking', cents }] : [];
  const month = settlementMonth(state, date);

  const apply = (s) =>
    trip
      ? { state: updateTrip(s, trip.id, { riders, extras }), added: 1 }
      : addTrips(s, { date, routeId, directions, riders, extras });

  // La vista previa usa el mismo camino que el guardado: lo que se ve es lo que se cobra.
  const preview = cents === null ? { state } : apply(state);
  const before = new Set(trip ? [] : state.trips);
  const shown = preview.state.trips.filter((t) => (trip ? t.id === trip.id : !before.has(t)));
  const splits = shown.map((t) =>
    splitTrip(
      state.cars.find((c) => c.id === t.carId),
      t,
    ),
  );
  const people = state.people.filter((p) => p.active || riders.includes(p.id));

  return (
    <Sheet
      title={trip ? `${longDate(trip.date)}, ${trip.direction}` : 'Apuntar viaje'}
      onClose={onClose}
      onSave={() => {
        if (cents === null) return 'Revisa el importe de peaje y parking.';
        if (!trip && !directions.length) return 'Elige ida, vuelta o las dos.';
        if (!shown.length) return 'Ese día ya está apuntado en esta ruta. Tócalo en la lista para corregirlo.';
        update((s) => apply(s).state);
        onAdded?.(month, shown.length);
        onClose();
      }}
    >
      {!trip && (
        <>
          <DateField value={date} onChange={setDate} />
          {state.routes.length > 1 && (
            <Choices
              options={state.routes.map((r) => [r.id, r.name])}
              selected={[routeId]}
              onToggle={(id) => {
                setRouteId(id);
                setRiders(
                  usualRiders(
                    state,
                    state.routes.find((r) => r.id === id),
                  ),
                );
              }}
            />
          )}
          <Choices
            options={[
              ['ida', 'Ida'],
              ['vuelta', 'Vuelta'],
            ]}
            selected={directions}
            onToggle={(id) => setDirections(flip(directions, id))}
          />
        </>
      )}
      <Text variant="titleMedium">¿Quién ha venido?</Text>
      <Choices
        options={people.map((p) => [p.id, p.name])}
        selected={riders}
        onToggle={(id) => setRiders(flip(riders, id))}
      />
      <Field
        label="Peaje y parking (opcional)"
        unit="€"
        value={extra}
        onChange={setExtra}
        hint="Importe total. Se reparte entre todos, tú incluido."
      />
      {month !== monthOf(date) && (
        <Hint warning>
          {`${monthLabel(monthOf(date))} ya está cerrado: este viaje se sumará a ${monthLabel(month)}.`}
        </Hint>
      )}
      {!!splits.length && (
        <Card title={shown.length > 1 ? 'Reparto de ida y vuelta' : 'Reparto'}>
          {riders.map((id) => (
            <Row
              key={id}
              title={state.people.find((p) => p.id === id)?.name}
              value={formatMoney(splits.reduce((sum, s) => sum + s.shares[id], 0))}
            />
          ))}
          <Row title="Tú" value={formatMoney(splits.reduce((sum, s) => sum + s.driver, 0))} />
          <Hint>{`A ${formatRate(splits[0].rate.total)}`}</Hint>
        </Card>
      )}
      {!!onRemove && (
        <Button
          icon="delete-outline"
          onPress={() =>
            Alert.alert('¿Borrar este viaje?', 'Dejará de contar para todos.', [
              { text: 'Cancelar' },
              { text: 'Borrar', onPress: onRemove },
            ])
          }
        >
          Borrar viaje
        </Button>
      )}
    </Sheet>
  );
}
