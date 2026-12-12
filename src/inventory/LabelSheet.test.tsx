import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import LabelSheet, { LABELS_PER_SHEET } from './LabelSheet';

const labels = [
  { number: '10000007', title: 'Mathe 7' },
  { number: '10000014', title: 'Mathe 7' },
  { number: 'MB-0042', title: 'Deutsch 5' }
];

describe('LabelSheet (Etikettenbogen)', () => {
  it('zeigt je Exemplar ein Etikett mit Strichcode und lesbarer Nummer darunter', () => {
    render(<LabelSheet labels={labels} onClose={() => undefined} />);
    const dialog = screen.getByRole('dialog', { name: 'Etikettenbogen' });

    const sheet = dialog.querySelector('.label-sheet') as HTMLElement;
    const printed = Array.from(sheet.querySelectorAll('.label:not(.label--empty)'));
    expect(printed).toHaveLength(3);
    expect(printed.map((l) => l.querySelector('svg')?.getAttribute('data-barcode-value'))).toEqual(['10000007', '10000014', 'MB-0042']);
    expect(printed.map((l) => l.querySelector('.label__number')?.textContent)).toEqual(['10000007', '10000014', 'MB-0042']);
    expect(within(dialog).getByText('3 Etiketten auf 1 Bogen (3 × 8, 70 × 37 mm)')).toBeInTheDocument();
  });

  it('druckt über den Druckdialog des Browsers und schließt', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    const onClose = vi.fn();
    render(<LabelSheet labels={labels} onClose={onClose} />);

    await userEvent.click(screen.getByRole('button', { name: 'Drucken' }));
    await userEvent.click(screen.getByRole('button', { name: 'Schließen' }));

    expect(print).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
    print.mockRestore();
  });

  it('beginnt auf Wunsch bei einer späteren Position, damit ein angebrochener Bogen weiter benutzt werden kann', async () => {
    render(<LabelSheet labels={labels} onClose={() => undefined} />);

    await userEvent.clear(screen.getByLabelText('Erste freie Position auf dem Bogen'));
    await userEvent.type(screen.getByLabelText('Erste freie Position auf dem Bogen'), '23');

    const cells = Array.from(document.querySelectorAll('.label-sheet .label'));
    expect(cells.slice(0, 22).every((c) => c.classList.contains('label--empty'))).toBe(true);
    expect(cells[22].querySelector('.label__number')?.textContent).toBe('10000007');
    expect(cells).toHaveLength(2 * LABELS_PER_SHEET);
    expect(screen.getByText('3 Etiketten auf 2 Bogen (3 × 8, 70 × 37 mm)')).toBeInTheDocument();
  });

  it('zeigt bei einem Code ohne Strichcode die Nummer trotzdem lesbar', () => {
    render(<LabelSheet labels={[{ number: 'Äpfel-1', title: 'Biologie' }]} onClose={() => undefined} />);
    expect(screen.getByText('Äpfel-1')).toBeInTheDocument();
    expect(screen.getByText('Kein Strichcode darstellbar')).toBeInTheDocument();
  });

  it('hängt den Bogen an den Seitenrumpf, damit der Druck ihn allein ausgibt', () => {
    const { baseElement } = render(<LabelSheet labels={labels} onClose={() => undefined} />);
    expect(baseElement.querySelector('body > .label-sheet-root')).not.toBeNull();
  });
});
