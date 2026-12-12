import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// Zeilenenden vereinheitlichen: unter Windows checkt Git die Dateien mit CRLF aus.
const read = (path: string) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
const tokensCss = read(resolve(__dirname, 'tokens.css'));
const libraryTokensCss = read(resolve(process.cwd(), 'node_modules/@hoelzle/react-ui/dist/tokens.css'));

function block(css: string, selector: string): string {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`Block ${selector} fehlt`);
  return css.slice(start, css.indexOf('}', start));
}

function declarations(body: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const match of body.matchAll(/(--[\w-]+):\s*([^;]+);/g)) result[match[1]] = match[2].trim();
  return result;
}

const light = declarations(block(tokensCss, ':root'));
const dark = { ...light, ...declarations(block(tokensCss, "[data-theme='dark']")) };
const mapping = declarations(block(tokensCss, ':root,\n:root[data-theme]'));

type Rgb = [number, number, number];
const rgb = (hex: string): Rgb => {
  const value = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16)) as Rgb;
};
const luminance = ([r, g, b]: Rgb) => {
  const [lr, lg, lb] = [r, g, b].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
};
const contrast = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
/** Wie color-mix(in srgb, fg p%, bg) in react-ui (Chips, Soft-Button, Fehlerzustand). */
const mix = (fg: Rgb, p: number, bg: Rgb): Rgb => fg.map((c, i) => Math.round(c * p + bg[i] * (1 - p))) as Rgb;

describe.each([
  ['hell', light],
  ['dunkel', dark],
])('Pultwerk-Tokens %s', (_name, tokens) => {
  const c = (name: string) => rgb(tokens[`--pw-color-${name}`]);

  it.each([
    ['text', 'bg'],
    ['text', 'surface'],
    ['text-muted', 'bg'],
    ['text-muted', 'surface'],
    ['primary', 'surface'],
    ['primary', 'bg'],
    ['on-primary', 'primary'],
    ['on-primary', 'primary-hover'],
    ['primary', 'primary-soft'],
    ['success', 'surface'],
    ['warning', 'surface'],
    ['danger', 'surface'],
    ['on-primary', 'danger'],
  ])('%s auf %s erreicht 4,5:1', (fg, bg) => {
    expect(contrast(c(fg), c(bg))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(['border-control', 'focus'])('%s hebt sich mit 3:1 von Flaeche und Hintergrund ab', (name) => {
    expect(contrast(c(name), c('surface'))).toBeGreaterThanOrEqual(3);
    expect(contrast(c(name), c('bg'))).toBeGreaterThanOrEqual(3);
  });

  it.each([
    ['primary', 0.1],
    ['primary', 0.16],
    ['success', 0.1],
    ['warning', 0.12],
    ['danger', 0.1],
  ])('Chip/Soft-Text %s auf getoenter Flaeche (%s) erreicht 4,5:1', (name, share) => {
    expect(contrast(c(name), mix(c(name), share, c('surface')))).toBeGreaterThanOrEqual(4.5);
  });

  it('Fehlerzustand: Text auf getoenter Flaeche erreicht 4,5:1', () => {
    const tint = mix(c('danger'), 0.08, c('surface'));
    expect(contrast(c('text'), tint)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c('text-muted'), tint)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('Zuordnung auf @hoelzle/react-ui', () => {
  const libraryTokens = Object.keys(declarations(block(libraryTokensCss, ':root'))).filter(
    (name) => !name.startsWith('--z-'),
  );

  it('ordnet jedes react-ui-Token einem Pultwerk-Token zu', () => {
    for (const name of libraryTokens) {
      expect(mapping[name], name).toMatch(/^var\(--pw-[\w-]+\)$/);
    }
  });

  it('verweist nur auf definierte Pultwerk-Tokens', () => {
    for (const value of Object.values(mapping)) {
      const name = value.slice(4, -1);
      expect(light[name], name).toBeDefined();
    }
  });

  it('definiert dunkel dieselben Farb-Tokens wie hell', () => {
    const colors = (t: Record<string, string>) => Object.keys(t).filter((n) => n.startsWith('--pw-color-')).sort();
    expect(colors(declarations(block(tokensCss, "[data-theme='dark']")))).toEqual(colors(light));
  });
});
