import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import StudentDetail from './StudentDetail';
import { fakeClient, type FakeCall } from '../test/fakeHttp';

const anna = { id: 's1', first_name: 'Anna', last_name: 'Müller', birth_date: '2012-05-17' };

type Routes = Parameters<typeof fakeClient>[0];

/** Fake-API fuer eine Schueler/in: Umbenennen aendert den Stand wie die echte API. */
function setup({ canManage = true, duplicates = [] as string[], extra = {} }: { canManage?: boolean; duplicates?: string[]; extra?: Routes } = {}) {
  let current = { ...anna };
  const onBack = vi.fn();
  const onDeleted = vi.fn();
  const { client, calls } = fakeClient({
    'GET /api/students/s1': () => ({ data: { student: current, possible_duplicates: duplicates } }),
    'POST /api/students/s1/update': (call: FakeCall) => {
      current = { ...current, ...(call.data as object) };
      return { data: { student: current, possible_duplicates: [] } };
    },
    'POST /api/students/s1/delete': { data: { deleted: true, id: 's1' } },
    'GET /api/class-memberships': { data: { class_memberships: [] } },
    'GET /api/teaching-group-memberships': { data: { teaching_group_memberships: [] } },
    ...extra
  });
  render(<StudentDetail apiClient={client} studentId="s1" canManage={canManage} onBack={onBack} onDeleted={onDeleted} />);
  return { calls, onBack, onDeleted, writes: () => calls.filter((c) => c.method !== 'GET'), reads: () => calls.filter((c) => c.method === 'GET') };
}

