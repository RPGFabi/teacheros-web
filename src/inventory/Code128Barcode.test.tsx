import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import Code128Barcode from './Code128Barcode';
import { code128Modules } from './code128';

/** Die Balken der Zeichnung als Module („1“ Balken, „0“ Lücke) von links nach rechts, mit Ruhezone außen. */
function modulesOf(svg: Element): string {
  const width = Number(svg.getAttribute('viewBox')?.split(' ')[2]);
  const cells = new Array<string>(width).fill('0');
  svg.querySelectorAll('rect').forEach((rect) => {
    const x = Number(rect.getAttribute('x'));
    const w = Number(rect.getAttribute('width'));
    for (let i = x; i < x + w; i++) cells[i] = '1';
  });
  return cells.join('');
}

describe('Code128Barcode', () => {
  it('zeichnet genau die Module des Codes mit einer Ruhezone von 10 Modulen', () => {
    render(<Code128Barcode value="10000007" />);
    const svg = screen.getByRole('img', { name: 'Strichcode 10000007' });

    const drawn = modulesOf(svg);
    const code = code128Modules('10000007');

    expect(drawn).toBe(`${'0'.repeat(10)}${code}${'0'.repeat(10)}`);
    expect(svg).toHaveAttribute('data-barcode-value', '10000007');
  });

  it('fasst benachbarte Module zu einem Balken zusammen', () => {
    render(<Code128Barcode value="123456" />);
    const bars = screen.getByRole('img').querySelectorAll('rect');
    expect(bars.length).toBeLessThan(code128Modules('123456').length / 2);
    expect(Array.from(bars).every((r) => Number.isInteger(Number(r.getAttribute('x'))) && Number.isInteger(Number(r.getAttribute('width'))))).toBe(true);
  });

  it('kodiert auch fremde Strichcodes mit Buchstaben und Sonderzeichen', () => {
    render(<Code128Barcode value="MB-0042/a" />);
    expect(modulesOf(screen.getByRole('img'))).toBe(`${'0'.repeat(10)}${code128Modules('MB-0042/a')}${'0'.repeat(10)}`);
  });

  it('zeichnet nichts für einen Code, den Code 128 nicht darstellt, und sagt es', () => {
    render(<Code128Barcode value="Äpfel" />);
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.getByText('Kein Strichcode darstellbar')).toBeInTheDocument();
  });
});
