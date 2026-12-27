import React, { useState } from 'react';
import { Alert } from 'react-native';
import { Button, IconButton, Text } from 'react-native-paper';
import { measuredConsumption, paramsAt, rateAt } from './costs.js';
import { ENERGIES, SEGMENTS, estimate, segmentFor } from './estimates.js';
import { newId } from './ledger.js';
import {
  editable,
  formatMoney,
  formatNumber,
  formatRate,
  longDate,
  parseCents,
  parseNumber,
  today,
} from './format.js';
import { Card, Choices, DateField, Field, Hint, Row, Sheet, Toggle, styles } from './ui';

const PARTS = [
  ['fuel', 'Combustible o energía'],
  ['wear', 'Mantenimiento y neumáticos'],
  ['fixed', 'Seguro, ITV e impuesto'],
  ['depreciation', 'Pérdida de valor del coche'],
];

function CarForm({ car, update, onClose }) {
  const old = car && paramsAt(car, today());
  const [name, setName] = useState(car?.name || '');
  const [energy, setEnergy] = useState(car?.energy || 'gasolina');
  const [segment, setSegment] = useState(car?.segment || 'utilitario');
  const start = old || estimate(segment, energy);
  const [f, setF] = useState({
    consumption: editable(start.consumption),
    wear: editable(start.wear),
    depreciation: editable(start.depreciation),
    annualKm: editable(old?.annualKm ?? 15000),
    insurance: editable(old ? old.insurance / 100 : ''),
    itv: editable(old ? old.itv / 100 : ''),
    itvEvery: old?.itvEvery || 2,
    tax: editable(old ? old.tax / 100 : ''),
  });
  const [include, setInclude] = useState(
    old?.include || { wear: true, fixed: true, depreciation: false },
  );
  const [from, setFrom] = useState(today());
  const set = (key) => (value) => setF((x) => ({ ...x, [key]: value }));
  const { unit } = ENERGIES[energy];

  const reestimate = (nextSegment, nextEnergy) => {
    setSegment(nextSegment);
    setEnergy(nextEnergy);
    const e = estimate(nextSegment, nextEnergy);
    setF((x) => ({
      ...x,
      consumption: editable(e.consumption),
      wear: editable(e.wear),
      depreciation: editable(e.depreciation),
    }));
  };

  const save = () => {
    const money = (text) => (text.trim() ? parseCents(text) : 0);
    const rate = {
      from: car ? from : '2000-01-01',
      consumption: parseNumber(f.consumption),
      wear: parseNumber(f.wear),
      depreciation: parseNumber(f.depreciation),
      annualKm: parseNumber(f.annualKm),
      insurance: money(f.insurance),
      itv: money(f.itv),
      itvEvery: f.itvEvery,
      tax: money(f.tax),
      include,
    };
    if (!name.trim()) return 'Escribe el modelo del coche.';
    if (!rate.consumption) return 'Revisa el consumo.';
    if (!rate.annualKm) return 'Los km al año deben ser mayores que cero.';
    if (Object.values(rate).includes(null)) return 'Hay algún importe que no es un número.';
    update((s) => ({
      ...s,
      cars: car
        ? s.cars.map((c) =>
            c.id === car.id
              ? {
                  ...c,
                  name: name.trim(),
                  energy,
                  segment,
                  rates: [...c.rates.filter((r) => r.from !== from), rate],
                }
              : c,
          )
        : [{ id: newId(), name: name.trim(), energy, segment, rates: [rate], fills: [] }],
    }));
    onClose();
  };

  return (
    <Sheet title={car ? 'Costes del coche' : 'Tu coche'} onClose={onClose} onSave={save}>
      <Field
        label="Modelo"
        text
        value={name}
        onChange={(value) => {
          setName(value);
          const found = segmentFor(value);
          if (!car && found && found !== segment) reestimate(found, energy);
        }}
        hint="Con el modelo se rellena una estimación que puedes corregir."
      />
      <Choices
        options={Object.entries(SEGMENTS).map(([id, s]) => [id, s.label])}
        selected={[segment]}
        onToggle={(id) => reestimate(id, energy)}
      />
      <Choices
        options={Object.entries(ENERGIES).map(([id, e]) => [id, e.label])}
        selected={[energy]}
        onToggle={(id) => reestimate(segment, id)}
      />
      <Field
        label="Consumo"
        unit={`${unit}/100 km`}
        value={f.consumption}
        onChange={set('consumption')}
        hint="Mejor el del ordenador de a bordo que el del catálogo."
      />
      <Field
        label="Km al año"
        unit="km"
        value={f.annualKm}
        onChange={set('annualKm')}
        hint="Todos los que hace el coche, también los tuyos."
      />
      <Field label="Seguro" unit="€/año" value={f.insurance} onChange={set('insurance')} />
      <Field label="ITV" unit="€" value={f.itv} onChange={set('itv')} />
      <Choices
        options={[
          [1, 'ITV cada año'],
          [2, 'ITV cada 2 años'],
        ]}
        selected={[f.itvEvery]}
        onToggle={set('itvEvery')}
      />
      <Field label="Impuesto de circulación" unit="€/año" value={f.tax} onChange={set('tax')} />
      <Field
        label="Mantenimiento y neumáticos"
        unit="cént./km"
        value={f.wear}
        onChange={set('wear')}
      />
      <Field
        label="Pérdida de valor"
        unit="cént./km"
        value={f.depreciation}
        onChange={set('depreciation')}
      />
      <Card title="Qué se reparte">
        <Hint>El combustible se reparte siempre. Lo que apagues lo asumes tú.</Hint>
        {PARTS.slice(1).map(([key, label]) => (
          <Toggle
            key={key}
            label={label}
            value={include[key]}
            onChange={(value) => setInclude({ ...include, [key]: value })}
          />
        ))}
      </Card>
      {!!car && (
        <>
          <Text variant="titleMedium">Aplicar desde</Text>
          <DateField value={from} onChange={setFrom} allowFuture />
          <Hint>Los viajes anteriores a ese día conservan los costes que tenían.</Hint>
        </>
      )}
    </Sheet>
  );
}

