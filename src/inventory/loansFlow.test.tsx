import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import InventoryPage from './InventoryPage';
import InventoryLinkView from './InventoryLinkView';
import LoanIssueSection from './LoanIssueSection';
import LoanReturnSection from './LoanReturnSection';
import OpenLoansSection from './OpenLoansSection';
import BookTitleDetail from './BookTitleDetail';
import { describeLoanFailure, type ClassLoans, type Loan } from './loans';
import { area, damage, item, mine, viewOnly } from '../test/testFixtures';
import { fakeClient, type FakeCall } from '../test/fakeHttp';

type Routes = Parameters<typeof fakeClient>[0];

const ANNA = { id: 's1', first_name: 'Anna', last_name: 'Müller' };
const BEN = { id: 's2', first_name: 'Ben', last_name: 'Schulz' };
const CLASS = { id: 'c1', name: '7a' };
const loan = (id: string, number: string, titleName: string, over: Partial<Loan> = {}): Loan => ({
  id,
  status: 'open',
  issued_on: '2026-12-01',
  issued_by: { id: 'acc-resp', login_name: 'frau.sommer' },
  ended_on: null,
  ended_by: null,
  copy: { id: `i-${number}`, number, title: { id: 't1', title: titleName } },
  student: ANNA,
  class: CLASS,
  damages: [],
  ...over
});
const roster = (students = [{ ...ANNA, open_loans: [] as Loan[] }, { ...BEN, open_loans: [] as Loan[] }]): ClassLoans => ({ class: CLASS, on: '2026-12-11', students });
const posts = (calls: FakeCall[], url: string) => calls.filter((c) => c.method === 'POST' && c.url === url);
const failure = (status: number, code: string, error: string) => ({ status, data: { code, error } });

