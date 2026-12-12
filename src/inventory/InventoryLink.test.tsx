import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import InventoryPage from './InventoryPage';
import { fakeClient } from '../test/fakeHttp';
import { area, item, mine, paged, posts, stock, viewOnly } from '../test/testFixtures';

describe('Einstieg über QR-Code (Ticket #87)', () => {
  it('oeffnet bei einem Bestand direkt die Entnahme und bucht sie', async () => {
    const chem = area('a1', 'Chemie');
    const { client, calls } = fakeClient({
      'GET /api/inventory/areas': { data: { areas: [chem] } },
      'GET /api/inventory/items': { data: paged('items', []) },
      'GET /api/inventory/stocks/s1': { data: { stock: stock('s1', 'Calciumchlorid', chem) } },
      'POST /api/inventory/stocks/s1/withdrawal': { data: { stock: stock('s1', 'Calciumchlorid', chem, { quantity: '8' }) } }
    });
    const done = vi.fn();
    render(<InventoryPage apiClient={client} canManage={false} canView link={{ kind: 'stock', key: 's1' }} onLinkDone={done} />);

    const form = await screen.findByRole('form', { name: 'Entnahme' });
    await userEvent.type(within(form).getByLabelText('Menge (g)'), '2');
    await userEvent.click(within(form).getByRole('button', { name: 'Entnehmen' }));

    expect(await screen.findByText('Entnommen: 2 g Calciumchlorid. Jetzt noch 8 g.')).toBeInTheDocument();
    expect(posts(calls, '/api/inventory/stocks/s1/withdrawal')[0].data).toEqual({ quantity: '2' });
    await userEvent.click(screen.getByRole('button', { name: 'Zur Übersicht' }));
    expect(done).toHaveBeenCalledOnce();
  });

  it('bietet ohne Entnahmerecht im Bereich keine Entnahme an', async () => {
    const gift = viewOnly('a2', 'Giftschrank');
    const { client } = fakeClient({
      'GET /api/inventory/areas': { data: { areas: [gift] } },
      'GET /api/inventory/items': { data: paged('items', []) },
      'GET /api/inventory/stocks/s2': { data: { stock: stock('s2', 'Cyanid', gift, { quantity: '1.5' }) } }
    });
    render(<InventoryPage apiClient={client} canManage={false} canView link={{ kind: 'stock', key: 's2' }} onLinkDone={() => undefined} />);

    expect(await screen.findByText(/Aus diesem Bestand dürfen Sie nicht entnehmen. Aktuell sind 1,5 g da./)).toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Entnahme' })).not.toBeInTheDocument();
  });

  it('oeffnet bei einem Einzelstueck die Schadensmeldung und meldet', async () => {
    const phys = area('a1', 'Physik');
    const beamer = item('i1', '10000007', 'Beamer', phys);
    const { client, calls } = fakeClient({
      'GET /api/inventory/areas': { data: { areas: [phys] } },
      'GET /api/inventory/items': { data: paged('items', []) },
      'GET /api/inventory/lookup': (call) => (call.params?.number === '10000007' ? { data: { number: '10000007', kind: 'item', item: beamer } } : { status: 404, data: { code: 'number_not_found', error: 'x' } }),
      'GET /api/inventory/items/i1/damages': { data: paged('damages', []) },
      'POST /api/inventory/damages': { status: 201, data: { damage: {} } }
    });
    render(<InventoryPage apiClient={client} canManage={false} canView link={{ kind: 'item', key: '10000007' }} onLinkDone={() => undefined} />);

    const form = await screen.findByRole('form', { name: 'Schaden melden' });
    await userEvent.type(within(form).getByLabelText('Was ist beschädigt?'), 'Kabel lose');
    await userEvent.click(within(form).getByRole('button', { name: 'Schaden melden' }));

    await waitFor(() => expect(posts(calls, '/api/inventory/damages')).toHaveLength(1));
    expect(posts(calls, '/api/inventory/damages')[0].data).toEqual({ item_id: 'i1', description: 'Kabel lose' });
    expect(await screen.findByText('Der Schaden an 10000007 Beamer ist gemeldet.')).toBeInTheDocument();
  });

  it('antwortet auf unbekannte und versteckte Kennungen gleich', async () => {
    const phys = mine('a1', 'Physik');
    const notFound = (code: string) => ({ status: 404, data: { code, error: 'egal' } });
    const stockLink = fakeClient({
      'GET /api/inventory/areas': { data: { areas: [phys] } },
      'GET /api/inventory/items': { data: paged('items', []) },
      'GET /api/inventory/stocks/zzz': notFound('stock_not_found')
    });
    const first = render(<InventoryPage apiClient={stockLink.client} canManage={false} canView link={{ kind: 'stock', key: 'zzz' }} onLinkDone={() => undefined} />);
    const stockText = (await within(await screen.findByRole('region', { name: 'QR-Code' })).findByText(/Dazu gibt es nichts/)).textContent;
    first.unmount();

    const itemLink = fakeClient({
      'GET /api/inventory/areas': { data: { areas: [phys] } },
      'GET /api/inventory/items': { data: paged('items', []) },
      'GET /api/inventory/lookup': notFound('number_not_found')
    });
    render(<InventoryPage apiClient={itemLink.client} canManage={false} canView link={{ kind: 'item', key: '99999999' }} onLinkDone={() => undefined} />);
    const itemText = (await within(await screen.findByRole('region', { name: 'QR-Code' })).findByText(/Dazu gibt es nichts/)).textContent;

    expect(stockText).toBe('Dazu gibt es nichts, oder Sie dürfen es nicht sehen.');
    expect(itemText).toBe(stockText);
  });

  it('zeigt bei einem anderen Fehler einen Hinweis zum erneuten Versuch', async () => {
    const phys = area('a1', 'Physik');
    const { client } = fakeClient({
      'GET /api/inventory/areas': { data: { areas: [phys] } },
      'GET /api/inventory/items': { data: paged('items', []) },
      'GET /api/inventory/stocks/s1': { status: 500 }
    });
    render(<InventoryPage apiClient={client} canManage={false} canView link={{ kind: 'stock', key: 's1' }} onLinkDone={() => undefined} />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Der QR-Code konnte nicht geöffnet werden.');
  });
});
