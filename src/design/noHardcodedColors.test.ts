import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = resolve(__dirname, '..');
const COLOR_LITERAL = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/;

// design/tokens.css ist die eine Stelle fuer Farben. styles.css enthaelt nur noch Papierfarben der
// Druckboegen (schwarz auf weiss). Scan-Codes muessen unabhaengig vom Farbschema schwarz auf weiss sein.
const ALLOWED = new Set([
  'design/tokens.css',
  'styles.css',
  'auth/MfaEnrollmentPage.tsx',
  'inventory/Code128Barcode.tsx',
  'inventory/QrLabels.tsx',
  'invitation/InvitationCards.tsx',
]);

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return files(path);
    return /\.(tsx?|css)$/.test(entry) && !/\.test\.tsx?$/.test(entry) && !entry.endsWith('.d.ts') ? [path] : [];
  });
}

describe('Farben nur ueber Tokens', () => {
  it('Komponenten und Stylesheets enthalten keine festen Farbwerte', () => {
    const offenders = files(SRC)
      .map((path) => relative(SRC, path).replace(/\\/g, '/'))
      .filter((path) => !ALLOWED.has(path))
      .flatMap((path) =>
        readFileSync(join(SRC, path), 'utf8')
          .split(/\r?\n/)
          .map((line, index) => ({ path, line: index + 1, text: line }))
          // Kommentare nennen Tickets wie „#121“; das ist keine Farbe.
          .filter(({ text }) => !/^\s*(\*|\/\*|\/\/)/.test(text) && COLOR_LITERAL.test(text)),
      )
      .map(({ path, line, text }) => `${path}:${line}: ${text.trim()}`);
    expect(offenders).toEqual([]);
  });

  it('styles.css nutzt feste Farben nur fuer Papier, Druck und Etiketten', () => {
    const css = readFileSync(join(SRC, 'styles.css'), 'utf8');
    const literals = css.match(/#[0-9a-fA-F]{3,8}\b/g) ?? [];
    expect(new Set(literals)).toEqual(new Set(['#fff', '#000', '#666', '#333', '#bbb']));
  });
});