function FillForm({ car, update, onClose }) {
  const { unit } = ENERGIES[car.energy];
  const electric = unit === 'kWh';
  const [date, setDate] = useState(today());
  const [f, setF] = useState({ cost: '', quantity: '', remaining: '', odometer: '' });
  const [full, setFull] = useState(true);
  const set = (key) => (value) => setF((x) => ({ ...x, [key]: value }));
  const cents = parseCents(f.cost);
  const quantity = parseNumber(f.quantity);
  return (
    <Sheet
      title={electric ? 'Nueva recarga' : 'Nuevo depósito'}
      onClose={onClose}
      onSave={() => {
        const remaining = f.remaining.trim() ? parseNumber(f.remaining) : 0;
        const odometer = f.odometer.trim() ? parseNumber(f.odometer) : null;
        if (!cents || !quantity) return `Indica el importe y los ${unit}.`;
        if (remaining === null || (f.odometer.trim() && !odometer))
          return 'Revisa los datos opcionales.';
        const fill = { id: newId(), date, cents, quantity, remaining, odometer, full };
        update((s) => ({
          ...s,
          cars: s.cars.map((c) => (c.id === car.id ? { ...c, fills: [...c.fills, fill] } : c)),
        }));
        onClose();
      }}
    >
      <DateField value={date} onChange={setDate} />
      <Field label="Ha costado" unit="€" value={f.cost} onChange={set('cost')} />
      <Field
        label={electric ? 'Energía' : 'Litros'}
        unit={unit}
        value={f.quantity}
        onChange={set('quantity')}
        hint={
          cents && quantity
            ? `Sale a ${formatNumber(cents / quantity / 100, 3)} €/${unit}`
            : 'Viene en el tique.'
        }
      />
      <Toggle
        label={electric ? 'Batería al 100 %' : 'Depósito lleno'}
        value={full}
        onChange={setFull}
      />
      <Field
        label="Cuentakilómetros (opcional)"
        unit="km"
        value={f.odometer}
        onChange={set('odometer')}
        hint="Con dos depósitos llenos se mide el consumo real."
      />
      <Field
        label="Quedaban antes de llenar (opcional)"
        unit={unit}
        value={f.remaining}
        onChange={set('remaining')}
        hint="Sirve para mezclar el precio anterior con el nuevo."
      />
    </Sheet>
  );
}

