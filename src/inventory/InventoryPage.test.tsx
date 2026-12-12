import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import InventoryPage from './InventoryPage';
import { fakeClient, type FakeCall } from '../test/fakeHttp';
import type { Area, Item, Stock, StorageLocation } from './inventory';

const ADMIN = { id: 'acc-admin', login_name: 'verwaltung' };
const RESP = { id: 'acc-resp', login_name: 'frau.sommer' };

type Routes = Parameters<typeof fakeClient>[0];

const area = (id: string, name: string, over: Partial<Area> = {}): Area => ({
  id,
  name,
  kind: 'general',
  visibility: 'teachers',
  withdrawal: 'teachers',
  responsibles: [],
  access: { view: true, withdraw: true, manage_content: false },
  ...over
});
const mine = (id: string, name: string, over: Partial<Area> = {}) => area(id, name, { responsibles: [RESP], access: { view: true, withdraw: true, manage_content: true }, ...over });

const item = (id: string, number: string, name: string, areaRef: Area, over: Partial<Item> = {}): Item => ({
  id,
  number,
  name,
  description: null,
  area: { id: areaRef.id, name: areaRef.name, kind: areaRef.kind },
  location: null,
  status: 'present',
  discarded_on: null,
  discard_reason: null,
  ...over
});
const stock = (id: string, name: string, areaRef: Area, over: Partial<Stock> = {}): Stock => ({
  id,
  name,
  unit: 'g',
  quantity: '500.000',
  minimum: null,
  below_minimum: false,
  description: null,
  area: { id: areaRef.id, name: areaRef.name, kind: areaRef.kind },
  location: null,
  ...over
});

const paged = <K extends string, T>(key: K, rows: T[]) => ({ [key]: rows, page: 1, per_page: 25, total: rows.length }) as Record<K, T[]> & { page: number; per_page: number; total: number };
const post = (calls: FakeCall[], url: string) => calls.filter((c) => c.method === 'POST' && c.url === url);