describe('Schueler/in: Detail', () => {
  it('zeigt Name und Geburtsdatum', async () => {
    setup();

    expect(await screen.findByRole('heading', { level: 1, name: 'Anna Müller' })).toBeInTheDocument();
    expect(screen.getByText('17.05.2012')).toBeInTheDocument();
  });

  it('zeigt ohne Geburtsdatum einen Strich', async () => {
    const { client } = fakeClient({ 'GET /api/students/s1': { data: { student: { ...anna, birth_date: null }, possible_duplicates: [] } } });
    render(<StudentDetail apiClient={client} studentId="s1" canManage={false} onBack={() => undefined} onDeleted={() => undefined} />);

    await screen.findByRole('heading', { level: 1, name: 'Anna Müller' });
    expect(screen.getByText('–')).toBeInTheDocument();
  });

  it('weist auf moegliche Dubletten hin, ohne etwas zu sperren', async () => {
    setup({ duplicates: ['s2', 's3'] });

    expect(await screen.findByText(/2 weitere Schüler\/innen mit gleichem Namen und Geburtsdatum/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Löschen' })).toBeEnabled();
  });

  it('zeigt keinen Hinweis ohne Dubletten', async () => {
    setup();

    await screen.findByRole('heading', { level: 1, name: 'Anna Müller' });
    expect(screen.queryByText(/gleichem Namen/)).not.toBeInTheDocument();
  });

  it('geht mit „Zurück“ zur Liste', async () => {
    const { onBack } = setup();

    await userEvent.click(await screen.findByRole('button', { name: 'Zurück zu den Schüler/innen' }));

    expect(onBack).toHaveBeenCalled();
  });

  it('zeigt bei einem Ladefehler eine Meldung und laedt auf Wunsch erneut', async () => {
    let attempts = 0;
    const { client } = fakeClient({
      'GET /api/students/s1': () => (++attempts === 1 ? { status: 500 } : { data: { student: anna, possible_duplicates: [] } })
    });
    render(<StudentDetail apiClient={client} studentId="s1" canManage={false} onBack={() => undefined} onDeleted={() => undefined} />);

    expect(await screen.findByRole('alert')).toHaveTextContent('konnte nicht geladen werden');
    await userEvent.click(screen.getByRole('button', { name: 'Erneut laden' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Anna Müller' })).toBeInTheDocument();
  });

  it('sagt bei 404, dass es die Schueler/in nicht mehr gibt', async () => {
    const { client } = fakeClient({ 'GET /api/students/s1': { status: 404, data: { error: 'x', code: 'student_not_found' } } });
    render(<StudentDetail apiClient={client} studentId="s1" canManage onBack={() => undefined} onDeleted={() => undefined} />);

    expect(await screen.findByRole('alert')).toHaveTextContent('gibt es nicht mehr');
  });

  it('bietet ohne das Recht Schueler/innen verwalten weder Namensaenderung noch Loeschen', async () => {
    setup({ canManage: false });

    await screen.findByRole('heading', { level: 1, name: 'Anna Müller' });
    expect(screen.queryByRole('form', { name: 'Name ändern' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Löschen' })).not.toBeInTheDocument();
  });
});

describe('Schueler/in: Name aendern', () => {
  const form = async () => within(await screen.findByRole('form', { name: 'Name ändern' }));

  it('zeigt die aktuellen Namen und sperrt Speichern ohne Aenderung', async () => {
    setup();
    const f = await form();

    expect(f.getByLabelText('Vorname')).toHaveValue('Anna');
    expect(f.getByLabelText('Nachname')).toHaveValue('Müller');
    expect(f.getByRole('button', { name: 'Speichern' })).toBeDisabled();
  });

  it('speichert beide Namen ohne Geburtsdatum, meldet es und zeigt den neuen Namen', async () => {
    const { writes } = setup();
    const f = await form();

    await userEvent.clear(f.getByLabelText('Nachname'));
    await userEvent.type(f.getByLabelText('Nachname'), '  Meier ');
    await userEvent.click(f.getByRole('button', { name: 'Speichern' }));

    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({ method: 'POST', url: '/api/students/s1/update', data: { first_name: 'Anna', last_name: 'Meier' } });
    expect(Object.keys(writes()[0].data as object).sort()).toEqual(['first_name', 'last_name']);
    expect(await screen.findByRole('status')).toHaveTextContent('Name gespeichert.');
    expect(await screen.findByRole('heading', { level: 1, name: 'Anna Meier' })).toBeInTheDocument();
  });

  it('warnt vor dem Abschicken bei einem leeren Namen', async () => {
    const { writes } = setup();
    const f = await form();

    await userEvent.clear(f.getByLabelText('Vorname'));

    expect(f.getByRole('alert')).toHaveTextContent(/Vorname/);
    expect(f.getByRole('button', { name: 'Speichern' })).toBeDisabled();
    expect(writes()).toHaveLength(0);
  });

  it('uebersetzt eine Ablehnung und laedt neu', async () => {
    const { reads } = setup({ extra: { 'POST /api/students/s1/update': { status: 404, data: { error: 'x', code: 'student_not_found' } } } });
    const f = await form();

    await userEvent.type(f.getByLabelText('Nachname'), 'x');
    await userEvent.click(f.getByRole('button', { name: 'Speichern' }));

    expect(await screen.findAllByRole('alert')).not.toHaveLength(0);
    await waitFor(() => expect(reads().filter((c) => c.url === '/api/students/s1').length).toBeGreaterThan(1));
  });
});

describe('Schueler/in: Loeschen', () => {
  it('fragt vor dem Loeschen nach und tut bei Abbrechen nichts', async () => {
    const { writes } = setup();

    await userEvent.click(await screen.findByRole('button', { name: 'Löschen' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Anna Müller');
    expect(dialog).toHaveTextContent('endgültig');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Abbrechen' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(writes()).toHaveLength(0);
  });

  it('loescht nach der Bestaetigung und meldet es der Seite', async () => {
    const { writes, onDeleted } = setup();

    await userEvent.click(await screen.findByRole('button', { name: 'Löschen' }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Löschen' }));

    await waitFor(() => expect(onDeleted).toHaveBeenCalledWith('Schüler/in Anna Müller gelöscht.'));
    expect(writes()).toHaveLength(1);
    expect(writes()[0]).toMatchObject({ method: 'POST', url: '/api/students/s1/delete' });
  });

  it('weist eine Schueler/in mit Mitgliedschaft ab und bleibt im Detail', async () => {
    const { onDeleted } = setup({ extra: { 'POST /api/students/s1/delete': { status: 409, data: { error: 'x', code: 'student_linked' } } } });

    await userEvent.click(await screen.findByRole('button', { name: 'Löschen' }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Löschen' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/Mitgliedschaft.*nicht gelöscht/s);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(onDeleted).not.toHaveBeenCalled();
  });
});

describe('Schueler/in: Hinweis auf offene Buecher beim Austritt (Ticket #89)', () => {
  const warning = { code: 'books_open', message: 'Die Schüler/in hat noch 2 Bücher ausgeliehen. Der Austritt beendet die Ausleihe nicht.', count: 2 };

  it('nennt im Austrittsdialog nur die Zahl und blockiert den Austritt nicht', async () => {
    const { writes } = setup({ extra: { 'GET /api/students/s1/leave-warnings': { data: { warnings: [warning] } }, 'POST /api/students/s1/leave': { data: {} } } });

    expect(await screen.findByRole('list', { name: 'Hinweise zum Austritt' })).toHaveTextContent('noch 2 Bücher ausgeliehen');
    await userEvent.click(screen.getByRole('button', { name: 'Austritt speichern' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('noch 2 Bücher ausgeliehen');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Austritt speichern' }));

    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({ method: 'POST', url: '/api/students/s1/leave' });
  });

  it('verhält sich ohne Hinweis (Modul aus, Abfrage scheitert) wie bisher', async () => {
    setup({ extra: { 'GET /api/students/s1/leave-warnings': { data: { warnings: [] } } } });

    await userEvent.click(await screen.findByRole('button', { name: 'Austritt speichern' }));

    expect(screen.queryByRole('list', { name: 'Hinweise zum Austritt' })).not.toBeInTheDocument();
    expect(await screen.findByRole('dialog')).not.toHaveTextContent('Bücher');
  });

  it('fragt ohne students.manage keine Hinweise ab', async () => {
    const { reads } = setup({ canManage: false });

    await screen.findByRole('heading', { level: 1, name: 'Anna Müller' });
    expect(reads().some((c) => c.url.endsWith('/leave-warnings'))).toBe(false);
  });
});