export default function CarScreen({ state, update }) {
  const [form, setForm] = useState(null);
  const car = state.cars[0];
  if (!car)
    return (
      <Card title="Tu coche">
        <Hint>
          Con el modelo, el seguro, la ITV y el depósito que estás usando se calcula lo que cuesta
          cada kilómetro.
        </Hint>
        <Button mode="contained" onPress={() => setForm('car')}>
          Añadir coche
        </Button>
        {form === 'car' && <CarForm update={update} onClose={() => setForm(null)} />}
      </Card>
    );

  const now = rateAt(car, today());
  const params = paramsAt(car, today());
  const measured = measuredConsumption(car);
  const { unit } = ENERGIES[car.energy];
  const fills = [...car.fills].sort((a, b) => (a.date < b.date ? 1 : -1));
  const useMeasured = () =>
    update((s) => ({
      ...s,
      cars: s.cars.map((c) =>
        c.id === car.id
          ? {
              ...c,
              rates: [
                ...c.rates.filter((r) => r.from !== today()),
                {
                  ...params,
                  from: today(),
                  consumption: Math.round(measured.value * 10) / 10,
                },
              ],
            }
          : c,
      ),
    }));

  return (
    <>
      <Card
        title={car.name}
        action={
          <IconButton
            icon="pencil-outline"
            accessibilityLabel="Editar costes"
            onPress={() => setForm('car')}
          />
        }
      >
        <Text variant="displaySmall" style={styles.number}>
          {formatRate(now.total)}
        </Text>
        <Hint>Lo que se reparte hoy por cada kilómetro.</Hint>
        {PARTS.map(([key, label]) => {
          const shared = key === 'fuel' || now.include[key];
          return (
            <Row
              key={key}
              title={label}
              detail={shared ? '' : 'Lo asumes tú'}
              value={formatRate(now[key])}
            />
          );
        })}
      </Card>

      {now.missingFuel && (
        <Hint warning>Apunta el depósito que estás usando para contar el combustible.</Hint>
      )}
      {!!measured && Math.abs(measured.value - params.consumption) >= 0.1 && (
        <Card title="Consumo medido">
          <Text variant="bodyLarge">
            {`${formatNumber(measured.value, 1)} ${unit}/100 km en ${formatNumber(measured.km, 0)} km. ` +
              `Ahora usas ${formatNumber(params.consumption, 1)}.`}
          </Text>
          <Button mode="contained-tonal" onPress={useMeasured}>
            Usar el medido desde hoy
          </Button>
        </Card>
      )}

      <Card
        title={unit === 'kWh' ? 'Recargas' : 'Depósitos'}
        action={
          <Button icon="plus" onPress={() => setForm('fill')}>
            Añadir
          </Button>
        }
      >
        {fills.map((f, i) => (
          <Row
            key={f.id}
            icon="gas-station"
            title={formatMoney(f.cents)}
            detail={
              `${longDate(f.date)} · ${formatNumber(f.quantity, 1)} ${unit} a ` +
              `${formatNumber(f.cents / f.quantity / 100, 3)} €${i === 0 ? ' · en uso' : ''}`
            }
            right={
              <IconButton
                icon="delete-outline"
                accessibilityLabel="Borrar depósito"
                onPress={() =>
                  Alert.alert(
                    '¿Borrar este depósito?',
                    'Cambiará el coste de los viajes de los meses abiertos.',
                    [
                      { text: 'Cancelar' },
                      {
                        text: 'Borrar',
                        onPress: () =>
                          update((s) => ({
                            ...s,
                            cars: s.cars.map((c) =>
                              c.id === car.id
                                ? { ...c, fills: c.fills.filter((x) => x.id !== f.id) }
                                : c,
                            ),
                          })),
                      },
                    ],
                  )
                }
              />
            }
          />
        ))}
        {!fills.length && <Hint>Cada viaje usa el precio del último depósito hasta ese día.</Hint>}
      </Card>

      {form === 'car' && <CarForm car={car} update={update} onClose={() => setForm(null)} />}
      {form === 'fill' && <FillForm car={car} update={update} onClose={() => setForm(null)} />}
    </>
  );
}
