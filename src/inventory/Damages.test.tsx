import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import InventoryPage from './InventoryPage';
import { fakeClient } from '../test/fakeHttp';
import { area, damage, item, mine, paged, posts } from '../test/testFixtures';

async function openSection(name: string) {
  const nav = await screen.findByRole('navigation', { name: 'Inventar-Abschnitte' });
  await userEvent.click(within(nav).getByRole('button', { name }));
}

describe('Schäden (Ticket #87)', () => {
  it('zeigt die offenen Schaeden, dazu den Status und fuer Verantwortliche das Markieren als repariert', async () => {
    const physik = mine('a1', 'Physik');
    const chem = area('a2', 'Chemie');
    const beamer = item('i1', '10000007', 'Beamer', physik);
    const mikro = item('i2', '10000014', 'Mikroskop', chem);
    let beamerDamage = damage('d1', beamer, 'Linse zerkratzt');
    const { client, calls } = fakeClient({
      'GET /api/inventory/areas': { data: { areas: [physik, chem] } },
      'GET /api/inventory/items': { data: paged('items', []) },
      'GET /api/inventory/damages': () => ({ data: paged('damages', [beamerDamage, damage('d2', mikro, 'Okular lose')]) }),
      'POST /api/inventory/damages/d1/repair': () => {
        beamerDamage = { ...beamerDamage, status: 'repaired', repaired_on: '2026-12-10', repaired_by: { id: 'x', login_name: 'frau.sommer' } };
        return { data: { damage: beamerDamage } };
      }
    });
    render(<InventoryPage apiClient={client} canManage={false} canView />);
    await openSection('Schäden');

    expect(await screen.findByText('Linse zerkratzt')).toBeInTheDocument();
    expect(calls.filter((c) => c.url === '/api/inventory/damages').at(-1)?.params).toMatchObject({ status: 'open' });
    expect(screen.getByRole('button', { name: 'Als repariert markieren: Linse zerkratzt' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Als repariert markieren: Okular lose' })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Als repariert markieren: Linse zerkratzt' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Als repariert markieren' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Der Schaden „Linse zerkratzt“ ist als repariert markiert.');
    expect(posts(calls, '/api/inventory/damages/d1/repair')).toHaveLength(1);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Als repariert markieren: Linse zerkratzt' })).not.toBeInTheDocument());
    expect(within(screen.getByRole('table', { name: 'Schäden' })).getByText('Repariert')).toBeInTheDocument();
  });

  it('zeigt bei einem Schaden aus einer Ausleihe die Schüler/in, sonst nichts', async () => {
    const physik = mine('a1', 'Physik');
    const beamer = item('i1', '10000007', 'Beamer', physik);
    const { client } = fakeClient({
      'GET /api/inventory/areas': { data: { areas: [physik] } },
      'GET /api/inventory/items': { data: paged('items', []) },
      'GET /api/inventory/damages': {
        data: paged('damages', [
          damage('d1', beamer, 'Linse zerkratzt', { loan_id: 'l1', student: { id: 's1', first_name: 'Anna', last_name: 'Müller' } }),
          damage('d2', beamer, 'Kabel lose')
        ])
      }
    });
    render(<InventoryPage apiClient={client} canManage={false} canView />);
    await openSection('Schäden');

    const rows = within(await screen.findByRole('table', { name: 'Schäden' })).getAllByRole('row');
    expect(rows[1]).toHaveTextContent('Ausleihe an Anna Müller');
    expect(rows[2]).not.toHaveTextContent('Ausleihe an');
  });

  it('filtert nach Status und uebergibt Suche und Bereich an die API', async () => {
    const physik = mine('a1', 'Physik');
    const { client, calls } = fakeClient({
      'GET /api/inventory/areas': { data: { areas: [physik] } },
      'GET /api/inventory/items': { data: paged('items', []) },
      'GET /api/inventory/damages': { data: paged('damages', []) }
    });
    render(<InventoryPage apiClient={client} canManage={false} canView />);
    await openSection('Schäden');
    expect(await screen.findByText('Es gibt keine passenden Schäden.')).toBeInTheDocument();

    await userEvent.selectOptions(screen.getByLabelText('Status'), 'all');
    await userEvent.type(screen.getByLabelText('Suche'), 'linse');
    await userEvent.click(screen.getByRole('button', { name: 'Suchen' }));

    await waitFor(() => expect(calls.filter((c) => c.url === '/api/inventory/damages').at(-1)?.params).toMatchObject({ q: 'linse' }));
    expect(calls.filter((c) => c.url === '/api/inventory/damages').at(-1)?.params).not.toHaveProperty('status');
  });

  it('meldet einen Schaden an einem gesuchten Einzelstueck mit Text und Datum', async () => {
    const chem = area('a2', 'Chemie');
    const mikro = item('i2', '10000014', 'Mikroskop', chem);
    const { client, calls } = fakeClient({
      'GET /api/inventory/areas': { data: { areas: [chem] } },
      'GET /api/inventory/damages': { data: paged('damages', []) },
      'GET /api/inventory/items': (call) => ({ data: paged('items', call.params?.q === 'mikro' ? [mikro] : []) }),
      'POST /api/inventory/damages': () => ({ status: 201, data: { damage: damage('d9', mikro, 'Okular lose') } })
    });
    render(<InventoryPage apiClient={client} canManage={false} canView />);
    await openSection('Schäden');

    const find = await screen.findByRole('form', { name: 'Einzelstück für die Schadensmeldung suchen' });
    await userEvent.type(within(find).getByLabelText('Nummer oder Name'), 'mikro');
    await userEvent.click(within(find).getByRole('button', { name: 'Einzelstück suchen' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Auswählen: 10000014' }));

    const form = screen.getByRole('form', { name: 'Schaden melden' });
    expect(within(form).getByText(/10000014 Mikroskop/)).toBeInTheDocument();
    expect(within(form).getByRole('button', { name: 'Schaden melden' })).toBeDisabled();
    await userEvent.type(within(form).getByLabelText('Was ist beschädigt?'), 'Okular lose');
    await userEvent.type(within(form).getByLabelText('Datum (leer = heute)'), '2026-12-09');
    await userEvent.click(within(form).getByRole('button', { name: 'Schaden melden' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Der Schaden an 10000014 Mikroskop ist gemeldet.');
    expect(posts(calls, '/api/inventory/damages')[0].data).toEqual({ item_id: 'i2', description: 'Okular lose', day: '2026-12-09' });
  });

  it('zeigt bei einem schon reparierten Schaden den Konflikt und laedt neu', async () => {
    const physik = mine('a1', 'Physik');
    const beamer = item('i1', '10000007', 'Beamer', physik);
    const { client } = fakeClient({
      'GET /api/inventory/areas': { data: { areas: [physik] } },
      'GET /api/inventory/items': { data: paged('items', []) },
      'GET /api/inventory/damages': { data: paged('damages', [damage('d1', beamer, 'Linse zerkratzt')]) },
      'POST /api/inventory/damages/d1/repair': { status: 409, data: { code: 'damage_already_repaired', error: 'x' } }
    });
    render(<InventoryPage apiClient={client} canManage={false} canView />);
    await openSection('Schäden');
    await userEvent.click(await screen.findByRole('button', { name: 'Als repariert markieren: Linse zerkratzt' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Als repariert markieren' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Der Schaden ist bereits als repariert markiert.');
  });
});

describe('Einzelstück-Detail (Ticket #87, Lücke aus #86)', () => {
  it('zeigt Einzelstueck, Historie und Schaeden und meldet dort einen neuen Schaden', async () => {
    const physik = mine('a1', 'Physik');
    const beamer = item('i1', '10000007', 'Beamer', physik, { description: 'Deckenmontage', location: { id: 'l1', name: 'Raum 12' } });
    const detail = {
      ...beamer,
      history: [
        { kind: 'created', day: '2026-01-05', reason: null, recorded_at: '2026-01-05T08:00:00Z' },
        { kind: 'discarded', day: '2026-06-01', reason: 'Defekt', recorded_at: '2026-06-01T08:00:00Z' },
        { kind: 'restored', day: '2026-06-10', reason: null, recorded_at: '2026-06-10T08:00:00Z' }
      ]
    };
    let damages = [damage('d1', beamer, 'Linse zerkratzt', { status: 'repaired', repaired_on: '2026-11-02', repaired_by: { id: 'x', login_name: 'frau.sommer' } })];
    const { client, calls } = fakeClient({
      'GET /api/inventory/areas': { data: { areas: [physik] } },
      'GET /api/inventory/items': { data: paged('items', [beamer]) },
      'GET /api/inventory/locations': { data: { locations: [] } },
      'GET /api/inventory/items/i1': { data: { item: detail } },
      'GET /api/inventory/items/i1/damages': () => ({ data: paged('damages', damages) }),
      'POST /api/inventory/damages': (call) => {
        const created = damage('d2', beamer, String((call.data as { description: string }).description));
        damages = [created, ...damages];
        return { status: 201, data: { damage: created } };
      }
    });
    render(<InventoryPage apiClient={client} canManage={false} canView />);
    await userEvent.click(await screen.findByRole('button', { name: 'Details: 10000007' }));

    const panel = await screen.findByRole('region', { name: 'Einzelstück 10000007' });
    expect(within(panel).getByRole('heading', { name: 'Beamer' })).toBeInTheDocument();
    expect(within(panel).getByText('Raum 12')).toBeInTheDocument();
    expect(within(panel).getByText('Deckenmontage')).toBeInTheDocument();
    const history = within(panel).getByRole('table', { name: 'Historie' });
    expect(within(history).getAllByRole('rowheader').map((h) => h.textContent)).toEqual(['Angelegt', 'Ausgetragen', 'Zurückgeholt']);
    expect(within(history).getByText('Defekt')).toBeInTheDocument();
    expect(within(history).getByText('10.06.2026')).toBeInTheDocument();
    const list = within(panel).getByRole('table', { name: 'Schäden' });
    expect(within(list).getByText('Linse zerkratzt')).toBeInTheDocument();
    expect(within(list).getByText('Repariert')).toBeInTheDocument();

    await userEvent.type(within(panel).getByLabelText('Was ist beschädigt?'), 'Kabel lose');
    await userEvent.click(within(panel).getByRole('button', { name: 'Schaden melden' }));

    expect(await within(panel).findByText('Kabel lose')).toBeInTheDocument();
    expect(posts(calls, '/api/inventory/damages')[0].data).toEqual({ item_id: 'i1', description: 'Kabel lose' });
    await userEvent.click(within(panel).getByRole('button', { name: 'Schließen' }));
    expect(screen.queryByRole('region', { name: 'Einzelstück 10000007' })).not.toBeInTheDocument();
  });

  it('bietet fuer ein ausgetragenes Einzelstueck keine Schadensmeldung an', async () => {
    const physik = mine('a1', 'Physik');
    const old = item('i1', '10000007', 'Beamer', physik, { status: 'discarded', discarded_on: '2026-06-01', discard_reason: 'Defekt' });
    const { client } = fakeClient({
      'GET /api/inventory/areas': { data: { areas: [physik] } },
      'GET /api/inventory/items': { data: paged('items', [old]) },
      'GET /api/inventory/items/i1': { data: { item: { ...old, history: [] } } },
      'GET /api/inventory/items/i1/damages': { data: paged('damages', []) }
    });
    render(<InventoryPage apiClient={client} canManage={false} canView />);
    await userEvent.click(await screen.findByRole('button', { name: 'Details: 10000007' }));

    const panel = await screen.findByRole('region', { name: 'Einzelstück 10000007' });
    expect(await within(panel).findByText('Es wurde noch kein Schaden gemeldet.')).toBeInTheDocument();
    expect(within(panel).queryByRole('form', { name: 'Schaden melden' })).not.toBeInTheDocument();
    expect(within(panel).getByText('Ausgetragen')).toBeInTheDocument();
  });

  it('erklaert, wenn das Einzelstueck nicht (mehr) sichtbar ist', async () => {
    const physik = mine('a1', 'Physik');
    const gone = item('i1', '10000007', 'Beamer', physik);
    const { client } = fakeClient({
      'GET /api/inventory/areas': { data: { areas: [physik] } },
      'GET /api/inventory/items': { data: paged('items', [gone]) },
      'GET /api/inventory/items/i1': { status: 404, data: { code: 'item_not_found', error: 'x' } },
      'GET /api/inventory/items/i1/damages': { status: 404, data: { code: 'item_not_found', error: 'x' } }
    });
    render(<InventoryPage apiClient={client} canManage={false} canView />);
    await userEvent.click(await screen.findByRole('button', { name: 'Details: 10000007' }));

    expect(await screen.findByText('Das Einzelstück gibt es nicht oder Sie dürfen es nicht sehen.')).toBeInTheDocument();
  });
});
