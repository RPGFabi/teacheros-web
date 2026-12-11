import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import StudentsPage from './StudentsPage';
import { PER_PAGE } from './students';
import { fakeClient, type FakeCall } from '../test/fakeHttp';

const student = (id: string, first: string, last: string, birth: string | null = null, status: 'active' | 'left' = 'active') => ({ id, first_name: first, last_name: last, birth_date: birth, status });

const ALL = [student('s1', 'Anna', 'Müller', '2012-05-17'), student('s2', 'Ben', 'Müller'), student('s3', 'Cem', 'Zander', '2011-01-02')];

type Routes = Parameters<typeof fakeClient>[0];

/** Fake-API: Liste mit Suche und Seiten wie die echte (Reihenfolge wie gegeben); Anlegen haengt an. */
function setup({ canManage = true, initial = ALL, extra = {} }: { canManage?: boolean; initial?: ReturnType<typeof student>[]; extra?: Routes } = {}) {
  let students = [...initial];
  const { client, calls } = fakeClient({
    'GET /api/students': (call: FakeCall) => {
      const q = String(call.params?.q ?? '').toLowerCase();
      const per = Number(call.params?.per_page);
      const page = Number(call.params?.page);
      const status = String(call.params?.status ?? 'active');
      const hits = students.filter((s) => `${s.first_name} ${s.last_name}`.toLowerCase().includes(q) && (status === 'all' || s.status === status));
      return { data: { students: hits.slice((page - 1) * per, page * per), page, per_page: per, total: hits.length } };
    },
    'POST /api/students': (call: FakeCall) => {
      const body = call.data as { first_name: string; last_name: string; birth_date?: string };
      const created = student('s-new', body.first_name, body.last_name, body.birth_date ?? null);
      students = [...students, created];
      return { status: 201, data: { student: created, possible_duplicates: [] } };
    },
    ...extra
  });
  render(<StudentsPage apiClient={client} canManage={canManage} />);
  return { calls, writes: () => calls.filter((c) => c.method !== 'GET'), reads: () => calls.filter((c) => c.method === 'GET' && c.url === '/api/students') };
}

const lastNames = () => screen.getAllByRole('rowheader').map((h) => h.textContent);

describe('Schueler/innen: Status-Filter', () => {
  it('zeigt standardmaessig die aktiven, auf Wunsch die ausgetretenen oder alle, mit Status je Zeile', async () => {
    const { reads } = setup({ initial: [...ALL, student('s4', 'Dora', 'Klein', null, 'left')] });

    expect(await screen.findByRole('rowheader', { name: 'Zander' })).toBeInTheDocument();
    expect(screen.queryByRole('rowheader', { name: 'Klein' })).not.toBeInTheDocument();
    expect(within(screen.getByRole('rowheader', { name: 'Zander' }).closest('tr')!).getByText('aktiv')).toBeInTheDocument();

    await userEvent.selectOptions(screen.getByLabelText('Status'), 'left');
    const row = (await screen.findByRole('rowheader', { name: 'Klein' })).closest('tr')!;
    expect(within(row).getByText('ausgetreten')).toBeInTheDocument();
    expect(lastNames()).toEqual(['Klein']);
    expect(reads().at(-1)?.params).toEqual({ status: 'left', page: 1, per_page: PER_PAGE });

    await userEvent.selectOptions(screen.getByLabelText('Status'), 'all');
    await waitFor(() => expect(lastNames()).toEqual(['Müller', 'Müller', 'Zander', 'Klein']));
  });

  it('setzt mit der Suche auch den Filter zurueck', async () => {
    const { reads } = setup({ initial: [...ALL, student('s4', 'Dora', 'Klein', null, 'left')] });
    await screen.findByRole('rowheader', { name: 'Zander' });
    await userEvent.selectOptions(screen.getByLabelText('Status'), 'left');
    await screen.findByRole('rowheader', { name: 'Klein' });

    await userEvent.click(screen.getByRole('button', { name: 'Zurücksetzen' }));

    await screen.findByRole('rowheader', { name: 'Zander' });
    expect(screen.getByLabelText('Status')).toHaveValue('active');
    expect(reads().at(-1)?.params).toEqual({ status: 'active', page: 1, per_page: PER_PAGE });
  });

  it('sagt, wenn es keine ausgetretenen gibt', async () => {
    setup();

    await screen.findByRole('rowheader', { name: 'Zander' });
    await userEvent.selectOptions(screen.getByLabelText('Status'), 'left');

    expect(await screen.findByText('Es gibt keine ausgetretenen Schüler/innen.')).toBeInTheDocument();
  });
});

