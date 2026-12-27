// Estimaciones orientativas de partida, no datos de fabricante. El modelo elige un tipo de
// coche y el tipo da consumo y desgaste. Todo se puede editar y el consumo se corrige solo
// con el dato medido entre depósitos llenos.

export const ENERGIES = {
  gasolina: { label: 'Gasolina', unit: 'L' },
  diesel: { label: 'Diésel', unit: 'L' },
  hibrido: { label: 'Híbrido', unit: 'L' },
  electrico: { label: 'Eléctrico', unit: 'kWh' },
};

// consumption: por 100 km. wear: mantenimiento y neumáticos, céntimos/km.
// depreciation: pérdida de valor, céntimos/km.
export const SEGMENTS = {
  utilitario: {
    label: 'Utilitario',
    consumption: { gasolina: 6, diesel: 4.8, hibrido: 4.5, electrico: 15 },
    wear: 3.5,
    depreciation: 7,
  },
  compacto: {
    label: 'Compacto',
    consumption: { gasolina: 6.6, diesel: 5.2, hibrido: 4.8, electrico: 16 },
    wear: 4,
    depreciation: 9,
  },
  berlina: {
    label: 'Berlina o familiar',
    consumption: { gasolina: 7.2, diesel: 5.6, hibrido: 5.2, electrico: 17 },
    wear: 4.8,
    depreciation: 12,
  },
  suv: {
    label: 'SUV',
    consumption: { gasolina: 7.4, diesel: 6, hibrido: 5.6, electrico: 18.5 },
    wear: 4.8,
    depreciation: 12,
  },
  furgoneta: {
    label: 'Monovolumen o furgoneta',
    consumption: { gasolina: 8, diesel: 6.5, hibrido: 6.2, electrico: 21 },
    wear: 5,
    depreciation: 11,
  },
};

const MODELS = {
  utilitario:
    'ibiza|polo|clio|corsa|208|207|206|fiesta|c3|sandero|fabia|yaris|i20|rio|punto|500|panda|micra|zoe|picanto|i10|aygo|twingo|mazda2|swift',
  compacto:
    'leon|golf|megane|astra|308|307|focus|c4|corolla|auris|i30|ceed|a3|a1|serie 1|clase a|civic|mazda3|tipo|scala|leaf|id.3|prius|born|model 3',
  berlina:
    'passat|octavia|superb|a4|a6|serie 3|serie 5|clase c|clase e|mondeo|insignia|508|407|laguna|talisman|toledo|exeo|avensis|mazda6|model s',
  suv:
    'qashqai|tucson|sportage|tiguan|ateca|arona|t-roc|t-cross|3008|2008|captur|kadjar|austral|duster|juke|kona|niro|stonic|rav4|c-hr|yaris cross|kuga|puma|x1|x3|q3|q5|gla|karoq|kodiaq|formentor|mokka|crossland|grandland|cx-5|cx-30|model y|c5 aircross|tarraco',
  furgoneta:
    'berlingo|partner|rifter|kangoo|caddy|touran|sharan|alhambra|scenic|espace|picasso|spacetourer|zafira|doblo|combo|transit|vito|transporter|dokker|jogger|s-max|galaxy|lodgy',
};

/** Tipo de coche deducido del texto del modelo, o null si no lo conocemos. */
export function segmentFor(model) {
  const text = ` ${model.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')} `;
  let best = null;
  for (const [segment, names] of Object.entries(MODELS))
    for (const name of names.split('|'))
      // La coincidencia más larga manda: «Yaris Cross» es SUV y «Yaris» utilitario.
      if (text.includes(` ${name} `) && name.length > (best?.name.length || 0))
        best = { name, segment };
  return best?.segment || null;
}

export function estimate(segment, energy) {
  const s = SEGMENTS[segment];
  return {
    consumption: s.consumption[energy],
    // Sin aceite, embrague ni correa y con frenada regenerativa.
    wear: energy === 'electrico' ? Math.round(s.wear * 7) / 10 : s.wear,
    depreciation: s.depreciation,
  };
}
