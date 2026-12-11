import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import InventoryPage from './InventoryPage';
import { fakeClient } from '../test/fakeHttp';
import { area, mine, paged, posts, stock, viewOnly } from '../test/testFixtures';

async function openSection(name: string) {
  const nav = await screen.findByRole('navigation', { name: 'Inventar-Abschnitte' });
  await userEvent.click(within(nav).getByRole('button', { name }));
}

describe('Entnahme (Ticket #87)', () => {
  it('bietet die Entnahme nur in Bereichen an, in denen das Konto entnehmen darf, und bucht Menge, Datum und Grund', async () => {
    const chem = area('a1', 'Chemie');
    const gift = viewOnly('a2', 'Giftschrank');
    let quantity = '10';
    const { client, calls } = fakeClient({
      'GET /api/inventory/areas': { data: { areas: [chem, gift] } },
      'GET /api/inventory/items': { data: paged('items', []) },
      'GET /api/inventory/stocks': () => ({ data: paged('stocks', [stock('s1', 'Calciumchlorid', chem, { quantity }), stock('s2', 'Cyanid', gift)]) }),
      'POST /api/inventory/stocks/s1/withdrawal': (call) => {
        quantity = '7.5';
        return { data: { stock: stock('s1', 'Calciumchlorid', chem, { quantity }), echo: call.data } };
      }
    });
    render(<InventoryPage apiClient={client} canManage={false} canView />);
    await openSection('Entnahme');

    expect(await screen.findByRole('rowheader', { name: 'Calciumchlorid' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Entnehmen: Calciumchlorid' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Entnehmen: Cyanid' })).not.toBeInTheDocument();
    expect(screen.getByText('Keine Entnahme erlaubt')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Entnehmen: Calciumchlorid' }));
    const form = screen.getByRole('form', { name: 'Entnahme' });
    await userEvent.type(within(form).getByLabelText('Menge (g)'), '2,5');
    await userEvent.type(within(form).getByLabelText('Grund (optional)'), 'Versuch 8b');
    await userEvent.type(within(form).getByLabelText('Datum (leer = heute)'), '2026-12-10');
    await userEvent.click(within(form).getByRole('button', { name: 'Entnehmen' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Entnommen: 2,5 g Calciumchlorid. Jetzt noch 7,5 g.');
    expect(posts(calls, '/api/inventory/stocks/s1/withdrawal')[0].data).toEqual({ quantity: '2.5', reason: 'Versuch 8b', day: '2026-12-10' });
    await waitFor(() => expect(within(screen.getByRole('rowheader', { name: 'Calciumchlorid' }).closest('tr') as HTMLElement).getByText('7,5 g')).toBeInTheDocument());
  });

  it('prueft die Menge vor dem Senden und nennt bei zu grosser Entnahme die aktuelle Menge', async () => {
    const chem = area('a1', 'Chemie');
    const { client, calls } = fakeClient({
      'GET /api/inventory/areas': { data: { areas: [chem] } },
      'GET /api/inventory/items': { data: paged('items', []) },
      'GET /api/inventory/stocks': { data: paged('stocks', [stock('s1', 'Calciumchlorid', chem)]) },
      'POST /api/inventory/stocks/s1/withdrawal': { status: 409, data: { code: 'stock_insufficient', error: 'x', current_quantity: '10', requested_quantity: '50', unit: 'g' } }
    });
    render(<InventoryPage apiClient={client} canManage={false} canView />);
    await openSection('Entnahme');
    await userEvent.click(await screen.findByRole('button', { name: 'Entnehmen: Calciumchlorid' }));
    const form = screen.getByRole('form', { name: 'Entnahme' });

    await userEvent.type(within(form).getByLabelText('Menge (g)'), '0');
    expect(within(form).getByRole('button', { name: 'Entnehmen' })).toBeDisabled();
    expect(within(form).getByRole('alert')).toHaveTextContent('Die Menge muss größer als 0 sein.');
    await userEvent.clear(within(form).getByLabelText('Menge (g)'));
    await userEvent.type(within(form).getByLabelText('Menge (g)'), '50');
    await userEvent.click(within(form).getByRole('button', { name: 'Entnehmen' }));

    expect(await screen.findByText(/Aktuell sind 10 g da/)).toBeInTheDocument();
    expect(posts(calls, '/api/inventory/stocks/s1/withdrawal')).toHaveLength(1);
  });

  it('sucht Bestaende ueber den Suchtext, ohne QR-Code', async () => {
    const chem = area('a1', 'Chemie');
    const { client, calls } = fakeClient({
      'GET /api/inventory/areas': { data: { areas: [chem] } },
      'GET /api/inventory/items': { data: paged('items', []) },
      'GET /api/inventory/stocks': { data: paged('stocks', [stock('s1', 'Calciumchlorid', chem)]) }
    });
    render(<InventoryPage apiClient={client} canManage={false} canView />);
    await openSection('Entnahme');
    await screen.findByRole('rowheader', { name: 'Calciumchlorid' });

    await userEvent.type(screen.getByLabelText('Suche'), 'calcium');
    await userEvent.click(screen.getByRole('button', { name: 'Suchen' }));

    await screen.findByRole('rowheader', { name: 'Calciumchlorid' });
    expect(calls.filter((c) => c.url === '/api/inventory/stocks').at(-1)?.params).toMatchObject({ q: 'calcium' });
  });
});

describe('Mindestbestand (Ticket #87)', () => {
  it('listet die Bestaende unter ihrem Mindestbestand mit der Grenze und bietet dort die Entnahme an', async () => {
    const chem = mine('a1', 'Chemie');
    const { client, calls } = fakeClient({
      'GET /api/inventory/areas': { data: { areas: [chem] } },
      'GET /api/inventory/items': { data: paged('items', []) },
      'GET /api/inventory/stocks': { data: paged('stocks', [stock('s1', 'Calciumchlorid', chem, { quantity: '1.5', minimum: '5', below_minimum: true })]) }
    });
    render(<InventoryPage apiClient={client} canManage={false} canView />);
    await openSection('Mindestbestand');

    const row = (await screen.findByRole('rowheader', { name: 'Calciumchlorid' })).closest('tr') as HTMLElement;
    expect(within(row).getByText('1,5 g')).toBeInTheDocument();
    expect(within(row).getByText('5 g')).toBeInTheDocument();
    expect(within(row).getByRole('button', { name: 'Entnehmen: Calciumchlorid' })).toBeInTheDocument();
    expect(calls.filter((c) => c.url === '/api/inventory/stocks').at(-1)?.params).toMatchObject({ below_minimum: '1' });
  });

  it('sagt, wenn kein Bestand unter seiner Grenze liegt', async () => {
    const { client } = fakeClient({
      'GET /api/inventory/areas': { data: { areas: [area('a1', 'Chemie')] } },
      'GET /api/inventory/items': { data: paged('items', []) },
      'GET /api/inventory/stocks': { data: paged('stocks', []) }
    });
    render(<InventoryPage apiClient={client} canManage={false} canView />);
    await openSection('Mindestbestand');

    expect(await screen.findByText('Kein Bestand liegt unter seinem Mindestbestand.')).toBeInTheDocument();
  });
});
