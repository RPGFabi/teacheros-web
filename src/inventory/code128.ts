/**
 * Code 128 als eigener Renderer (Ticket #88, Feinschnitt zu #85: kein Paket für den Strichcode). Die Etiketten der Exemplare
 * tragen die Nummer als Code 128; fremde Strichcodes (vorhandene Bücher) müssen ebenfalls richtig kodiert werden.
 *
 * Kodierung: Zeichensatz B (ASCII 32 bis 126, Wert = Code - 32) und C (zwei Ziffern je Symbol). Die Folge der Symbole mit den
 * wenigsten Symbolen wird per dynamischer Programmierung gewählt (Start B oder C, Wechsel 99 und 100); eine Nummer aus 8 Ziffern
 * ist so vier Paare mit Start C. Prüfsumme: (Startwert + Summe aus Stelle × Wert) mod 103, dann Stopp (106) mit dem Abschlussbalken.
 * Zeichensatz A und Funktionszeichen braucht ein Inventar nicht.
 */

/** Balken- und Lückenbreiten (abwechselnd, beginnend mit einem Balken) der Symbole 0 bis 106 nach ISO/IEC 15417; das Stopp-Symbol hat 7 Elemente. */
const WIDTHS: readonly string[] = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112'
];

const START_B = 104;
const START_C = 105;
const SWITCH_TO_C = 99;
const SWITCH_TO_B = 100;
const STOP = 106;

/** Die Breiten eines Symbols als Ziffernfolge, z. B. „212222“ für Symbol 0. */
export function code128Widths(symbol: number): string {
  const widths = WIDTHS[symbol];
  if (widths === undefined) throw new RangeError(`Kein Code-128-Symbol ${symbol}`);
  return widths;
}

/** Lässt sich der Text als Code 128 darstellen (nicht leer, nur ASCII 32 bis 126)? */
export function canEncodeCode128(text: string): boolean {
  return text.length > 0 && /^[\x20-\x7e]+$/.test(text);
}

const isDigit = (c: string | undefined): boolean => c !== undefined && c >= '0' && c <= '9';

/**
 * Die Symbole des Texts samt Start, Prüfsumme und Stopp, mit der kürzesten Folge aus den Zeichensätzen B und C.
 *
 * @throws RangeError wenn der Text leer ist oder Zeichen außerhalb von ASCII 32 bis 126 enthält
 */
export function code128Symbols(text: string): number[] {
  if (!canEncodeCode128(text)) throw new RangeError('Dieser Text lässt sich nicht als Code 128 darstellen.');
  const n = text.length;
  const INF = Number.POSITIVE_INFINITY;
  // cost[i][s]: wenigste Symbole (mit Start), wenn i Zeichen verbraucht sind und Zeichensatz s (0 = B, 1 = C) gilt
  const cost = Array.from({ length: n + 1 }, () => [INF, INF]);
  const from: Array<Array<{ i: number; s: number; symbols: number[] } | null>> = Array.from({ length: n + 1 }, () => [null, null]);
  cost[0][0] = 1;
  from[0][0] = { i: -1, s: -1, symbols: [START_B] };
  cost[0][1] = 1;
  from[0][1] = { i: -1, s: -1, symbols: [START_C] };

  const relax = (i: number, s: number, c: number, previous: { i: number; s: number; symbols: number[] }): void => {
    if (c < cost[i][s]) {
      cost[i][s] = c;
      from[i][s] = previous;
    }
  };
  for (let i = 0; i <= n; i++) {
    // Wechsel des Zeichensatzes an derselben Stelle (zweimal, damit keine Reihenfolge gewinnt)
    for (let pass = 0; pass < 2; pass++) {
      relax(i, 1, cost[i][0] + 1, { i, s: 0, symbols: [SWITCH_TO_C] });
      relax(i, 0, cost[i][1] + 1, { i, s: 1, symbols: [SWITCH_TO_B] });
    }
    if (i === n) break;
    relax(i + 1, 0, cost[i][0] + 1, { i, s: 0, symbols: [text.charCodeAt(i) - 32] });
    if (isDigit(text[i]) && isDigit(text[i + 1])) {
      relax(i + 2, 1, cost[i][1] + 1, { i, s: 1, symbols: [Number(text.slice(i, i + 2))] });
    }
  }
  let state = cost[n][1] < cost[n][0] ? 1 : 0;
  let at = n;
  const reversed: number[][] = [];
  while (at >= 0) {
    const step = from[at][state];
    if (step === null) break;
    reversed.push(step.symbols);
    at = step.i;
    state = step.s;
    if (at < 0) break;
  }
  const data = reversed.reverse().flat();
  let sum = data[0];
  for (let position = 1; position < data.length; position++) sum += position * data[position];
  return [...data, sum % 103, STOP];
}

/**
 * Die Module des Strichcodes als Zeichenfolge aus „1“ (Balken) und „0“ (Lücke), ohne Ruhezone; das Stopp-Symbol endet mit dem
 * Abschlussbalken. Der Aufrufer zeichnet die Ruhezone von mindestens 10 Modulen links und rechts.
 *
 * @throws RangeError wenn der Text sich nicht darstellen lässt
 */
export function code128Modules(text: string): string {
  return code128Symbols(text)
    .map((symbol) => [...code128Widths(symbol)].map((w, index) => (index % 2 === 0 ? '1' : '0').repeat(Number(w))).join(''))
    .join('');
}

/** Die Breite des Strichcodes in Modulen ohne Ruhezone. */
export function code128Width(text: string): number {
  return code128Modules(text).length;
}
