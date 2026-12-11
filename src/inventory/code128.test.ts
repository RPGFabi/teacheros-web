import { describe, expect, it } from 'vitest';
import { canEncodeCode128, code128Modules, code128Symbols, code128Widths } from './code128';

/** Rückwärts: aus den Modulen die Symbole lesen (eigener, unabhängiger Weg über die Balkenbreiten), um den Round-Trip zu prüfen. */
function decode(modules: string): number[] {
  const widths: number[] = [];
  for (let i = 0; i < modules.length; ) {
    let j = i;
    while (j < modules.length && modules[j] === modules[i]) j++;
    widths.push(j - i);
    i = j;
  }
  const symbols: number[] = [];
  // alles bis auf die 7 Elemente des Stopp-Symbols sind Symbole zu 6 Elementen
  for (let at = 0; widths.length - at > 7; at += 6) {
    const key = widths.slice(at, at + 6).join('');
    const value = Array.from({ length: 106 }, (_, v) => code128Widths(v)).indexOf(key);
    symbols.push(value);
  }
  return [...symbols, 106];
}

/** Die Bitmuster der 107 Symbole (1 = Balken) aus der Tabelle der Norm ISO/IEC 15417, unabhängig von der Breitentabelle in code128.ts übernommen (Quelle: die Tabelle der Bibliothek JsBarcode, MIT). */
const REFERENCE_BITS = [
  '11011001100', '11001101100', '11001100110', '10010011000', '10010001100',
  '10001001100', '10011001000', '10011000100', '10001100100', '11001001000',
  '11001000100', '11000100100', '10110011100', '10011011100', '10011001110',
  '10111001100', '10011101100', '10011100110', '11001110010', '11001011100',
  '11001001110', '11011100100', '11001110100', '11101101110', '11101001100',
  '11100101100', '11100100110', '11101100100', '11100110100', '11100110010',
  '11011011000', '11011000110', '11000110110', '10100011000', '10001011000',
  '10001000110', '10110001000', '10001101000', '10001100010', '11010001000',
  '11000101000', '11000100010', '10110111000', '10110001110', '10001101110',
  '10111011000', '10111000110', '10001110110', '11101110110', '11010001110',
  '11000101110', '11011101000', '11011100010', '11011101110', '11101011000',
  '11101000110', '11100010110', '11101101000', '11101100010', '11100011010',
  '11101111010', '11001000010', '11110001010', '10100110000', '10100001100',
  '10010110000', '10010000110', '10000101100', '10000100110', '10110010000',
  '10110000100', '10011010000', '10011000010', '10000110100', '10000110010',
  '11000010010', '11001010000', '11110111010', '11000010100', '10001111010',
  '10100111100', '10010111100', '10010011110', '10111100100', '10011110100',
  '10011110010', '11110100100', '11110010100', '11110010010', '11011011110',
  '11011110110', '11110110110', '10101111000', '10100011110', '10001011110',
  '10111101000', '10111100010', '11110101000', '11110100010', '10111011110',
  '10111101110', '11101011110', '11110101110', '11010000100', '11010010000',
  '11010011100', '1100011101011'
];

