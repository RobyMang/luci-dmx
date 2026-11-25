// Profili dei fari e patch (indirizzi DMX).

export const ROLES = {
  pan: 'Pan (orizzontale)',
  panFine: 'Pan fine',
  tilt: 'Tilt (verticale)',
  tiltFine: 'Tilt fine',
  speed: 'Velocità movimento',
  dimmer: 'Dimmer',
  strobe: 'Strobo',
  red: 'Rosso',
  green: 'Verde',
  blue: 'Blu',
  white: 'Bianco',
  colorMacro: 'Colori predefiniti',
  auto: 'Programmi auto / audio',
  reset: 'Reset',
  none: 'Non usato',
};

// Mini LED Moving Head "Wash" RGBW, modalità 14CH (il faro offre 9CH / 14CH).
// Prova reale: il valore "rosso" mandato sul CH8 accendeva il verde, quindi i colori partono dal CH7
// (schema diffuso: R/G/B/W su 7-10, strobo su 12). Da confermare con la pagina "Test canali".
export const PROFILE_REV = 2;
export const HEAD_14CH = {
  name: 'Mini LED Moving Head Wash RGBW · 14CH',
  rev: PROFILE_REV,
  channels: [
    { role: 'pan', def: 0 },
    { role: 'panFine', def: 0 },
    { role: 'tilt', def: 0 },
    { role: 'tiltFine', def: 0 },
    { role: 'speed', def: 0 }, // 0 = movimento più veloce
    { role: 'dimmer', def: 0 },
    { role: 'red', def: 0 },
    { role: 'green', def: 0 },
    { role: 'blue', def: 0 },
    { role: 'white', def: 0 },
    { role: 'colorMacro', def: 0 }, // 0 = colori da canali R/G/B/W
    { role: 'strobe', def: 0 }, // 0 = luce fissa
    { role: 'auto', def: 0 }, // 0 = nessun programma interno
    { role: 'reset', def: 0 },
  ],
};

// SGM Idea PAR LED, verificato col faro vero (Test canali):
// CH1 R, CH2 G, CH3 B, CH4 giochi automatici, CH5 strobo, CH6 dimmer, CH7 non usato.
export const PAR_REV = 3;
export const PAR_RGB = {
  name: 'SGM Idea PAR LED · 7CH',
  rev: PAR_REV,
  channels: [
    { role: 'red', def: 0 },
    { role: 'green', def: 0 },
    { role: 'blue', def: 0 },
    { role: 'auto', def: 0 }, // 0 = colori dai canali R/G/B
    { role: 'strobe', def: 0 }, // 0 = luce fissa
    { role: 'dimmer', def: 0 },
    { role: 'none', def: 0 },
  ],
};

export const TYPES = {
  head: { label: 'Testa mobile', plural: 'Teste', moves: true },
  par: { label: 'PAR', plural: 'PAR', moves: false },
};

export const DEFAULT_PROFILES = { head: HEAD_14CH, par: PAR_RGB };

export const DEFAULT_PATCH = [
  ...[1, 15, 29, 43].map((address, i) => ({ type: 'head', name: `Testa ${i + 1}`, address, invertPan: false, invertTilt: false })),
  ...[61, 71, 81, 91].map((address, i) => ({ type: 'par', name: `PAR ${i + 1}`, address, invertPan: false, invertTilt: false })),
];
