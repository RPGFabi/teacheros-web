import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import InventoryPage from './InventoryPage';
import { fakeClient, type FakeCall } from '../test/fakeHttp';
import type { BookTitle, Copy, ImportResult } from './books';
import type { Area } from './inventory';

type Routes = Parameters<typeof fakeClient>[0];

const RESP = { id: 'acc-resp', login_name: 'frau.sommer' };
const books = (over: Partial<Area> = {}): Area => ({
  id: 'b1',
  name: 'Bücherverwaltung',
  kind: 'books',
  visibility: 'teachers',
  withdrawal: 'teachers',
  responsibles: [RESP],
  access: { view: true, withdraw: true, manage_content: true },
  ...over
});
const readOnly = (): Area => books({ access: { view: true, withdraw: true, manage_content: false } });

const title = (id: string, name: string, over: Partial<BookTitle> = {}): BookTitle => ({
  id,
  title: name,
  isbn: null,
  area: { id: 'b1', name: 'Bücherverwaltung', kind: 'books' },
  copies: { total: 0, present: 0, discarded: 0 },
  ...over
});
const copy = (id: string, number: string, titleRef: BookTitle, over: Partial<Copy> = {}): Copy => ({
  id,
  number,
  title: { id: titleRef.id, title: titleRef.title, isbn: titleRef.isbn },
  description: null,
  area: titleRef.area,
  location: null,
  status: 'present',
  discarded_on: null,
  discard_reason: null,
  origin: 'generated',
  ...over
});
const paged = <K extends string, T>(key: K, rows: T[]) => ({ [key]: rows, page: 1, per_page: 25, total: rows.length }) as Record<K, T[]> & { page: number; per_page: number; total: number };
const posts = (calls: FakeCall[], url: string) => calls.filter((c) => c.method === 'POST' && c.url === url);

async function openBooks(routes: Routes, areas: Area[] = [books()]) {
  const { client, calls } = fakeClient({ 'GET /api/inventory/areas': { data: { areas } }, 'GET /api/inventory/items': { data: paged('items', []) }, ...routes });
  render(<InventoryPage apiClient={client} canManage={false} canView />);
  await userEvent.click(await screen.findByRole('button', { name: 'Bücher' }));
  return { client, calls };
}

const math = title('t1', 'Mathe 7', { isbn: '9783161484100', copies: { total: 3, present: 2, discarded: 1 } });

describe('Bücher: Aufbau', () => {
  it('zeigt den Abschnitt nur, wenn es eine sichtbare Bücherverwaltung gibt', async () => {
    const { client } = fakeClient({ 'GET /api/inventory/areas': { data: { areas: [{ ...books(), kind: 'general' }] } }, 'GET /api/inventory/items': { data: paged('items', []) } });
    render(<InventoryPage apiClient={client} canManage={false} canView />);

    const nav = await screen.findByRole('navigation', { name: 'Inventar-Abschnitte' });
    expect(within(nav).queryByRole('button', { name: 'Bücher' })).not.toBeInTheDocument();
  });

  it('listet die Buchtitel mit der Zahl der Exemplare und sucht über Titel und ISBN', async () => {
    const { calls } = await openBooks({
      'GET /api/inventory/books/titles': (call) => ({ data: paged('titles', call.params?.q === 'Mathe' ? [math] : [math, title('t2', 'Deutsch 5')]) })
    });

    expect(await screen.findByRole('rowheader', { name: 'Mathe 7' })).toBeInTheDocument();
    expect(screen.getByRole('rowheader', { name: 'Deutsch 5' })).toBeInTheDocument();
    expect(screen.getByText(/2 vorhanden/)).toBeInTheDocument();
    expect(screen.getByText(/1 ausgetragen/)).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('Suche'), 'Mathe');
    await userEvent.click(screen.getByRole('button', { name: 'Suchen' }));

    await waitFor(() => expect(screen.queryByRole('rowheader', { name: 'Deutsch 5' })).not.toBeInTheDocument());
    expect(calls.some((c) => c.url === '/api/inventory/books/titles' && c.params?.q === 'Mathe')).toBe(true);
  });

  it('blendet Anlegen, Bearbeiten, Löschen und CSV für Konten aus, die die Bücherverwaltung nicht verantworten', async () => {
    await openBooks({ 'GET /api/inventory/books/titles': { data: paged('titles', [math]) } }, [readOnly()]);

    await screen.findByRole('rowheader', { name: 'Mathe 7' });
    expect(screen.queryByRole('form', { name: 'Buchtitel anlegen' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Bearbeiten: Mathe 7' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Löschen: Mathe 7' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Exemplare per CSV übernehmen' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Exemplare öffnen: Mathe 7' })).toBeInTheDocument();
  });
});