describe('Code 128 (eigener Renderer, Ticket #88)', () => {
  it('kodiert die 6 Ziffern des Testvektors als Start C, Paare, Prüfsumme 44 und Stopp', () => {
    expect(code128Symbols('123456')).toEqual([105, 12, 34, 56, 44, 106]);
  });

  it('kodiert eine eigene Nummer mit 8 Ziffern in vier Paaren (Start C)', () => {
    // 10000007: Paare 10, 00, 00, 07; Prüfsumme (105 + 1*10 + 2*0 + 3*0 + 4*7) mod 103 = 143 mod 103 = 40
    expect(code128Symbols('10000007')).toEqual([105, 10, 0, 0, 7, 40, 106]);
  });

  it('kodiert Text mit Start B (Wert = Zeichencode - 32)', () => {
    // "AB-1": Start B 104, A=33, B=34, '-'=13, '1'=17; (104 + 1*33 + 2*34 + 3*13 + 4*17) mod 103 = 312 mod 103 = 3
    expect(code128Symbols('AB-1')).toEqual([104, 33, 34, 13, 17, 3, 106]);
  });

  it('wechselt zwischen B und C, wenn das kürzer ist (lange Ziffernfolgen im Text)', () => {
    const symbols = code128Symbols('MB123456');
    expect(symbols.length).toBeLessThan(code128Symbols('MB1234567890123456').length);
    expect(symbols.slice(0, 3)).toEqual([104, 45, 34]);
    expect(symbols).toContain(99);
  });

  it('kodiert eine ungerade Ziffernzahl (fremde EAN-13) ohne Fehler und kürzer als nur mit B', () => {
    const symbols = code128Symbols('4006381333931');
    expect(symbols.length).toBeLessThan(13 + 3);
    expect(decodeText(symbols)).toBe('4006381333931');
  });

  it.each(['10000007', '123456', 'AB-1', 'MB123456', '4006381333931', 'ABC abc ~!', '9783161484101', '1', '12', '123', 'a1234b5678c', '0000'])('Round-Trip von "%s"', (text) => {
    const symbols = code128Symbols(text);
    expect(decodeText(symbols)).toBe(text);
    expect(decode(code128Modules(text))).toEqual(symbols);
  });

  it('lehnt Zeichen außerhalb von ASCII 32 bis 126 ab', () => {
    expect(canEncodeCode128('MB-1')).toBe(true);
    expect(canEncodeCode128('')).toBe(false);
    expect(canEncodeCode128('ÄÖ')).toBe(false);
    expect(canEncodeCode128('a\tb')).toBe(false);
    expect(() => code128Symbols('Ä')).toThrow();
  });

  it('jedes Symbol hat 11 Module (Stopp 13), beginnt mit einem Balken und die Balkensumme ist gerade', () => {
    const seen = new Set<string>();
    for (let v = 0; v <= 105; v++) {
      const w = code128Widths(v);
      expect(w).toHaveLength(6);
      const digits = [...w].map(Number);
      expect(digits.reduce((a, b) => a + b, 0)).toBe(11);
      expect((digits[0] + digits[2] + digits[4]) % 2).toBe(0);
      seen.add(w);
    }
    expect(seen.size).toBe(106);
    expect(code128Widths(106)).toBe('2331112');
  });

  it('stimmt für alle 107 Symbole mit der Referenztabelle der Norm (Bitmuster) überein', () => {
    expect(REFERENCE_BITS).toHaveLength(107);
    REFERENCE_BITS.forEach((expected, value) => {
      const modules = [...code128Widths(value)].map((w, i) => (i % 2 === 0 ? '1' : '0').repeat(Number(w))).join('');
      expect(modules, `Symbol ${value}`).toBe(expected);
    });
  });

  it('liefert die Module von Start bis Abschlussbalken ohne Ruhezone (die zeichnet der Aufrufer)', () => {
    const modules = code128Modules('123456');
    expect(modules.startsWith('1')).toBe(true);
    expect(modules.endsWith('11')).toBe(true);
    expect(modules).toHaveLength(11 * 5 + 13);
  });
});

/** Das Gegenstück zur Kodierung für den Test: aus den Symbolen den Text (ohne Start, Prüfsumme, Stopp). */
function decodeText(symbols: number[]): string {
  let set: 'B' | 'C' = symbols[0] === 105 ? 'C' : 'B';
  let text = '';
  for (const value of symbols.slice(1, -2)) {
    if (value === 99) set = 'C';
    else if (value === 100) set = 'B';
    else if (set === 'C') text += String(value).padStart(2, '0');
    else text += String.fromCharCode(value + 32);
  }
  return text;
}
