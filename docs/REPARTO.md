# Cómo se reparte

## Coste por kilómetro

| Parte | Cálculo | Se reparte |
| --- | --- | --- |
| Combustible | consumo / 100 × precio del litro del depósito en uso | Siempre |
| Mantenimiento y neumáticos | céntimos por km, estimados por tipo de coche | Sí, se puede apagar |
| Seguro, ITV e impuesto | (seguro + ITV / años entre inspecciones + impuesto) / km al año | Sí, se puede apagar |
| Pérdida de valor | céntimos por km, estimados por tipo de coche | No, se puede encender |

Los costes fijos se dividen entre **todos** los km que hace el coche al año, también los privados. Repartirlos por día cobraría a los pasajeros los días que el coche está aparcado.

Quedan fuera multas, golpes, financiación, lavados y el garaje del conductor.

## Reparto de un viaje

- Cada tramo se divide entre quienes van dentro. **El conductor cuenta como uno más.**
- El desvío por una persona lo paga entero esa persona. Son los km de más respecto al camino normal del conductor.
- El peaje y el parking se dividen entre todos los del viaje.
- La vuelta vacía la paga el conductor.
- Lo que cada uno paga se redondea al céntimo en cada viaje, y así las líneas del resumen suman justo el total. El conductor asume el resto del redondeo.

Con estas reglas los pasajeros nunca pagan en conjunto más de lo que cuesta el viaje.

## Ejemplo

Consumo de 6,5 L/100 km a 1,60 €/L, 4 céntimos/km de desgaste y 645 € anuales de seguro, ITV e impuesto en 15.000 km:

`0,104 + 0,040 + 0,043 = 0,187 €/km`

Viaje de 20 km con Ana y Bruno, 1,50 € de peaje y 4 km de desvío por Bruno:

| | Ana | Bruno | Conductor |
| --- | ---: | ---: | ---: |
| 20 km entre tres | 1,247 | 1,247 | 1,247 |
| Peaje entre tres | 0,500 | 0,500 | 0,500 |
| Desvío de 4 km | | 0,748 | |
| **Total** | **1,75 €** | **2,49 €** | **1,75 €** |

Es uno de los tests de `tests/costs.test.js`.

## Cambios y cierres

- Un depósito nuevo cuenta desde su día. Si anotas cuánto quedaba, el precio se mezcla con el anterior.
- Al cambiar un coste eliges desde qué día se aplica.
- Un mes abierto se recalcula al corregir datos. Uno cerrado queda congelado.
- Un viaje olvidado de un mes cerrado se suma al siguiente mes abierto y aparece como «olvidado».
- Solo se puede reabrir el último mes cerrado.
- Si un pasajero paga un depósito o un peaje, se apunta como pago suyo y se descuenta de su deuda.

## De dónde salen las estimaciones

El modelo solo sirve para elegir el tipo de coche (utilitario, compacto, berlina, SUV o furgoneta). Los valores de cada tipo en `src/estimates.js` son **orientativos y no proceden de una fuente oficial**. Conviene corregir el consumo con el ordenador de a bordo o apuntando el cuentakilómetros en dos depósitos llenos: la app mide el consumo real y propone usarlo.
