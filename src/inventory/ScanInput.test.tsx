import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import ScanInput from './ScanInput';

describe('ScanInput (Handscanner als Tastatureingabe mit Enter)', () => {
  it('meldet jeden Code nach Enter, leert das Feld und behält den Fokus für den nächsten Scan', async () => {
    const onScan = vi.fn();
    render(<ScanInput label="Strichcode scannen" onScan={onScan} />);
    const input = screen.getByLabelText('Strichcode scannen');
    expect(input).toHaveFocus();

    await userEvent.type(input, 'MB-0001{Enter}');
    await userEvent.type(input, 'MB-0002{Enter}');

    expect(onScan.mock.calls.map((c) => c[0])).toEqual(['MB-0001', 'MB-0002']);
    expect(input).toHaveValue('');
    expect(input).toHaveFocus();
  });

  it('trimmt den Code und ignoriert leere Eingaben', async () => {
    const onScan = vi.fn();
    render(<ScanInput label="Strichcode scannen" onScan={onScan} />);
    const input = screen.getByLabelText('Strichcode scannen');

    await userEvent.type(input, '   {Enter}');
    await userEvent.type(input, '  10000007  {Enter}');

    expect(onScan.mock.calls.map((c) => c[0])).toEqual(['10000007']);
  });

  it('nimmt auch den Knopf „Übernehmen“ für die Eingabe von Hand', async () => {
    const onScan = vi.fn();
    render(<ScanInput label="Strichcode scannen" submitLabel="Übernehmen" onScan={onScan} />);

    await userEvent.type(screen.getByLabelText('Strichcode scannen'), 'MB-0003');
    await userEvent.click(screen.getByRole('button', { name: 'Übernehmen' }));

    expect(onScan).toHaveBeenCalledWith('MB-0003');
  });

  it('nimmt nichts an, solange es gesperrt ist, und holt sich den Fokus zurück, wenn es frei wird', async () => {
    const onScan = vi.fn();
    const { rerender } = render(<ScanInput label="Strichcode scannen" onScan={onScan} disabled />);
    expect(screen.getByLabelText('Strichcode scannen')).toBeDisabled();

    rerender(<ScanInput label="Strichcode scannen" onScan={onScan} />);

    expect(screen.getByLabelText('Strichcode scannen')).toHaveFocus();
  });

  it('lässt Platz für eine weitere Quelle (die Kamera in #89) neben dem Feld', () => {
    render(
      <ScanInput label="Strichcode scannen" onScan={() => undefined}>
        <button type="button">Kamera</button>
      </ScanInput>
    );
    expect(screen.getByRole('button', { name: 'Kamera' })).toBeInTheDocument();
  });
});