describe('Inventar-Portal: Aufbau', () => {
  it('laedt die Bereiche, zeigt die Abschnitte als Navigation und beginnt bei den Einzelstuecken', async () => {
    const chem = mine('a1', 'Chemie');
    const { client, calls } = fakeClient({
      'GET /api/inventory/areas': { data: { areas: [chem] } },
      'GET /api/inventory/items': { data: paged('items', [item('i1', '10000007', 'Mikroskop', chem)]) }
    });
    render(<InventoryPage apiClient={client} canManage={false} canView />);

    expect(screen.getByText('Inventarbereiche werden geladen …')).toBeInTheDocument();
    const nav = await screen.findByRole('navigation', { name: 'Inventar-Abschnitte' });
    expect(within(nav).getAllByRole('button').map((b) => b.textContent)).toEqual(['Einzelstücke', 'Bestände', 'Lagerorte', 'Inventarbereiche', 'Entnahme', 'Mindestbestand', 'Schäden', 'QR-Codes']);
    expect(within(nav).getByRole('button', { name: 'Einzelstücke' })).toHaveAttribute('aria-current', 'page');
    // Inventar und Einkauf sind ein Modul (Ticket #121): die Abschnitte stehen in der Gruppe „Inventar“, ohne Einkaufsabschnitte gibt es keine Gruppe „Einkauf“.
    expect(screen.getByRole('heading', { level: 1, name: 'Inventar und Einkauf' })).toBeInTheDocument();
    expect(within(nav).getAllByRole('group').map((g) => g.getAttribute('aria-label'))).toEqual(['Inventar']);
    expect(await screen.findByRole('rowheader', { name: '10000007' })).toBeInTheDocument();
    expect(calls.some((c) => c.url === '/api/inventory/areas')).toBe(true);
  });

  it('zeigt der Verwaltung alle Bereiche mit Inhalten, aber ohne Pflegefunktionen, wo sie nicht verantwortlich ist', async () => {
    const chem = area('a1', 'Chemie', { selected_accounts: [] });
    const { client } = fakeClient({
      'GET /api/inventory/areas': { data: { areas: [chem] } },
      'GET /api/inventory/accounts': { data: { accounts: [ADMIN] } },
      'GET /api/inventory/items': { data: paged('items', [item('i1', '10000007', 'Mikroskop', chem)]) },
      'GET /api/inventory/stocks': { data: paged('stocks', [stock('s1', 'Kreide', chem)]) },
      'GET /api/inventory/locations': { data: { locations: [{ id: 'l1', area_id: 'a1', name: 'Schrank 1' }] } }
    });
    render(<InventoryPage apiClient={client} canManage canView={false} />);

    const nav = await screen.findByRole('navigation', { name: 'Inventar-Abschnitte' });
    expect(within(nav).getAllByRole('button').map((b) => b.textContent)).toEqual(['Einzelstücke', 'Bestände', 'Lagerorte', 'Inventarbereiche', 'Entnahme', 'Mindestbestand', 'Schäden', 'QR-Codes']);

    // Einzelstuecke: lesbar, aber kein Anlegen und keine Aktionen
    expect(await screen.findByRole('rowheader', { name: '10000007' })).toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Einzelstück anlegen' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Austragen|Bearbeiten|Löschen/ })).not.toBeInTheDocument();

    // Bestaende: lesbar mit Buchungen, aber keine Buchungs- und Pflegefunktionen
    await userEvent.click(within(nav).getByRole('button', { name: 'Bestände' }));
    expect(await screen.findByRole('rowheader', { name: 'Kreide' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Buchungen: Kreide' })).toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Bestand anlegen' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Zugang|Korrigieren|Austragen|Bearbeiten|Löschen/ })).not.toBeInTheDocument();

    // Lagerorte: Liste ohne Formular und Aktionen
    await userEvent.click(within(nav).getByRole('button', { name: 'Lagerorte' }));
    expect(await screen.findByRole('rowheader', { name: 'Schrank 1' })).toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Lagerort anlegen' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Umbenennen|Löschen/ })).not.toBeInTheDocument();

    // Bereiche: Einrichten bleibt der Verwaltung
    await userEvent.click(within(nav).getByRole('button', { name: 'Inventarbereiche' }));
    expect(await screen.findByRole('form', { name: 'Inventarbereich anlegen' })).toBeInTheDocument();
  });

  it('bietet der Verwaltung die Pflege dort, wo sie selbst verantwortlich ist', async () => {
    const chem = mine('a1', 'Chemie', { selected_accounts: [] });
    const physik = area('a2', 'Physik', { selected_accounts: [] });
    const { client } = fakeClient({
      'GET /api/inventory/areas': { data: { areas: [chem, physik] } },
      'GET /api/inventory/items': { data: paged('items', [item('i1', '10000007', 'Mikroskop', chem), item('i2', '10000014', 'Beamer', physik)]) },
      'GET /api/inventory/locations': { data: { locations: [] } }
    });
    render(<InventoryPage apiClient={client} canManage canView={false} />);

    await screen.findByRole('rowheader', { name: '10000007' });
    expect(screen.getByRole('button', { name: 'Austragen: 10000007' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Austragen: 10000014' })).not.toBeInTheDocument();
    const form = screen.getByRole('form', { name: 'Einzelstück anlegen' });
    expect(within(within(form).getByLabelText('Bereich')).getAllByRole('option').map((o) => o.textContent)).toEqual(['Chemie']);
  });

  it('erklaert, wenn kein Bereich sichtbar ist, und bietet kein Anlegen an', async () => {
    const { client } = fakeClient({ 'GET /api/inventory/areas': { data: { areas: [] } } });
    render(<InventoryPage apiClient={client} canManage={false} canView />);

    expect(await screen.findByText(/Sie sehen derzeit keinen Inventarbereich/)).toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Einzelstück anlegen' })).not.toBeInTheDocument();
  });

  it('zeigt bei einem Ladefehler eine Meldung und laedt auf Wunsch erneut', async () => {
    let attempts = 0;
    const { client } = fakeClient({
      'GET /api/inventory/areas': () => (++attempts === 1 ? { status: 500 } : { data: { areas: [] } }),
      'GET /api/inventory/items': { data: paged('items', []) }
    });
    render(<InventoryPage apiClient={client} canManage={false} canView />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Die Inventarbereiche konnten nicht geladen werden');
    await userEvent.click(screen.getByRole('button', { name: 'Erneut laden' }));
    expect(await screen.findByRole('navigation', { name: 'Inventar-Abschnitte' })).toBeInTheDocument();
  });
});

describe('Inventar: Bereiche', () => {
  const open = async (areas: Area[], routes: Routes = {}) => {
    const fake = fakeClient({ 'GET /api/inventory/areas': { data: { areas } }, 'GET /api/inventory/accounts': { data: { accounts: [ADMIN, RESP] } }, ...routes });
    render(<InventoryPage apiClient={fake.client} canManage canView={false} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Inventarbereiche' }));
    await screen.findByRole('form', { name: 'Inventarbereich anlegen' });
    return fake;
  };

  it('legt einen Bereich mit Sichtbarkeit und Entnahmerecht an und laedt die Liste neu', async () => {
    let created = false;
    const { calls } = await open([], {
      'GET /api/inventory/areas': () => ({ data: { areas: created ? [area('a1', 'Chemie')] : [] } }),
      'POST /api/inventory/areas': () => {
        created = true;
        return { status: 201, data: { area: area('a1', 'Chemie') } };
      }
    });

    const form = screen.getByRole('form', { name: 'Inventarbereich anlegen' });
    await userEvent.type(within(form).getByLabelText('Name'), 'Chemie');
    await userEvent.selectOptions(within(form).getByLabelText('Wer sieht den Bereich?'), 'selected');
    await userEvent.selectOptions(within(form).getByLabelText('Wer darf entnehmen?'), 'managers');
    await userEvent.click(within(form).getByRole('button', { name: 'Anlegen' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Inventarbereich Chemie angelegt.');
    expect(post(calls, '/api/inventory/areas')[0].data).toEqual({ name: 'Chemie', kind: 'general', visibility: 'selected', withdrawal: 'managers' });
    expect(await screen.findByRole('rowheader', { name: /Chemie/ })).toBeInTheDocument();
  });

  it('bietet die Art Buecherverwaltung an und kennzeichnet sie in der Liste', async () => {
    const { calls } = await open([area('b1', 'Schulbibliothek', { kind: 'books' })], { 'POST /api/inventory/areas': { status: 201, data: {} } });

    const row = screen.getByRole('rowheader', { name: /Schulbibliothek/ });
    expect(row).toHaveTextContent('Bücherverwaltung');
    const form = screen.getByRole('form', { name: 'Inventarbereich anlegen' });
    await userEvent.type(within(form).getByLabelText('Name'), 'Lehrbuchsammlung');
    await userEvent.selectOptions(within(form).getByLabelText('Art'), 'books');
    await userEvent.click(within(form).getByRole('button', { name: 'Anlegen' }));

    await waitFor(() => expect(post(calls, '/api/inventory/areas')[0].data).toMatchObject({ kind: 'books' }));
  });

  it('meldet eine zweite Buecherverwaltung mit dem Text zum Code', async () => {
    await open([], { 'POST /api/inventory/areas': { status: 409, data: { error: 'x', code: 'books_area_exists' } } });

    const form = screen.getByRole('form', { name: 'Inventarbereich anlegen' });
    await userEvent.type(within(form).getByLabelText('Name'), 'Zweite');
    await userEvent.selectOptions(within(form).getByLabelText('Art'), 'books');
    await userEvent.click(within(form).getByRole('button', { name: 'Anlegen' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('höchstens eine je Schule');
  });

  it('sperrt das Anlegen, wenn das Entnahmerecht weiter gefasst ist als die Sichtbarkeit', async () => {
    const { calls } = await open([]);

    const form = screen.getByRole('form', { name: 'Inventarbereich anlegen' });
    await userEvent.type(within(form).getByLabelText('Name'), 'Physik');
    await userEvent.selectOptions(within(form).getByLabelText('Wer sieht den Bereich?'), 'managers');

    expect(within(form).getByRole('alert')).toHaveTextContent('nicht weiter gefasst');
    expect(within(form).getByRole('button', { name: 'Anlegen' })).toBeDisabled();
    expect(post(calls, '/api/inventory/areas')).toHaveLength(0);
  });

  it('setzt Verantwortliche und ausgewaehlte Konten ueber die Kontenliste', async () => {
    const chem = area('a1', 'Chemie', { selected_accounts: [] });
    const { calls } = await open([chem], {
      'POST /api/inventory/areas/a1/responsibles': { data: { area: chem } },
      'POST /api/inventory/areas/a1/selected-accounts': { data: { area: chem } }
    });

    await userEvent.click(screen.getByRole('button', { name: 'Bearbeiten: Chemie' }));
    const responsibles = screen.getByRole('group', { name: 'Verantwortliche' });
    await userEvent.click(await within(responsibles).findByRole('checkbox', { name: 'frau.sommer' }));
    await userEvent.click(within(responsibles).getByRole('button', { name: 'Verantwortliche speichern' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Verantwortliche von Chemie gespeichert.');
    expect(post(calls, '/api/inventory/areas/a1/responsibles')[0].data).toEqual({ account_ids: ['acc-resp'] });

    const selected = screen.getByRole('group', { name: 'Ausgewählte Konten' });
    await userEvent.click(within(selected).getByRole('checkbox', { name: 'verwaltung' }));
    await userEvent.click(within(selected).getByRole('button', { name: 'Ausgewählte Konten speichern' }));
    await waitFor(() => expect(post(calls, '/api/inventory/areas/a1/selected-accounts')[0].data).toEqual({ account_ids: ['acc-admin'] }));
  });

  it('aendert Name, Sichtbarkeit und Entnahmerecht eines Bereichs', async () => {
    const chem = area('a1', 'Chemie', { selected_accounts: [] });
    const { calls } = await open([chem], { 'POST /api/inventory/areas/a1/update': { data: { area: chem } } });

    await userEvent.click(screen.getByRole('button', { name: 'Bearbeiten: Chemie' }));
    const form = screen.getByRole('form', { name: 'Inventarbereich bearbeiten' });
    expect(within(form).getByRole('button', { name: 'Einstellungen speichern' })).toBeDisabled();
    await userEvent.selectOptions(within(form).getByLabelText('Wer darf entnehmen?'), 'managers');
    await userEvent.click(within(form).getByRole('button', { name: 'Einstellungen speichern' }));

    await waitFor(() => expect(post(calls, '/api/inventory/areas/a1/update')[0].data).toEqual({ name: 'Chemie', visibility: 'teachers', withdrawal: 'managers' }));
  });

  it('loescht einen Bereich erst nach der Rueckfrage und nennt, wenn er nicht leer ist', async () => {
    const { calls } = await open([area('a1', 'Chemie')], { 'POST /api/inventory/areas/a1/delete': { status: 409, data: { error: 'x', code: 'area_linked' } } });

    await userEvent.click(screen.getByRole('button', { name: 'Löschen: Chemie' }));
    expect(post(calls, '/api/inventory/areas/a1/delete')).toHaveLength(0);
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Löschen' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('erst löschen, wenn er leer ist');
  });
});

describe('Inventar: Einzelstuecke', () => {
  const chem = mine('a1', 'Chemie');
  const physik = area('a2', 'Physik');
  const open = async (items: Item[], routes: Routes = {}) => {
    const fake = fakeClient({
      'GET /api/inventory/areas': { data: { areas: [chem, physik] } },
      'GET /api/inventory/items': { data: paged('items', items) },
      'GET /api/inventory/locations': { data: { locations: [{ id: 'l1', area_id: 'a1', name: 'Schrank 1' } satisfies StorageLocation] } },
      ...routes
    });
    render(<InventoryPage apiClient={fake.client} canManage={false} canView />);
    await screen.findByRole('navigation', { name: 'Inventar-Abschnitte' });
    return fake;
  };

  it('legt ein Einzelstueck nur in Bereichen an, die man verantwortet, und zeigt die vergebene Nummer', async () => {
    const { calls } = await open([], { 'POST /api/inventory/items': { status: 201, data: { item: item('i1', '10000014', 'Mikroskop', chem) } } });

    const form = await screen.findByRole('form', { name: 'Einzelstück anlegen' });
    expect(within(within(form).getByLabelText('Bereich')).getAllByRole('option').map((o) => o.textContent)).toEqual(['Chemie']);
    await userEvent.type(within(form).getByLabelText('Bezeichnung'), 'Mikroskop');
    await userEvent.selectOptions(await within(form).findByRole('option', { name: 'Schrank 1' }).then(() => within(form).getByLabelText('Lagerort (optional)')), 'l1');
    await userEvent.click(within(form).getByRole('button', { name: 'Anlegen' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Einzelstück angelegt, Nummer 10000014.');
    expect(post(calls, '/api/inventory/items')[0].data).toEqual({ area_id: 'a1', name: 'Mikroskop', description: null, location_id: 'l1' });
  });

  it('bietet Aktionen nur in verantworteten Bereichen an', async () => {
    await open([item('i1', '10000007', 'Mikroskop', chem), item('i2', '10000021', 'Beamer', physik)]);

    await screen.findByRole('rowheader', { name: '10000007' });
    expect(screen.getByRole('button', { name: 'Austragen: 10000007' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Austragen: 10000021' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Löschen: 10000021' })).not.toBeInTheDocument();
  });

  it('traegt mit Grund und Datum aus', async () => {
    const { calls } = await open([item('i1', '10000007', 'Mikroskop', chem)], { 'POST /api/inventory/items/i1/discard': { data: { item: {} } } });

    await userEvent.click(await screen.findByRole('button', { name: 'Austragen: 10000007' }));
    const form = screen.getByRole('form', { name: 'Einzelstück austragen' });
    expect(within(form).getByRole('button', { name: 'Austragen' })).toBeDisabled();
    await userEvent.type(within(form).getByLabelText('Grund'), 'defekt');
    await userEvent.type(within(form).getByLabelText('Datum (leer = heute)'), '2026-12-01');
    await userEvent.click(within(form).getByRole('button', { name: 'Austragen' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Einzelstück 10000007 ausgetragen.');
    expect(post(calls, '/api/inventory/items/i1/discard')[0].data).toEqual({ reason: 'defekt', day: '2026-12-01' });
  });

  it('findet Ausgetragenes ueber den Statusfilter, zeigt Datum und Grund und holt es zurueck', async () => {
    const gone = item('i1', '10000007', 'Mikroskop', chem, { status: 'discarded', discarded_on: '2026-12-01', discard_reason: 'defekt' });
    const { calls } = await open([gone], { 'POST /api/inventory/items/i1/restore': { data: { item: gone } } });

    await userEvent.selectOptions(await screen.findByLabelText('Status'), 'discarded');
    await waitFor(() => expect(calls.some((c) => c.url === '/api/inventory/items' && c.params?.status === 'discarded')).toBe(true));
    const row = (await screen.findByRole('rowheader', { name: '10000007' })).closest('tr')!;
    expect(within(row).getByText('Ausgetragen')).toBeInTheDocument();
    expect(row).toHaveTextContent('defekt');
    expect(within(row).queryByRole('button', { name: 'Austragen: 10000007' })).not.toBeInTheDocument();

    await userEvent.click(within(row).getByRole('button', { name: 'Zurückholen: 10000007' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Einzelstück 10000007 zurückgeholt.');
    expect(post(calls, '/api/inventory/items/i1/restore')).toHaveLength(1);
  });

  it('sucht nach Name oder Nummer und filtert nach Bereich', async () => {
    const { calls } = await open([]);

    await userEvent.type(await screen.findByLabelText('Suche'), 'mikro');
    await userEvent.selectOptions(screen.getByLabelText('Bereich', { selector: '#item-area-filter' }), 'a1');
    await userEvent.click(screen.getByRole('button', { name: 'Suchen' }));

    await waitFor(() => expect(calls.some((c) => c.params?.q === 'mikro' && c.params?.area_id === 'a1')).toBe(true));
  });

  it('erklaert bei einem benutzten Einzelstueck, dass es sich nur austragen laesst', async () => {
    await open([item('i1', '10000007', 'Mikroskop', chem)], { 'POST /api/inventory/items/i1/delete': { status: 409, data: { error: 'x', code: 'item_linked' } } });

    await userEvent.click(await screen.findByRole('button', { name: 'Löschen: 10000007' }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Löschen' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('stattdessen aus');
  });
});

describe('Inventar: Bestaende', () => {
  const chem = mine('a1', 'Chemie');
  const physik = area('a2', 'Physik');
  const open = async (stocks: Stock[], routes: Routes = {}) => {
    const fake = fakeClient({
      'GET /api/inventory/areas': { data: { areas: [chem, physik] } },
      'GET /api/inventory/items': { data: paged('items', []) },
      'GET /api/inventory/stocks': { data: paged('stocks', stocks) },
      'GET /api/inventory/locations': { data: { locations: [] } },
      ...routes
    });
    render(<InventoryPage apiClient={fake.client} canManage={false} canView />);
    await userEvent.click(await screen.findByRole('button', { name: 'Bestände' }));
    return fake;
  };

  it('zeigt Menge, Einheit, Mindestbestand und den Hinweis darunter', async () => {
    await open([stock('s1', 'Kreide', chem, { unit: 'Stück', quantity: '1.500', minimum: '5.000', below_minimum: true }), stock('s2', 'Salz', physik)]);

    const row = (await screen.findByRole('rowheader', { name: 'Kreide' })).closest('tr')!;
    expect(row).toHaveTextContent('1,500 Stück');
    expect(row).toHaveTextContent('Unter Mindestbestand');
    expect(within(row).getByText('5,000 Stück')).toBeInTheDocument();
    const other = screen.getByRole('rowheader', { name: 'Salz' }).closest('tr')!;
    expect(within(other).queryByRole('button', { name: 'Zugang: Salz' })).not.toBeInTheDocument();
    expect(within(other).getByRole('button', { name: 'Buchungen: Salz' })).toBeInTheDocument();
  });

  it('legt einen Bestand mit Einheit und Mindestbestand an (Komma wird Punkt)', async () => {
    const { calls } = await open([], { 'POST /api/inventory/stocks': { status: 201, data: { stock: {} } } });

    const form = await screen.findByRole('form', { name: 'Bestand anlegen' });
    await userEvent.type(within(form).getByLabelText('Bezeichnung'), 'Calciumchlorid');
    await userEvent.type(within(form).getByLabelText('Einheit'), 'g');
    await userEvent.type(within(form).getByLabelText('Mindestbestand (optional)'), '2,5');
    await userEvent.click(within(form).getByRole('button', { name: 'Anlegen' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Bestand Calciumchlorid angelegt.');
    expect(post(calls, '/api/inventory/stocks')[0].data).toEqual({ area_id: 'a1', name: 'Calciumchlorid', unit: 'g', minimum: '2.5', location_id: null });
  });

  it('prueft die Menge vor dem Buchen eines Zugangs und sendet sie dann an die API', async () => {
    const { calls } = await open([stock('s1', 'Kreide', chem)], { 'POST /api/inventory/stocks/s1/receipt': { data: { stock: {} } } });

    await userEvent.click(await screen.findByRole('button', { name: 'Zugang: Kreide' }));
    const form = screen.getByRole('form', { name: 'Zugang buchen' });
    await userEvent.type(within(form).getByLabelText('Zugegangene Menge (g)'), '1,2345');
    expect(within(form).getByRole('alert')).toHaveTextContent('höchstens 3 Nachkommastellen');
    expect(within(form).getByRole('button', { name: 'Zugang buchen' })).toBeDisabled();

    await userEvent.clear(within(form).getByLabelText('Zugegangene Menge (g)'));
    await userEvent.type(within(form).getByLabelText('Zugegangene Menge (g)'), '12,5');
    await userEvent.type(within(form).getByLabelText('Grund (optional)'), 'Lieferung');
    await userEvent.click(within(form).getByRole('button', { name: 'Zugang buchen' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Zugang buchen: Kreide, 12,5 g.');
    expect(post(calls, '/api/inventory/stocks/s1/receipt')[0].data).toEqual({ quantity: '12.5', reason: 'Lieferung' });
  });

  it('bucht eine Korrektur nach dem Zaehlen, auch auf 0', async () => {
    const { calls } = await open([stock('s1', 'Kreide', chem)], { 'POST /api/inventory/stocks/s1/correction': { data: { stock: {} } } });

    await userEvent.click(await screen.findByRole('button', { name: 'Korrigieren: Kreide' }));
    const form = screen.getByRole('form', { name: 'Nach dem Zählen korrigieren' });
    await userEvent.type(within(form).getByLabelText('Gezählte Menge (g)'), '0');
    await userEvent.click(within(form).getByRole('button', { name: 'Korrektur buchen' }));

    await waitFor(() => expect(post(calls, '/api/inventory/stocks/s1/correction')[0].data).toEqual({ quantity: '0' }));
  });

  it('nennt beim Austragen einer zu grossen Menge den aktuellen Bestand', async () => {
    await open([stock('s1', 'Kreide', chem, { quantity: '2.500' })], {
      'POST /api/inventory/stocks/s1/discard': { status: 409, data: { error: 'x', code: 'stock_insufficient', current_quantity: '2.500', requested_quantity: '5.000', unit: 'g' } }
    });

    await userEvent.click(await screen.findByRole('button', { name: 'Austragen: Kreide' }));
    const form = screen.getByRole('form', { name: 'Menge austragen' });
    await userEvent.type(within(form).getByLabelText('Auszutragende Menge (g)'), '5');
    await userEvent.type(within(form).getByLabelText('Grund'), 'verbraucht');
    await userEvent.click(within(form).getByRole('button', { name: 'Austragen' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Aktuell sind 2,500 g da.');
  });

  it('zeigt das Buchungsjournal mit Vorzeichen, Stand danach und Konto', async () => {
    await open([stock('s1', 'Kreide', chem)], {
      'GET /api/inventory/stocks/s1/entries': {
        data: paged('entries', [
          { id: 2, kind: 'discard', quantity: '-3.000', resulting_quantity: '7.000', day: '2026-12-02', reason: 'verbraucht', account: RESP, recorded_at: '2026-12-02T09:00:00+00:00' },
          { id: 1, kind: 'receipt', quantity: '10.000', resulting_quantity: '10.000', day: '2026-12-01', reason: null, account: RESP, recorded_at: '2026-12-01T09:00:00+00:00' }
        ])
      }
    });

    await userEvent.click(await screen.findByRole('button', { name: 'Buchungen: Kreide' }));
    const first = (await screen.findByRole('rowheader', { name: 'Austragen' })).closest('tr')!;
    expect(first).toHaveTextContent('-3,000 g');
    expect(first).toHaveTextContent('7,000 g');
    expect(first).toHaveTextContent('frau.sommer');
    const second = screen.getByRole('rowheader', { name: 'Zugang' }).closest('tr')!;
    expect(second).toHaveTextContent('+10,000 g');
  });

  it('zeigt das Journal auch ohne Konto, wenn die API es nicht nennt (nur Verantwortliche sehen es)', async () => {
    await open([stock('s1', 'Kreide', chem)], {
      'GET /api/inventory/stocks/s1/entries': {
        data: paged('entries', [{ id: 1, kind: 'receipt', quantity: '10.000', resulting_quantity: '10.000', day: '2026-12-01', reason: null, account: null, recorded_at: '2026-12-01T09:00:00+00:00' }])
      }
    });

    await userEvent.click(await screen.findByRole('button', { name: 'Buchungen: Kreide' }));
    const row = (await screen.findByRole('rowheader', { name: 'Zugang' })).closest('tr')!;
    expect(row).toHaveTextContent('+10,000 g');
    expect(within(row).getByText('–', { selector: '[data-label="Konto"]' })).toBeInTheDocument();
  });
});

describe('Inventar: Lagerorte', () => {
  const chem = mine('a1', 'Chemie');
  const physik = area('a2', 'Physik');
  const open = async (routes: Routes = {}) => {
    const fake = fakeClient({
      'GET /api/inventory/areas': { data: { areas: [chem, physik] } },
      'GET /api/inventory/items': { data: paged('items', []) },
      'GET /api/inventory/locations': (call) => ({
        data: { locations: call.params?.area_id === 'a1' ? [{ id: 'l1', area_id: 'a1', name: 'Schrank 1' }] : [] }
      }),
      ...routes
    });
    render(<InventoryPage apiClient={fake.client} canManage={false} canView />);
    await userEvent.click(await screen.findByRole('button', { name: 'Lagerorte' }));
    return fake;
  };

  it('listet die Lagerorte des gewaehlten Bereichs und legt einen neuen an', async () => {
    const { calls } = await open({ 'POST /api/inventory/locations': { status: 201, data: { location: {} } } });

    expect(await screen.findByRole('rowheader', { name: 'Schrank 1' })).toBeInTheDocument();
    const form = screen.getByRole('form', { name: 'Lagerort anlegen' });
    await userEvent.type(within(form).getByLabelText('Name'), 'Schrank 5');
    await userEvent.click(within(form).getByRole('button', { name: 'Anlegen' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Lagerort Schrank 5 angelegt.');
    expect(post(calls, '/api/inventory/locations')[0].data).toEqual({ area_id: 'a1', name: 'Schrank 5' });
  });

  it('zeigt in einem fremden Bereich nur die Liste, ohne Formulare und Aktionen', async () => {
    await open();

    await screen.findByRole('rowheader', { name: 'Schrank 1' });
    await userEvent.selectOptions(screen.getByLabelText('Bereich'), 'a2');

    expect(await screen.findByText('In diesem Bereich gibt es noch keinen Lagerort.')).toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Lagerort anlegen' })).not.toBeInTheDocument();
  });

  it('benennt einen Lagerort um und meldet einen doppelten Namen', async () => {
    const { calls } = await open({ 'POST /api/inventory/locations/l1/update': { status: 409, data: { error: 'x', code: 'storage_location_name_taken' } } });

    await userEvent.click(await screen.findByRole('button', { name: 'Umbenennen: Schrank 1' }));
    const form = screen.getByRole('form', { name: 'Lagerort umbenennen' });
    expect(within(form).getByRole('button', { name: 'Speichern' })).toBeDisabled();
    await userEvent.clear(within(form).getByLabelText('Name'));
    await userEvent.type(within(form).getByLabelText('Name'), 'Schrank 2');
    await userEvent.click(within(form).getByRole('button', { name: 'Speichern' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('bereits einen Lagerort mit diesem Namen');
    expect(post(calls, '/api/inventory/locations/l1/update')[0].data).toEqual({ name: 'Schrank 2' });
  });
});