describe('Ausgabe: Klasse, Schüler/in, mehrere Bücher, nächste Schüler/in', () => {
  const baseRoutes = (): Routes => ({
    'GET /api/inventory/books/classes': { data: { classes: [{ ...CLASS, open_loans: 0 }], without_class: 0 } },
    'GET /api/inventory/books/classes/c1/students': { data: roster() }
  });

  it('führt von der Klasse über die Klassenliste zum Scan, gibt die Bücher der Reihe nach aus und wechselt zur nächsten Schüler/in', async () => {
    const order: string[] = [];
    const { client, calls } = fakeClient({
      ...baseRoutes(),
      'POST /api/inventory/books/loans': (call) => {
        const body = call.data as { number: string };
        order.push(body.number);
        return { status: 201, data: { loan: loan(`l-${body.number}`, body.number, 'Mathe 7') } };
      }
    });
    render(<LoanIssueSection apiClient={client} />);

    await userEvent.selectOptions(await screen.findByLabelText('Klasse'), 'c1');
    await userEvent.click(await screen.findByRole('button', { name: 'Ausgabe an Anna Müller' }));
    const field = screen.getByLabelText('Nummer des Buchs');
    await userEvent.type(field, 'MB-0001{Enter}');
    await userEvent.type(field, 'MB-0002{Enter}');

    const list = await screen.findByRole('list', { name: 'Ausgegebene Bücher' });
    await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(2));
    expect(within(list).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['MB-0001: Mathe 7 (MB-0001) ausgegeben.', 'MB-0002: Mathe 7 (MB-0002) ausgegeben.']);
    expect(order).toEqual(['MB-0001', 'MB-0002']);
    expect(posts(calls, '/api/inventory/books/loans').map((c) => c.data)).toEqual([
      { student_id: 's1', number: 'MB-0001' },
      { student_id: 's1', number: 'MB-0002' }
    ]);
    expect(screen.getByRole('status')).toHaveTextContent('2 Bücher an Anna Müller ausgegeben.');

    await userEvent.click(screen.getByRole('button', { name: 'Nächste Schüler/in' }));
    expect(await screen.findByRole('button', { name: 'Ausgabe an Ben Schulz' })).toBeInTheDocument();
  });

  it('schickt schnell aufeinander folgende Scans erst ab, wenn die Antwort des vorigen da ist', async () => {
    const started: string[] = [];
    const { client } = fakeClient({
      ...baseRoutes(),
      'POST /api/inventory/books/loans': (call) => {
        started.push((call.data as { number: string }).number);
        return { status: 201, data: { loan: loan('l', (call.data as { number: string }).number, 'Mathe 7') } };
      }
    });
    render(<LoanIssueSection apiClient={client} />);
    await userEvent.selectOptions(await screen.findByLabelText('Klasse'), 'c1');
    await userEvent.click(await screen.findByRole('button', { name: 'Ausgabe an Anna Müller' }));

    await userEvent.type(screen.getByLabelText('Nummer des Buchs'), 'A1{Enter}B2{Enter}C3{Enter}');

    await waitFor(() => expect(started).toEqual(['A1', 'B2', 'C3']));
  });

  it('meldet ein noch ausgeliehenes Buch mit Schüler/in und Klasse, lässt die Liste der übrigen Scans unberührt', async () => {
    const { client } = fakeClient({
      ...baseRoutes(),
      'POST /api/inventory/books/loans': (call) =>
        (call.data as { number: string }).number === 'MB-0001'
          ? failure(409, 'copy_on_loan', 'Das Exemplar ist noch an Ben Schulz (7a) ausgeliehen. Bitte zuerst zurücknehmen.')
          : { status: 201, data: { loan: loan('l2', 'MB-0002', 'Mathe 7') } }
    });
    render(<LoanIssueSection apiClient={client} />);
    await userEvent.selectOptions(await screen.findByLabelText('Klasse'), 'c1');
    await userEvent.click(await screen.findByRole('button', { name: 'Ausgabe an Anna Müller' }));

    await userEvent.type(screen.getByLabelText('Nummer des Buchs'), 'MB-0001{Enter}MB-0002{Enter}');

    expect(await screen.findByRole('alert')).toHaveTextContent('MB-0001: Das Exemplar ist noch an Ben Schulz (7a) ausgeliehen.');
    await waitFor(() => expect(screen.getByRole('list', { name: 'Ausgegebene Bücher' })).toHaveTextContent('MB-0002: Mathe 7 (MB-0002) ausgegeben.'));
    expect(screen.getByRole('status')).toHaveTextContent('1 Buch an Anna Müller ausgegeben.');
  });

  it('zeigt Fehler der Klassenliste und gibt ohne Klassen einen Hinweis', async () => {
    const { client } = fakeClient({ 'GET /api/inventory/books/classes': { data: { classes: [], without_class: 0 } } });
    render(<LoanIssueSection apiClient={client} />);

    expect(await screen.findByText('Es gibt keine Klassen im aktuellen Schuljahr.')).toBeInTheDocument();
  });

  it('kann die Kamera neben dem Eingabefeld starten', async () => {
    const { client } = fakeClient(baseRoutes());
    render(<LoanIssueSection apiClient={client} />);
    await userEvent.selectOptions(await screen.findByLabelText('Klasse'), 'c1');
    await userEvent.click(await screen.findByRole('button', { name: 'Ausgabe an Anna Müller' }));

    expect(screen.getByRole('button', { name: 'Kamera starten' })).toBeInTheDocument();
  });
});

describe('Ausgabe: ein Schaden, den das Buch schon hat', () => {
  const baseRoutes = (): Routes => ({
    'GET /api/inventory/books/classes': { data: { classes: [{ ...CLASS, open_loans: 0 }], without_class: 0 } },
    'GET /api/inventory/books/classes/c1/students': { data: roster() }
  });
  const start = async (client: ReturnType<typeof fakeClient>['client']) => {
    render(<LoanIssueSection apiClient={client} />);
    await userEvent.selectOptions(await screen.findByLabelText('Klasse'), 'c1');
    await userEvent.click(await screen.findByRole('button', { name: 'Ausgabe an Anna Müller' }));
  };

  it('hängt den Schadenstext nur an das nächste Buch und leert das Feld danach', async () => {
    const { client, calls } = fakeClient({
      ...baseRoutes(),
      'POST /api/inventory/books/loans': (call) => ({ status: 201, data: { loan: loan('l1', (call.data as { number: string }).number, 'Mathe 7') } })
    });
    await start(client);

    await userEvent.type(screen.getByLabelText('Schaden, den das nächste Buch schon hat (optional)'), 'Einband gerissen');
    await userEvent.type(screen.getByLabelText('Nummer des Buchs'), 'MB-0001{Enter}');
    await userEvent.type(screen.getByLabelText('Nummer des Buchs'), 'MB-0002{Enter}');

    await waitFor(() => expect(posts(calls, '/api/inventory/books/loans')).toHaveLength(2));
    expect(posts(calls, '/api/inventory/books/loans').map((c) => c.data)).toEqual([
      { student_id: 's1', number: 'MB-0001', damage: 'Einband gerissen' },
      { student_id: 's1', number: 'MB-0002' }
    ]);
    expect(screen.getByLabelText('Schaden, den das nächste Buch schon hat (optional)')).toHaveValue('');
    expect(screen.getByRole('list', { name: 'Ausgegebene Bücher' })).toHaveTextContent('Mathe 7 (MB-0001) ausgegeben. Schaden gemeldet.');
  });

  it('bewahrt den Schadenstext, wenn die Ausgabe scheitert', async () => {
    const { client } = fakeClient({ ...baseRoutes(), 'POST /api/inventory/books/loans': failure(409, 'copy_discarded', 'x') });
    await start(client);

    await userEvent.type(screen.getByLabelText('Schaden, den das nächste Buch schon hat (optional)'), 'Fleck');
    await userEvent.type(screen.getByLabelText('Nummer des Buchs'), 'MB-0009{Enter}');

    expect(await screen.findByRole('alert')).toHaveTextContent('MB-0009: Das Exemplar ist ausgetragen');
    expect(screen.getByLabelText('Schaden, den das nächste Buch schon hat (optional)')).toHaveValue('Fleck');
  });
});

