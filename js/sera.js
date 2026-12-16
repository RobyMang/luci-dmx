// Scaletta della serata: momenti in ordine, si va avanti con un tasto solo.
// Ogni passo: name, scene (nome di una scena) oppure show (id di uno spettacolo); quiz = durante il gioco
// comanda Il Cervellone, se è collegato. Si modifica dall'app (✎ Modifica): questa è solo quella di partenza.
export const DEFAULT_SERA = [
  { name: 'Arrivo ospiti', scene: 'Red carpet' },
  { name: 'Discorso di ringraziamento', scene: 'Discorso' },
  { name: 'Antipasti', scene: 'Cena · antipasti' },
  { name: 'Primo: strascinati', scene: 'Cena · primi' },
  { name: 'Gioco', scene: 'Insegna luminosa', quiz: true },
  { name: 'Secondo primo: riso', scene: 'Cena · primi' },
  { name: 'Caprese al cioccolato', scene: 'Dolce' },
  { name: 'Gran torta di Natale', show: 'torta' },
  { name: 'Brindisi', show: 'brindisi' },
  { name: 'Balli', scene: 'Hollywood Christmas' },
  { name: 'Saluti', scene: 'Fine serata' },
];