describe('Bücher: Einzelstücke', () => {
  it('bietet die Bücherverwaltung nicht zum Anlegen gewöhnlicher Einzelstücke an', async () => {
    const chem: Area = { ...books(), id: 'a1', name: 'Chemie', kind: 'general' };
    const { client } = fakeClient({ 'GET /api/inventory/areas': { data: { areas: [books(), chem] } }, 'GET /api/inventory/items': { data: paged('items', []) }, 'GET /api/inventory/locations': { data: { locations: [] } } });
    render(<InventoryPage apiClient={client} canManage={false} canView />);

    const form = await screen.findByRole('form', { name: 'Einzelstück anlegen' });

    expect(within(within(form).getByLabelText('Bereich')).getAllByRole('option').map((o) => o.textContent)).toEqual(['Chemie']);
  });
});

describe('Bücher: Buchtitel pflegen', () => {
  it('legt einen Buchtitel mit ISBN an und prüft die ISBN vorher', async () => {
    const { calls } = await openBooks({
      'GET /api/inventory/books/titles': { data: paged('titles', []) },
      'POST /api/inventory/books/titles': { status: 201, data: { title: math } }
    });
    const form = await screen.findByRole('form', { name: 'Buchtitel anlegen' });

    await userEvent.type(within(form).getByLabelText('Titel'), 'Mathe 7');
    await userEvent.type(within(form).getByLabelText('ISBN (optional)'), '12345');
    expect(within(form).getByRole('alert')).toHaveTextContent('gültige ISBN');
    expect(within(form).getByRole('button', { name: 'Anlegen' })).toBeDisabled();

    await userEvent.clear(within(form).getByLabelText('ISBN (optional)'));
    await userEvent.type(within(form).getByLabelText('ISBN (optional)'), '978-3-16-148410-0');
    await userEvent.click(within(form).getByRole('button', { name: 'Anlegen' }));

    expect(await screen.findByText('Buchtitel Mathe 7 angelegt.')).toBeInTheDocument();
    expect(posts(calls, '/api/inventory/books/titles')[0].data).toEqual({ title: 'Mathe 7', isbn: '978-3-16-148410-0' });
  });

  it('nennt einen doppelten Titel verständlich', async () => {
    await openBooks({
      'GET /api/inventory/books/titles': { data: paged('titles', []) },
      'POST /api/inventory/books/titles': { status: 409, data: { error: 'x', code: 'book_title_taken' } }
    });
    const form = await screen.findByRole('form', { name: 'Buchtitel anlegen' });

    await userEvent.type(within(form).getByLabelText('Titel'), 'Mathe 7');
    await userEvent.click(within(form).getByRole('button', { name: 'Anlegen' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Es gibt bereits einen Buchtitel mit diesem Namen');
  });

  it('löscht einen Buchtitel erst nach Bestätigung', async () => {
    const { calls } = await openBooks({
      'GET /api/inventory/books/titles': { data: paged('titles', [title('t2', 'Deutsch 5')]) },
      'POST /api/inventory/books/titles/t2/delete': { data: { deleted: true } }
    });

    await userEvent.click(await screen.findByRole('button', { name: 'Löschen: Deutsch 5' }));
    expect(posts(calls, '/api/inventory/books/titles/t2/delete')).toHaveLength(0);
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Löschen' }));

    expect(await screen.findByText('Buchtitel Deutsch 5 gelöscht.')).toBeInTheDocument();
  });
});

describe('Bücher: Exemplare erzeugen und Etiketten', () => {
  const created = (n: number): Copy[] => Array.from({ length: n }, (_, i) => copy(`c${i}`, String(10000000 + i * 7), math));

  function routes(extra: Routes = {}): Routes {
    return {
      'GET /api/inventory/books/titles': { data: paged('titles', [math]) },
      'GET /api/inventory/books/titles/t1': { data: { title: math } },
      'GET /api/inventory/books/copies': { data: paged('copies', []) },
      ...extra
    };
  }

  async function openTitle() {
    await userEvent.click(await screen.findByRole('button', { name: 'Exemplare öffnen: Mathe 7' }));
    return screen.findByRole('form', { name: 'Exemplare erzeugen' });
  }

  it('erzeugt 30 Exemplare auf einmal und bietet danach den Etikettenbogen genau dieser Exemplare an', async () => {
    const { calls } = await openBooks(routes({ 'POST /api/inventory/books/titles/t1/copies': { status: 201, data: { copies: created(30), replayed: false } } }));
    const form = await openTitle();
    expect(within(form).getByLabelText('Anzahl (höchstens 200)')).toHaveValue('30');

    await userEvent.click(within(form).getByRole('button', { name: 'Exemplare erzeugen' }));

    const sent = posts(calls, '/api/inventory/books/titles/t1/copies');
    expect(sent).toHaveLength(1);
    expect(sent[0].data).toMatchObject({ quantity: 30 });
    expect((sent[0].data as { request_id: string }).request_id).toMatch(/^[0-9a-f-]{36}$/);
    const offer = await screen.findByRole('region', { name: 'Neue Exemplare' });
    expect(offer).toHaveTextContent('30 Exemplare mit den Nummern 10000000 bis 10000203');

    await userEvent.click(within(offer).getByRole('button', { name: 'Etikettenbogen für diese 30 Exemplare' }));

    const sheet = await screen.findByRole('dialog', { name: 'Etikettenbogen' });
    const printed = Array.from(sheet.querySelectorAll('.label:not(.label--empty) .label__number')).map((n) => n.textContent);
    expect(printed).toEqual(created(30).map((c) => c.number));
    expect(sheet.querySelectorAll('svg[data-barcode-value]')).toHaveLength(30);
  });

  it('sendet bei einem Doppelklick nur eine Anfrage', async () => {
    const { calls } = await openBooks(routes({ 'POST /api/inventory/books/titles/t1/copies': { status: 201, data: { copies: created(3), replayed: false } } }));
    const form = await openTitle();
    const button = within(form).getByRole('button', { name: 'Exemplare erzeugen' });

    fireEvent.click(button);
    fireEvent.click(button);
    fireEvent.submit(form);

    await screen.findByRole('region', { name: 'Neue Exemplare' });
    expect(posts(calls, '/api/inventory/books/titles/t1/copies')).toHaveLength(1);
  });

  it('wiederholt nach einem Fehler mit derselben Kennung der Anfrage und nimmt nach dem Erfolg eine neue', async () => {
    let attempt = 0;
    const { calls } = await openBooks(
      routes({
        'POST /api/inventory/books/titles/t1/copies': () => (++attempt === 1 ? { status: 500, data: {} } : { status: attempt === 2 ? 200 : 201, data: { copies: created(2), replayed: attempt === 2 } })
      })
    );
    const form = await openTitle();
    await userEvent.clear(within(form).getByLabelText('Anzahl (höchstens 200)'));
    await userEvent.type(within(form).getByLabelText('Anzahl (höchstens 200)'), '2');

    await userEvent.click(within(form).getByRole('button', { name: 'Exemplare erzeugen' }));
    expect(await within(form).findByRole('alert')).toHaveTextContent('Bitte prüfen Sie die Liste');
    await userEvent.click(within(form).getByRole('button', { name: 'Exemplare erzeugen' }));
    await screen.findByRole('region', { name: 'Neue Exemplare' });
    await userEvent.click(within(form).getByRole('button', { name: 'Exemplare erzeugen' }));

    await waitFor(() => expect(posts(calls, '/api/inventory/books/titles/t1/copies')).toHaveLength(3));
    const ids = posts(calls, '/api/inventory/books/titles/t1/copies').map((c) => (c.data as { request_id: string }).request_id);
    expect(ids[1]).toBe(ids[0]);
    expect(ids[2]).not.toBe(ids[0]);
  });

  it('prüft die Anzahl vor dem Senden (1 bis 200)', async () => {
    const { calls } = await openBooks(routes());
    const form = await openTitle();

    for (const text of ['0', '201', 'abc', '']) {
      await userEvent.clear(within(form).getByLabelText('Anzahl (höchstens 200)'));
      if (text !== '') await userEvent.type(within(form).getByLabelText('Anzahl (höchstens 200)'), text);
      expect(within(form).getByRole('button', { name: 'Exemplare erzeugen' })).toBeDisabled();
    }
    expect(posts(calls, '/api/inventory/books/titles/t1/copies')).toHaveLength(0);
  });

  it('druckt die Etiketten der angezeigten Exemplare auch ohne Verantwortung, mit fremden Strichcodes richtig kodiert', async () => {
    const rows = [copy('c1', '10000007', math), copy('c2', 'MB-0042', math, { origin: 'scanned' })];
    await openBooks(routes({ 'GET /api/inventory/books/copies': { data: paged('copies', rows) } }), [readOnly()]);
    await userEvent.click(await screen.findByRole('button', { name: 'Exemplare öffnen: Mathe 7' }));

    expect(screen.queryByRole('form', { name: 'Exemplare erzeugen' })).not.toBeInTheDocument();
    await userEvent.click(await screen.findByRole('button', { name: 'Etikettenbogen dieser Seite (2)' }));

    const sheet = await screen.findByRole('dialog', { name: 'Etikettenbogen' });
    expect(Array.from(sheet.querySelectorAll('svg[data-barcode-value]')).map((s) => s.getAttribute('data-barcode-value'))).toEqual(['10000007', 'MB-0042']);
    expect(screen.getByText('gescannt')).toBeInTheDocument();
  });

  it('trägt ein Exemplar mit Grund aus und holt es zurück', async () => {
    const present = copy('c1', '10000007', math);
    const gone = copy('c2', '10000014', math, { status: 'discarded', discarded_on: '2026-12-01', discard_reason: 'verloren' });
    const { calls } = await openBooks(
      routes({
        'GET /api/inventory/books/copies': { data: paged('copies', [present, gone]) },
        'POST /api/inventory/items/c1/discard': { data: { item: {} } },
        'POST /api/inventory/items/c2/restore': { data: { item: {} } }
      })
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Exemplare öffnen: Mathe 7' }));

    expect(await screen.findByText(/am 01\.12\.2026: verloren/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Austragen: 10000007' }));
    const form = screen.getByRole('form', { name: 'Exemplar austragen' });
    await userEvent.type(within(form).getByLabelText('Grund'), 'Wasserschaden');
    await userEvent.click(within(form).getByRole('button', { name: 'Austragen' }));
    expect(await screen.findByText('Exemplar 10000007 ausgetragen.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Zurückholen: 10000014' }));

    expect(await screen.findByText('Exemplar 10000014 zurückgeholt.')).toBeInTheDocument();
    expect(posts(calls, '/api/inventory/items/c1/discard')[0].data).toEqual({ reason: 'Wasserschaden' });
  });
});

describe('Bücher: vorhandene Strichcodes scannen', () => {
  function routes(adopt: Routes[string]): Routes {
    return {
      'GET /api/inventory/books/titles': { data: paged('titles', [math]) },
      'GET /api/inventory/books/titles/t1': { data: { title: math } },
      'GET /api/inventory/books/copies': { data: paged('copies', []) },
      'POST /api/inventory/books/titles/t1/adopt': adopt
    };
  }
  async function openScan() {
    await userEvent.click(await screen.findByRole('button', { name: 'Exemplare öffnen: Mathe 7' }));
    return screen.findByLabelText('Strichcode des Buchs');
  }

  it('übernimmt Code für Code der Reihe nach und zeigt je Scan das Ergebnis', async () => {
    const { calls } = await openBooks(
      routes((call) => {
        const code = (call.data as { barcode: string }).barcode;
        if (code === 'MB-0002') return { status: 200, data: { copy: {}, already_adopted: true } };
        if (code === 'MB-0003') return { status: 409, data: { error: 'x', code: 'number_taken' } };
        return { status: 201, data: { copy: {}, already_adopted: false } };
      })
    );
    const input = await openScan();
    expect(input).toHaveFocus();

    await userEvent.type(input, 'MB-0001{Enter}MB-0002{Enter}MB-0003{Enter}');

    await waitFor(() => expect(posts(calls, '/api/inventory/books/titles/t1/adopt')).toHaveLength(3));
    expect(posts(calls, '/api/inventory/books/titles/t1/adopt').map((c) => (c.data as { barcode: string }).barcode)).toEqual(['MB-0001', 'MB-0002', 'MB-0003']);
    const log = await screen.findByRole('list', { name: 'Gescannte Bücher' });
    await waitFor(() => expect(within(log).getAllByRole('listitem')).toHaveLength(3));
    const items = within(log).getAllByRole('listitem').map((li) => li.textContent);
    expect(items).toEqual(['MB-0003: Diese Nummer ist bereits vergeben.', 'MB-0002: Bereits übernommen.', 'MB-0001: Übernommen.']);
    expect(screen.getByText('1 Buch in dieser Sitzung übernommen.')).toBeInTheDocument();
    expect(input).toHaveFocus();
  });

  it('sendet eine ISBN gar nicht erst als Nummer', async () => {
    const { calls } = await openBooks(routes({ status: 201, data: { copy: {}, already_adopted: false } }));
    const input = await openScan();

    await userEvent.type(input, '978-3-16-148410-0{Enter}');

    expect(await screen.findByText(/Das ist eine ISBN und keine Nummer eines Exemplars/)).toBeInTheDocument();
    expect(posts(calls, '/api/inventory/books/titles/t1/adopt')).toHaveLength(0);
  });
});

describe('Bücher: CSV-Übernahme', () => {
  const preview = (over: Partial<ImportResult> = {}): ImportResult => ({
    committed: false,
    encoding: 'UTF-8',
    delimiter: ';',
    summary: { lines: 2, ok: 2, errors: 0, copies: 2, new_titles: 1 },
    lines: [
      { line: 2, title: 'Mathe 7', isbn: null, barcode: 'MB-0001', status: 'ok', code: null, message: null, new_title: true },
      { line: 3, title: 'Mathe 7', isbn: null, barcode: 'MB-0002', status: 'ok', code: null, message: null, new_title: false }
    ],
    ...over
  });
  const file = (text = 'Titel;Strichcode\nMathe 7;MB-0001\nMathe 7;MB-0002\n') => new File([text], 'buecher.csv', { type: 'text/csv' });

  async function openPanel(importReply: Routes[string]) {
    const opened = await openBooks({ 'GET /api/inventory/books/titles': { data: paged('titles', []) }, 'POST /api/inventory/books/import': importReply });
    return { ...opened, panel: await screen.findByRole('region', { name: 'Exemplare per CSV übernehmen' }) };
  }

  it('prüft die Datei zuerst, ohne etwas zu übernehmen, und übernimmt erst auf Knopfdruck', async () => {
    const { calls, panel } = await openPanel((call) => ((call.data as { commit: boolean }).commit ? { status: 201, data: preview({ committed: true }) } : { data: preview() }));

    await userEvent.upload(within(panel).getByLabelText('CSV-Datei'), file());

    expect(await within(panel).findByText(/buecher\.csv: 2 Zeilen, 2 bereit, 0 Fehler; 1 neue Buchtitel/)).toBeInTheDocument();
    const imports = posts(calls, '/api/inventory/books/import');
    expect(imports).toHaveLength(1);
    expect(imports[0].data).toEqual({ file: btoa('Titel;Strichcode\nMathe 7;MB-0001\nMathe 7;MB-0002\n'), commit: false });

    await userEvent.click(within(panel).getByRole('button', { name: '2 Exemplare übernehmen' }));

    expect(await within(panel).findByText('2 Exemplare übernommen, 1 neue Buchtitel angelegt.')).toBeInTheDocument();
    expect(posts(calls, '/api/inventory/books/import')[1].data).toMatchObject({ commit: true });
  });

  it('zeigt Fehler je Zeile, nennt die Fehler zuerst und sperrt die Übernahme', async () => {
    const lines: ImportResult['lines'] = [
      { line: 2, title: 'Mathe 7', isbn: null, barcode: 'MB-0001', status: 'ok', code: null, message: null, new_title: true },
      { line: 3, title: 'Mathe 7', isbn: null, barcode: '9783161484100', status: 'error', code: 'isbn_not_copy_number', message: 'Der Strichcode ist eine ISBN.', new_title: false },
      { line: 4, title: 'Mathe 7', isbn: null, barcode: 'MB-0001', status: 'error', code: 'duplicate_in_file', message: 'Der Strichcode steht schon in Zeile 2 der Datei.', new_title: false }
    ];
    const { panel } = await openPanel({ data: preview({ lines, summary: { lines: 3, ok: 1, errors: 2, copies: 1, new_titles: 1 } }) });

    await userEvent.upload(within(panel).getByLabelText('CSV-Datei'), file());

    expect(await within(panel).findByText(/3 Zeilen, 1 bereit, 2 Fehler/)).toBeInTheDocument();
    const rows = within(panel).getAllByRole('row').slice(1);
    expect(rows.map((r) => within(r).getByRole('rowheader').textContent)).toEqual(['3', '4', '2']);
    expect(within(panel).getByText('Der Strichcode ist eine ISBN.')).toBeInTheDocument();
    expect(within(panel).getByText('Der Strichcode steht schon in Zeile 2 der Datei.')).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: '1 Exemplare übernehmen' })).toBeDisabled();
  });

  it('zeigt eine abgelehnte Übernahme mit ihren Zeilen und sagt, dass nichts übernommen wurde', async () => {
    const bad: ImportResult['lines'] = [{ line: 2, title: 'Mathe 7', isbn: null, barcode: 'MB-0001', status: 'error', code: 'number_taken', message: 'Diese Nummer ist bereits vergeben.', new_title: false }];
    const { panel } = await openPanel((call) =>
      (call.data as { commit: boolean }).commit
        ? { status: 409, data: { error: 'x', code: 'import_has_errors', ...preview({ lines: bad, summary: { lines: 1, ok: 0, errors: 1, copies: 0, new_titles: 0 } }) } }
        : { data: preview() }
    );
    await userEvent.upload(within(panel).getByLabelText('CSV-Datei'), file());
    await userEvent.click(await within(panel).findByRole('button', { name: '2 Exemplare übernehmen' }));

    expect(await within(panel).findByRole('alert')).toHaveTextContent('In der Datei gibt es Fehler. Es wurde nichts übernommen.');
    expect(within(panel).getByText('Diese Nummer ist bereits vergeben.')).toBeInTheDocument();
  });

  it('beschreibt das Format der Datei und dass laufende Ausleihen nicht übernommen werden', async () => {
    const { panel } = await openPanel({ data: preview() });

    expect(within(panel).getByText(/Titel;ISBN;Strichcode/)).toBeInTheDocument();
    expect(within(panel).getByText(/Windows-1252/)).toBeInTheDocument();
    expect(within(panel).getByText(/Laufende Ausleihen werden nicht übernommen/)).toBeInTheDocument();
  });
});