describe('Rückgabe: nur das Exemplar scannen', () => {
  it('nimmt das Buch ohne Wahl der Schüler/in zurück und nennt, von wem es kam', async () => {
    const { client, calls } = fakeClient({
      'POST /api/inventory/books/loans/return': { data: { loan: loan('l1', 'MB-0001', 'Mathe 7', { status: 'returned', ended_on: '2026-12-11' }) } }
    });
    render(<LoanReturnSection apiClient={client} />);

    await userEvent.type(screen.getByLabelText('Nummer des Buchs'), 'MB-0001{Enter}');

    expect(await screen.findByText(/Mathe 7 \(MB-0001\) von Anna Müller \(7a\) zurückgenommen\./)).toBeInTheDocument();
    expect(posts(calls, '/api/inventory/books/loans/return').map((c) => c.data)).toEqual([{ number: 'MB-0001' }]);
  });

  it('hängt den Schadenstext nur an das nächste Buch und leert das Feld danach', async () => {
    const { client, calls } = fakeClient({
      'POST /api/inventory/books/loans/return': { data: { loan: loan('l1', 'MB-0001', 'Mathe 7', { status: 'returned' }) } }
    });
    render(<LoanReturnSection apiClient={client} />);

    await userEvent.type(screen.getByLabelText('Schaden zum nächsten Buch (optional)'), 'Einband gerissen');
    await userEvent.type(screen.getByLabelText('Nummer des Buchs'), 'MB-0001{Enter}');
    await userEvent.type(screen.getByLabelText('Nummer des Buchs'), 'MB-0002{Enter}');

    await waitFor(() => expect(posts(calls, '/api/inventory/books/loans/return')).toHaveLength(2));
    expect(posts(calls, '/api/inventory/books/loans/return').map((c) => c.data)).toEqual([{ number: 'MB-0001', damage: 'Einband gerissen' }, { number: 'MB-0002' }]);
    expect(screen.getByLabelText('Schaden zum nächsten Buch (optional)')).toHaveValue('');
  });

  it('meldet ein nicht ausgeliehenes Exemplar und bewahrt den Schadenstext', async () => {
    const { client } = fakeClient({ 'POST /api/inventory/books/loans/return': failure(409, 'copy_not_lent', 'x') });
    render(<LoanReturnSection apiClient={client} />);

    await userEvent.type(screen.getByLabelText('Schaden zum nächsten Buch (optional)'), 'Fleck');
    await userEvent.type(screen.getByLabelText('Nummer des Buchs'), 'MB-0009{Enter}');

    expect(await screen.findByRole('alert')).toHaveTextContent('MB-0009: Das Exemplar ist nicht ausgeliehen.');
    expect(screen.getByLabelText('Schaden zum nächsten Buch (optional)')).toHaveValue('Fleck');
  });
});