describe('Schueler/innen: Liste', () => {
  it('zeigt einen Ladehinweis und listet die Schueler/innen in der Reihenfolge der API', async () => {
    setup();

    expect(screen.getByRole('heading', { level: 1, name: 'Schüler/innen' })).toBeInTheDocument();
    expect(screen.getByText('Schüler/innen werden geladen …')).toBeInTheDocument();

    const row = (await screen.findByRole('rowheader', { name: 'Zander' })).closest('tr')!;
    expect(within(row).getByText('Cem')).toHaveAttribute('data-label', 'Vorname');
    expect(within(row).getByText('02.01.2011')).toHaveAttribute('data-label', 'Geburtsdatum');
    expect(lastNames()).toEqual(['Müller', 'Müller', 'Zander']);
    expect(screen.getByText('3 Schüler/innen')).toBeInTheDocument();
  });

  it('zeigt ohne Geburtsdatum einen Strich', async () => {
    setup();

    const row = (await screen.findByText('Ben')).closest('tr')!;
    expect(within(row).getByText('–')).toBeInTheDocument();
  });

  it('sagt, wenn es noch keine Schueler/innen gibt', async () => {
    setup({ initial: [] });

    expect(await screen.findByText('Es gibt keine aktiven Schüler/innen.')).toBeInTheDocument();
  });

  it('zeigt bei einem Ladefehler eine Meldung und laedt auf Wunsch erneut', async () => {
    let attempts = 0;
    const { client } = fakeClient({
      'GET /api/students': () => (++attempts === 1 ? { status: 500 } : { data: { students: [ALL[0]], page: 1, per_page: PER_PAGE, total: 1 } })
    });
    render(<StudentsPage apiClient={client} canManage={false} />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Die Schüler/innen konnten nicht geladen werden');
    await userEvent.click(screen.getByRole('button', { name: 'Erneut laden' }));

    expect(await screen.findByRole('rowheader', { name: 'Müller' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('zeigt ohne das Recht Schueler/innen verwalten kein Anlegen-Formular', async () => {
    setup({ canManage: false });

    await screen.findByRole('rowheader', { name: 'Zander' });
    expect(screen.queryByRole('form', { name: 'Schüler/in anlegen' })).not.toBeInTheDocument();
  });
});

describe('Schueler/innen: Suche', () => {
  it('fragt die erste Seite ohne Suchtext an', async () => {
    const { reads } = setup();
    await screen.findByRole('rowheader', { name: 'Zander' });

    expect(reads()[0].params).toEqual({ status: 'active', page: 1, per_page: PER_PAGE });
  });

  it('sucht nach dem Namen, meldet, wenn nichts passt, und setzt die Suche zurueck', async () => {
    const { reads } = setup();
    await screen.findByRole('rowheader', { name: 'Zander' });

    await userEvent.type(screen.getByLabelText('Namenssuche'), '  zand ');
    await userEvent.click(screen.getByRole('button', { name: 'Suchen' }));

    await waitFor(() => expect(lastNames()).toEqual(['Zander']));
    expect(reads().at(-1)?.params).toEqual({ q: 'zand', status: 'active', page: 1, per_page: PER_PAGE });

    await userEvent.clear(screen.getByLabelText('Namenssuche'));
    await userEvent.type(screen.getByLabelText('Namenssuche'), 'nichtda');
    await userEvent.click(screen.getByRole('button', { name: 'Suchen' }));
    expect(await screen.findByText('Keine Schüler/innen gefunden.')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Zurücksetzen' }));

    await waitFor(() => expect(lastNames()).toHaveLength(3));
    expect(reads().at(-1)?.params).toEqual({ status: 'active', page: 1, per_page: PER_PAGE });
    expect(screen.getByLabelText('Namenssuche')).toHaveValue('');
  });
});

describe('Schueler/innen: Seiten', () => {
  const many = Array.from({ length: PER_PAGE * 2 + 5 }, (_, i) => student(`m${i}`, 'Max', `N${String(i).padStart(3, '0')}`));

  it('zeigt bei einer einzigen Seite keine Blaetterknoepfe', async () => {
    setup();
    await screen.findByRole('rowheader', { name: 'Zander' });

    expect(screen.queryByRole('button', { name: 'Nächste Seite' })).not.toBeInTheDocument();
  });

  it('blaettert vor und zurueck, nennt die Seite und sperrt die Knoepfe an den Enden', async () => {
    const { reads } = setup({ initial: many });
    await screen.findByRole('rowheader', { name: 'N000' });

    expect(screen.getByText(`Seite 1 von 3 (${many.length} Schüler/innen)`)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Vorherige Seite' })).toBeDisabled();

    await userEvent.click(screen.getByRole('button', { name: 'Nächste Seite' }));
    await screen.findByRole('rowheader', { name: `N${String(PER_PAGE).padStart(3, '0')}` });
    expect(reads().at(-1)?.params).toEqual({ status: 'active', page: 2, per_page: PER_PAGE });
    expect(screen.getByText(`Seite 2 von 3 (${many.length} Schüler/innen)`)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Nächste Seite' }));
    await screen.findByRole('rowheader', { name: `N${String(PER_PAGE * 2).padStart(3, '0')}` });
    expect(screen.getByRole('button', { name: 'Nächste Seite' })).toBeDisabled();

    await userEvent.click(screen.getByRole('button', { name: 'Vorherige Seite' }));
    await screen.findByRole('rowheader', { name: `N${String(PER_PAGE).padStart(3, '0')}` });
    expect(reads().at(-1)?.params).toEqual({ status: 'active', page: 2, per_page: PER_PAGE });
  });

  it('beginnt bei einer neuen Suche wieder auf Seite 1', async () => {
    const { reads } = setup({ initial: many });
    await screen.findByRole('rowheader', { name: 'N000' });
    await userEvent.click(screen.getByRole('button', { name: 'Nächste Seite' }));
    await screen.findByText(/Seite 2 von 3/);

    await userEvent.type(screen.getByLabelText('Namenssuche'), 'max');
    await userEvent.click(screen.getByRole('button', { name: 'Suchen' }));

    await waitFor(() => expect(reads().at(-1)?.params).toEqual({ q: 'max', status: 'active', page: 1, per_page: PER_PAGE }));
  });
});

describe('Schueler/innen: Anlegen', () => {
  const fill = async (first: string, last: string, birth?: string) => {
    const form = screen.getByRole('form', { name: 'Schüler/in anlegen' });
    await userEvent.type(within(form).getByLabelText('Vorname'), first);
    await userEvent.type(within(form).getByLabelText('Nachname'), last);
    if (birth !== undefined) {
      await userEvent.type(within(form).getByLabelText(/Geburtsdatum/), birth);
    }
    return form;
  };

  it('sperrt Anlegen, solange ein Name fehlt, und warnt bei zu langen Namen', async () => {
    const { writes } = setup();
    await screen.findByRole('rowheader', { name: 'Zander' });
    const form = screen.getByRole('form', { name: 'Schüler/in anlegen' });
    expect(within(form).getByRole('button', { name: 'Anlegen' })).toBeDisabled();

    await fill('Dora', 'x'.repeat(61));

    expect(within(form).getByRole('alert')).toHaveTextContent(/Nachname.*60/);
    expect(within(form).getByRole('button', { name: 'Anlegen' })).toBeDisabled();
    expect(writes()).toHaveLength(0);
  });

  it('warnt bei einem Geburtsdatum in der Zukunft', async () => {
    setup();
    await screen.findByRole('rowheader', { name: 'Zander' });

    const form = await fill('Dora', 'Klein', '2999-01-01');

    expect(within(form).getByRole('alert')).toHaveTextContent(/Zukunft/);
    expect(within(form).getByRole('button', { name: 'Anlegen' })).toBeDisabled();
  });

  it('legt mit Namen und Geburtsdatum an, meldet es, laedt neu und leert die Felder', async () => {
    const { writes } = setup();
    await screen.findByRole('rowheader', { name: 'Zander' });

    const form = await fill('  Dora ', ' Klein ', '2012-03-04');
    await userEvent.click(within(form).getByRole('button', { name: 'Anlegen' }));

    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({ method: 'POST', url: '/api/students', data: { first_name: 'Dora', last_name: 'Klein', birth_date: '2012-03-04' } });
    expect(await screen.findByRole('status')).toHaveTextContent('Schüler/in Dora Klein angelegt.');
    expect(await screen.findByRole('rowheader', { name: 'Klein' })).toBeInTheDocument();
    expect(within(form).getByLabelText('Vorname')).toHaveValue('');
    expect(within(form).getByLabelText('Nachname')).toHaveValue('');
  });

  it('schickt ohne Geburtsdatum keines mit', async () => {
    const { writes } = setup();
    await screen.findByRole('rowheader', { name: 'Zander' });

    const form = await fill('Dora', 'Klein');
    await userEvent.click(within(form).getByRole('button', { name: 'Anlegen' }));

    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(Object.keys(writes()[0].data as object).sort()).toEqual(['first_name', 'last_name']);
  });

  it('weist nach dem Anlegen auf eine moegliche Dublette hin', async () => {
    setup({
      extra: {
        'POST /api/students': { status: 201, data: { student: student('s-new', 'Anna', 'Müller', '2012-05-17'), possible_duplicates: ['s1'] } }
      }
    });
    await screen.findByRole('rowheader', { name: 'Zander' });

    const form = await fill('Anna', 'Müller', '2012-05-17');
    await userEvent.click(within(form).getByRole('button', { name: 'Anlegen' }));

    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent('Schüler/in Anna Müller angelegt.');
    expect(status).toHaveTextContent(/Hinweis.*gleichem Namen und Geburtsdatum/);
  });

  it('uebersetzt eine Ablehnung, behaelt die Eingaben und laedt neu', async () => {
    const { reads } = setup({ extra: { 'POST /api/students': { status: 403, data: { error: 'x', code: 'forbidden' } } } });
    await screen.findByRole('rowheader', { name: 'Zander' });

    const form = await fill('Dora', 'Klein');
    await userEvent.click(within(form).getByRole('button', { name: 'Anlegen' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Schüler/innen verwalten');
    expect(within(form).getByLabelText('Vorname')).toHaveValue('Dora');
    await waitFor(() => expect(reads()).toHaveLength(2));
  });
});

describe('Schueler/innen: Detail', () => {
  it('oeffnet das Detail, geht zurueck zur Liste und zeigt nach dem Loeschen die Meldung', async () => {
    let students = [...ALL];
    const { client } = fakeClient({
      'GET /api/students': () => ({ data: { students, page: 1, per_page: PER_PAGE, total: students.length } }),
      'GET /api/students/s3': () => ({ data: { student: ALL[2], possible_duplicates: [] } }),
      'POST /api/students/s3/delete': () => {
        students = students.filter((s) => s.id !== 's3');
        return { data: { deleted: true, id: 's3' } };
      }
    });
    render(<StudentsPage apiClient={client} canManage />);

    await userEvent.click(await screen.findByRole('button', { name: 'Details: Cem Zander' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Cem Zander' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Zurück zu den Schüler/innen' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Schüler/innen' })).toBeInTheDocument();

    await userEvent.click(await screen.findByRole('button', { name: 'Details: Cem Zander' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Löschen' }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Löschen' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Schüler/in Cem Zander gelöscht.');
    await waitFor(() => expect(lastNames()).toEqual(['Müller', 'Müller']));
  });

  it('laedt die Liste beim Zurueckgehen neu, damit eine Namensaenderung dort erscheint', async () => {
    let students = [...ALL];
    const { client } = fakeClient({
      'GET /api/students': () => ({ data: { students, page: 1, per_page: PER_PAGE, total: students.length } }),
      'GET /api/students/s3': () => ({ data: { student: students.find((s) => s.id === 's3'), possible_duplicates: [] } }),
      'POST /api/students/s3/update': (call: FakeCall) => {
        const body = call.data as { first_name: string; last_name: string };
        students = [...students.filter((s) => s.id !== 's3'), student('s3', body.first_name, body.last_name, '2011-01-02')].sort((a, b) => a.last_name.localeCompare(b.last_name));
        return { data: { student: students.find((s) => s.id === 's3'), possible_duplicates: [] } };
      }
    });
    render(<StudentsPage apiClient={client} canManage />);

    await userEvent.click(await screen.findByRole('button', { name: 'Details: Cem Zander' }));
    const nachname = await screen.findByLabelText('Nachname');
    await userEvent.clear(nachname);
    await userEvent.type(nachname, 'Adler');
    await userEvent.click(screen.getByRole('button', { name: 'Speichern' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Cem Adler' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Zurück zu den Schüler/innen' }));

    await waitFor(() => expect(lastNames()).toEqual(['Adler', 'Müller', 'Müller']));
  });
});

describe('Schueler/innen: CSV-Import', () => {
  it('oeffnet den Import nur mit Verwaltungsrecht und laedt die Liste beim Zurueckgehen neu', async () => {
    const { reads } = setup();
    await screen.findByRole('rowheader', { name: 'Zander' });
    await userEvent.click(screen.getByRole('button', { name: 'Aus CSV importieren' }));
    expect(screen.getByRole('heading', { level: 1, name: 'Schüler/innen importieren' })).toBeInTheDocument();
    const before = reads().length;

    await userEvent.click(screen.getByRole('button', { name: 'Zurück zur Liste' }));
    await screen.findByRole('rowheader', { name: 'Zander' });
    await waitFor(() => expect(reads().length).toBe(before + 1));
  });

  it('bietet den Import ohne Verwaltungsrecht nicht an', async () => {
    setup({ canManage: false });
    await screen.findByRole('rowheader', { name: 'Zander' });
    expect(screen.queryByRole('button', { name: 'Aus CSV importieren' })).not.toBeInTheDocument();
  });
});
