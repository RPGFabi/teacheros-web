import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import InventoryPage from './InventoryPage';
import { QrLabelSheet } from './QrLabels';
import { fakeClient } from '../test/fakeHttp';
import { area, item, mine, paged, stock } from '../test/testFixtures';

async function openSection(name: string) {
  const nav = await screen.findByRole('navigation', { name: 'Inventar-Abschnitte' });
  await userEvent.click(within(nav).getByRole('button', { name }));
}

afterEach(() => vi.restoreAllMocks());

describe('QR-Codes drucken (Ticket #87)', () => {
  it('zeichnet je Etikett einen QR-Code mit nur der Kennung und die lesbare Nummer', () => {
    render(
      <QrLabelSheet
        origin="https://schule.example"
        labels={[
          { key: 'item-i1', link: { kind: 'item', key: '10000007' }, title: 'Mikroskop', subtitle: 'Chemie', code: '10000007' },
          { key: 'stock-s1', link: { kind: 'stock', key: 's-1' }, title: 'Calciumchlorid', subtitle: 'Chemie, in g' }
        ]}
      />
    );

    const labels = screen.getAllByTestId('qr-label');
    expect(labels.map((l) => l.querySelector('[data-qr-value]')?.getAttribute('data-qr-value'))).toEqual([
      'https://schule.example/inventar/stueck/10000007',
      'https://schule.example/inventar/bestand/s-1'
    ]);
    expect(within(labels[0]).getByText('10000007')).toBeInTheDocument();
    expect(within(labels[0]).getByText('Mikroskop')).toBeInTheDocument();
    expect(within(labels[1]).getByText('Calciumchlorid')).toBeInTheDocument();
    expect(labels[0].textContent).not.toMatch(/Recht|Token|Passwort/);
  });

  it('waehlt einen Bereich, zeigt dessen Einzelstuecke und Bestaende und druckt die gewaehlten Etiketten', async () => {
    const chem = mine('a1', 'Chemie');
    const phys = area('a2', 'Physik');
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    const { client, calls } = fakeClient({
      'GET /api/inventory/areas': { data: { areas: [chem, phys] } },
      'GET /api/inventory/items': (call) => ({
        data: paged('items', call.params?.area_id === 'a1' ? [item('i1', '10000007', 'Mikroskop', chem), item('i2', '10000014', 'Waage', chem)] : [])
      }),
      'GET /api/inventory/stocks': (call) => ({ data: paged('stocks', call.params?.area_id === 'a1' ? [stock('s1', 'Calciumchlorid', chem)] : []) })
    });
    render(<InventoryPage apiClient={client} canManage={false} canView />);
    await openSection('QR-Codes');

    await userEvent.selectOptions(await screen.findByLabelText('Bereich'), 'a1');
    expect(await screen.findByRole('checkbox', { name: 'Mikroskop (10000007)' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Calciumchlorid' })).toBeInTheDocument();
    expect(calls.filter((c) => c.url === '/api/inventory/items').at(-1)?.params).toMatchObject({ area_id: 'a1', status: 'present', per_page: 200 });

    expect(screen.getByRole('button', { name: 'Etiketten anzeigen (0)' })).toBeDisabled();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Mikroskop (10000007)' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Calciumchlorid' }));
    await userEvent.click(screen.getByRole('button', { name: 'Etiketten anzeigen (2)' }));

    const panel = await screen.findByRole('region', { name: 'Etiketten' });
    const urls = within(panel).getAllByTestId('qr-label').map((l) => l.querySelector('[data-qr-value]')?.getAttribute('data-qr-value'));
    expect(urls).toEqual([`${window.location.origin}/inventar/stueck/10000007`, `${window.location.origin}/inventar/bestand/s1`]);
    await userEvent.click(within(panel).getByRole('button', { name: 'Drucken' }));
    expect(print).toHaveBeenCalledOnce();
    await userEvent.click(within(panel).getByRole('button', { name: 'Schließen' }));
    expect(screen.queryByRole('region', { name: 'Etiketten' })).not.toBeInTheDocument();
  });

  it('waehlt auf Wunsch alle Eintraege eines Bereichs', async () => {
    const chem = mine('a1', 'Chemie');
    const { client } = fakeClient({
      'GET /api/inventory/areas': { data: { areas: [chem] } },
      'GET /api/inventory/items': { data: paged('items', [item('i1', '10000007', 'Mikroskop', chem), item('i2', '10000014', 'Waage', chem)]) },
      'GET /api/inventory/stocks': { data: paged('stocks', [stock('s1', 'Calciumchlorid', chem)]) }
    });
    render(<InventoryPage apiClient={client} canManage={false} canView />);
    await openSection('QR-Codes');
    await userEvent.selectOptions(await screen.findByLabelText('Bereich'), 'a1');
    await screen.findByRole('checkbox', { name: 'Waage (10000014)' });

    await userEvent.click(screen.getByRole('button', { name: 'Alle auswählen' }));

    expect(screen.getByRole('button', { name: 'Etiketten anzeigen (3)' })).toBeEnabled();
    await userEvent.click(screen.getByRole('button', { name: 'Keine auswählen' }));
    expect(screen.getByRole('button', { name: 'Etiketten anzeigen (0)' })).toBeDisabled();
  });

  it('meldet einen Ladefehler der Bereichsinhalte', async () => {
    const chem = mine('a1', 'Chemie');
    const { client } = fakeClient({
      'GET /api/inventory/areas': { data: { areas: [chem] } },
      'GET /api/inventory/items': { status: 500 },
      'GET /api/inventory/stocks': { data: paged('stocks', []) }
    });
    render(<InventoryPage apiClient={client} canManage={false} canView />);
    await openSection('QR-Codes');
    await userEvent.selectOptions(await screen.findByLabelText('Bereich'), 'a1');

    expect(await screen.findByRole('alert')).toHaveTextContent('Die Inhalte des Bereichs konnten nicht geladen werden.');
  });

  it('druckt aus der Detailansicht eines Einzelstuecks dessen Etikett', async () => {
    const chem = mine('a1', 'Chemie');
    const mikro = item('i1', '10000007', 'Mikroskop', chem);
    const { client } = fakeClient({
      'GET /api/inventory/areas': { data: { areas: [chem] } },
      'GET /api/inventory/items': { data: paged('items', [mikro]) },
      'GET /api/inventory/items/i1': { data: { item: { ...mikro, history: [] } } },
      'GET /api/inventory/items/i1/damages': { data: paged('damages', []) }
    });
    render(<InventoryPage apiClient={client} canManage={false} canView />);
    await userEvent.click(await screen.findByRole('button', { name: 'Details: 10000007' }));
    const detail = await screen.findByRole('region', { name: 'Einzelstück 10000007' });

    await userEvent.click(await within(detail).findByRole('button', { name: 'QR-Code drucken' }));

    const panel = await screen.findByRole('region', { name: 'Etiketten' });
    expect(within(panel).getByTestId('qr-label').querySelector('[data-qr-value]')).toHaveAttribute('data-qr-value', `${window.location.origin}/inventar/stueck/10000007`);
  });
});