describe('Rückgabe: der Schadenstext gehört zum Scan', () => {
  /** Hält die erste Anfrage an, bis `release` gerufen wird; so bleibt ein Scan in der Warteschlange stehen. */
  const gated = (routes: Routes) => {
    const { client, calls } = fakeClient(routes);
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let first = true;
    client.interceptors.request.use(async (config) => {
      if (config.method === 'post' && first) {
        first = false;
        await gate;
      }
      return config;
    });
    return { client, calls, release: () => release() };
  };

  it('bindet den Text beim Scan, auch wenn die Warteschlange den Scan erst später abarbeitet', async () => {
    const { client, calls, release } = gated({ 'POST /api/inventory/books/loans/return': { data: { loan: loan('l1', 'MB-0001', 'Mathe 7', { status: 'returned' }) } } });
    render(<LoanReturnSection apiClient={client} />);
    const damageField = screen.getByLabelText('Schaden zum nächsten Buch (optional)');

    await userEvent.type(screen.getByLabelText('Nummer des Buchs'), 'MB-0001{Enter}');
    await userEvent.type(damageField, 'Einband gerissen');
    await userEvent.type(screen.getByLabelText('Nummer des Buchs'), 'MB-0002{Enter}');
    expect(damageField).toHaveValue('');
    await userEvent.type(damageField, 'Fleck');
    release();

    await waitFor(() => expect(posts(calls, '/api/inventory/books/loans/return')).toHaveLength(2));
    expect(posts(calls, '/api/inventory/books/loans/return').map((c) => c.data)).toEqual([{ number: 'MB-0001' }, { number: 'MB-0002', damage: 'Einband gerissen' }]);
    expect(damageField).toHaveValue('Fleck');
  });

  it('überschreibt nach einem Fehler keinen Text, der inzwischen für das nächste Buch getippt wurde', async () => {
    const { client, release } = gated({ 'POST /api/inventory/books/loans/return': failure(409, 'copy_not_lent', 'x') });
    render(<LoanReturnSection apiClient={client} />);
    const damageField = screen.getByLabelText('Schaden zum nächsten Buch (optional)');

    await userEvent.type(damageField, 'Alt');
    await userEvent.type(screen.getByLabelText('Nummer des Buchs'), 'MB-0001{Enter}');
    await userEvent.type(damageField, 'Neu');
    release();

    expect(await screen.findByRole('alert')).toHaveTextContent('MB-0001: Das Exemplar ist nicht ausgeliehen.');
    expect(damageField).toHaveValue('Neu');
  });
});

describe('Offene Bücher je Klasse, je Schüler/in', () => {
  const l1 = loan('l1', 'MB-0001', 'Mathe 7');
  const routes = (): Routes => ({
    'GET /api/inventory/books/classes': { data: { classes: [{ ...CLASS, open_loans: 1 }], without_class: 2 } },
    'GET /api/inventory/books/classes/c1/students': { data: roster([{ ...ANNA, open_loans: [l1] }, { ...BEN, open_loans: [] }]) },
    'GET /api/inventory/books/students/s1/loans': { data: { student: ANNA, class: CLASS, loans: [l1, loan('l0', 'MB-0003', 'Deutsch 7', { status: 'returned', ended_on: '2026-11-01', damages: [{ id: 'd1', description: 'Einband gerissen', reported_on: '2026-11-01', status: 'open' }] })] } },
    'GET /api/inventory/books/loans': { data: { loans: [loan('l9', 'MB-0009', 'Kunst 7', { class: null })], page: 1, per_page: 25, total: 1 } }
  });

  it('listet die Klassen mit offenen Büchern, je Klasse die Schüler/innen und öffnet die Historie einer Schüler/in', async () => {
    const { client } = fakeClient(routes());
    render(<OpenLoansSection apiClient={client} canManage={false} />);

    const table = await screen.findByRole('table', { name: 'Klassen mit offenen Büchern' });
    expect(within(table).getByText('7a')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Klasse öffnen: 7a' }));
    expect(await screen.findByRole('heading', { name: /Anna Müller/ })).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Offene Bücher von Anna Müller' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Ben Schulz/ })).toHaveTextContent('keine offenen Bücher');
    // Die Klassenleitung (ohne Verwaltung) sieht keinen „Verloren“-Knopf.
    expect(screen.queryByRole('button', { name: /Als verloren melden/ })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Ausleihhistorie: Anna Müller' }));
    const history = await screen.findByRole('table', { name: 'Ausleihen von Anna Müller' });
    expect(within(history).getByText('zurückgegeben')).toBeInTheDocument();
    expect(within(history).getByText('Einband gerissen')).toBeInTheDocument();
  });

  it('zeigt den Verantwortlichen die Schüler/innen ohne Klasse und lässt ein Buch nach Bestätigung als verloren melden', async () => {
    const { client, calls } = fakeClient({
      ...routes(),
      'POST /api/inventory/books/loans/l1/lost': { data: { loan: { ...l1, status: 'lost' } } }
    });
    render(<OpenLoansSection apiClient={client} canManage />);

    await screen.findByRole('table', { name: 'Klassen mit offenen Büchern' });
    expect(screen.getByText(/2 Bücher von Schüler\/innen, die heute in keiner Klasse sind/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Anzeigen' }));
    expect(await screen.findByRole('table', { name: 'Offene Bücher ohne Klasse' })).toBeInTheDocument();
    expect(calls.find((c) => c.url === '/api/inventory/books/loans')?.params).toMatchObject({ without_class: '1', status: 'open' });

    await userEvent.click(screen.getByRole('button', { name: 'Zurück zu den Klassen' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Klasse öffnen: 7a' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Als verloren melden: Mathe 7 MB-0001' }));
    expect(posts(calls, '/api/inventory/books/loans/l1/lost')).toHaveLength(0);
    await userEvent.click(screen.getByRole('button', { name: 'Als verloren melden' }));

    expect(await screen.findByText('Mathe 7 (MB-0001) ist als verloren gemeldet und ausgetragen.')).toBeInTheDocument();
    expect(posts(calls, '/api/inventory/books/loans/l1/lost')).toHaveLength(1);
  });

  it('meldet eine nicht mehr sichtbare Klasse als Fehler', async () => {
    const { client } = fakeClient({
      'GET /api/inventory/books/classes': { data: { classes: [{ ...CLASS, open_loans: 0 }], without_class: null } },
      'GET /api/inventory/books/classes/c1/students': failure(404, 'class_not_found', 'x')
    });
    render(<OpenLoansSection apiClient={client} canManage={false} />);

    await userEvent.click(await screen.findByRole('button', { name: 'Klasse öffnen: 7a' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Die Klasse konnte nicht geladen werden.');
  });
});

describe('Abschnitte im Portal', () => {
  const page = (areas: Array<ReturnType<typeof area>>, hasOpenBooks: boolean, extra: Routes = {}) => {
    const { client } = fakeClient({ 'GET /api/inventory/areas': { data: { areas, has_open_books: hasOpenBooks } }, 'GET /api/inventory/items': { data: { items: [], page: 1, per_page: 25, total: 0 } }, ...extra });
    render(<InventoryPage apiClient={client} canManage={false} canView />);
  };

  it('zeigt Ausgabe, Rückgabe und Offene Bücher den Verantwortlichen der Bücherverwaltung', async () => {
    page([mine('b1', 'Bücherverwaltung', { kind: 'books' })], true);

    const nav = await screen.findByRole('navigation', { name: 'Inventar-Abschnitte' });
    for (const name of ['Ausgabe', 'Rückgabe', 'Offene Bücher']) expect(within(nav).getByRole('button', { name })).toBeInTheDocument();
  });

  it('zeigt der Klassenleitung (ohne Verantwortung) nur Offene Bücher', async () => {
    page([viewOnly('b1', 'Bücherverwaltung')], false);
    const nav = await screen.findByRole('navigation', { name: 'Inventar-Abschnitte' });
    expect(within(nav).queryByRole('button', { name: 'Ausgabe' })).not.toBeInTheDocument();
    expect(within(nav).queryByRole('button', { name: 'Rückgabe' })).not.toBeInTheDocument();
    // Ohne Verantwortung für die Bücherverwaltung und ohne Klasse meldet die API keine offenen Bücher.
    expect(within(nav).queryByRole('button', { name: 'Offene Bücher' })).not.toBeInTheDocument();
  });

  it('zeigt eine Klassenleitung mit sichtbarer Bücherverwaltung ohne Verantwortung nur Offene Bücher', async () => {
    page([area('b1', 'Bücherverwaltung', { kind: 'books', access: { view: true, withdraw: false, manage_content: false } })], true);

    const nav = await screen.findByRole('navigation', { name: 'Inventar-Abschnitte' });
    expect(within(nav).getByRole('button', { name: 'Offene Bücher' })).toBeInTheDocument();
    expect(within(nav).queryByRole('button', { name: 'Ausgabe' })).not.toBeInTheDocument();
  });

  it('zeigt der Klassenleitung ohne Sicht auf irgendeinen Bereich trotzdem die Offenen Bücher, und sonst nichts', async () => {
    page([], true, { 'GET /api/inventory/books/classes': { data: { classes: [{ ...CLASS, open_loans: 1 }], without_class: null } } });

    const nav = await screen.findByRole('navigation', { name: 'Inventar-Abschnitte' });
    expect(within(nav).getAllByRole('button').map((b) => b.textContent)).toEqual(['Offene Bücher']);
    expect(await screen.findByRole('table', { name: 'Klassen mit offenen Büchern' })).toBeInTheDocument();
    expect(screen.queryByText(/Sie sehen derzeit keinen Inventarbereich/)).not.toBeInTheDocument();
  });

  it('gibt einem Konto ohne Bereich, ohne Verantwortung und ohne Klasse keinen Abschnitt, nur den Hinweis', async () => {
    page([], false);

    expect(await screen.findByText(/Sie sehen derzeit keinen Inventarbereich/)).toBeInTheDocument();
    expect(within(screen.getByRole('navigation', { name: 'Inventar-Abschnitte' })).queryAllByRole('button')).toHaveLength(0);
  });
});

describe('Ausleihhistorie eines Exemplars', () => {
  it('zeigt die Historie eines Exemplars in der Titelansicht der Verantwortlichen', async () => {
    const title = { id: 't1', title: 'Mathe 7', isbn: null, area: { id: 'b1', name: 'Bücherverwaltung', kind: 'books' }, copies: { total: 1, present: 1, discarded: 0 } };
    const copy = { id: 'i1', number: 'MB-0001', title: { id: 't1', title: 'Mathe 7', isbn: null }, description: null, area: title.area, location: null, status: 'present', discarded_on: null, discard_reason: null, origin: 'generated' };
    const { client } = fakeClient({
      'GET /api/inventory/books/titles/t1': { data: { title } },
      'GET /api/inventory/books/copies': { data: { copies: [copy], page: 1, per_page: 25, total: 1 } },
      'GET /api/inventory/books/copies/i1/loans': { data: { loans: [loan('l1', 'MB-0001', 'Mathe 7', { status: 'lost', ended_on: '2026-12-05' })] } }
    });
    render(<BookTitleDetail apiClient={client} titleId="t1" canManage onBack={() => undefined} />);

    await userEvent.click(await screen.findByRole('button', { name: 'Ausleihhistorie: MB-0001' }));

    const table = await screen.findByRole('table', { name: 'Ausleihen von MB-0001' });
    expect(within(table).getByText('Anna Müller')).toBeInTheDocument();
    expect(within(table).getByText('verloren')).toBeInTheDocument();
  });
});

describe('QR-Link zu einem Exemplar', () => {
  it('zeigt das Exemplar mit seinen Schäden wie ein Einzelstück', async () => {
    const books = mine('b1', 'Bücherverwaltung', { kind: 'books' });
    const copy = { id: 'i1', number: 'MB-0001', title: { id: 't1', title: 'Mathe 7', isbn: null }, description: null, area: { id: 'b1', name: 'Bücherverwaltung', kind: 'books' }, location: null, status: 'present', discarded_on: null, discard_reason: null, origin: 'generated' };
    const it1 = item('i1', 'MB-0001', 'Mathe 7', books);
    const { client } = fakeClient({
      'GET /api/inventory/lookup': { data: { number: 'MB-0001', kind: 'copy', copy } },
      'GET /api/inventory/items/i1/damages': { data: { damages: [damage('d1', it1, 'Einband gerissen')], page: 1, per_page: 25, total: 1 } }
    });
    render(<InventoryLinkView apiClient={client} areas={[books]} link={{ kind: 'item', key: 'MB-0001' }} onDone={() => undefined} />);

    expect(await screen.findByRole('heading', { name: 'MB-0001 Mathe 7' })).toBeInTheDocument();
    expect(await screen.findByText('Einband gerissen')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Schaden melden|Melden/ })).toBeInTheDocument();
  });
});

describe('describeLoanFailure', () => {
  it('nennt bei copy_on_loan die Meldung der API und sonst den Text des Codes', () => {
    const err = (code: string, error: string) => ({ response: { status: 409, data: { code, error } } });

    expect(describeLoanFailure(err('copy_on_loan', 'Das Exemplar ist noch an Ben Schulz (7a) ausgeliehen.'))).toBe('Das Exemplar ist noch an Ben Schulz (7a) ausgeliehen.');
    expect(describeLoanFailure(err('student_left', 'x'))).toMatch(/ausgetreten/);
    expect(describeLoanFailure(new Error('netz'), 'return')).toBe('Die Rückgabe ist fehlgeschlagen. Bitte versuchen Sie es erneut.');
  });
});
