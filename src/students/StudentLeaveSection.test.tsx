import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import StudentDetail from './StudentDetail';
import { candidateLabel, leaveState, type StudentLeave } from './students';
import { fakeClient, type FakeCall } from '../test/fakeHttp';

const TODAY = '2026-11-21';
const anna = { id: 's1', first_name: 'Anna', last_name: 'Müller', birth_date: null };

type Routes = Parameters<typeof fakeClient>[0];

/** Fake-API fuer Austritt, Ruecknahme und Rueckkehr: aendert die Austritte und den Status wie die echte API (heute = TODAY). */
function setup({ leaves: initial = [] as StudentLeave[], canManage = true, extra = {} as Routes } = {}) {
  let leaves = [...initial];
  const status = () => (leaves.some((l) => l.last_day < TODAY && (l.returns_on === null || l.returns_on > TODAY)) ? 'left' : 'active');
  const result = () => ({ data: { student: { ...anna, status: status() }, possible_duplicates: [], leaves } });
  const { client, calls } = fakeClient({
    'GET /api/students/s1': result,
    'POST /api/students/s1/leave': (call: FakeCall) => {
      leaves = [...leaves, { id: `l${leaves.length + 1}`, last_day: (call.data as { last_day: string }).last_day, returns_on: null }];
      return result();
    },
    'POST /api/students/s1/withdraw-leave': () => {
      leaves = leaves.filter((l) => l.returns_on !== null);
      return result();
    },
    'POST /api/students/s1/return': (call: FakeCall) => {
      leaves = leaves.map((l) => (l.returns_on === null ? { ...l, returns_on: (call.data as { returns_on: string }).returns_on } : l));
      return result();
    },
    'GET /api/class-memberships': { data: { class_memberships: [] } },
    ...extra
  });
  render(<StudentDetail apiClient={client} studentId="s1" canManage={canManage} today={TODAY} onBack={() => undefined} onDeleted={() => undefined} />);
  return { calls, writes: () => calls.filter((c) => c.method !== 'GET'), memberships: () => calls.filter((c) => c.url === '/api/class-memberships') };
}

const section = async () => within((await screen.findByRole('heading', { name: 'Status und Austritt' })).closest('section, div')!);

describe('leaveState', () => {
  it('unterscheidet keinen, geplanten und wirksamen Austritt und eine geplante Rueckkehr nach dem Status der API', () => {
    expect(leaveState([], 'active')).toEqual({ kind: 'none' });
    expect(leaveState([{ id: 'a', last_day: '2026-10-01', returns_on: '2026-10-10' }], 'active')).toEqual({ kind: 'none' });
    expect(leaveState([{ id: 'a', last_day: TODAY, returns_on: null }], 'active').kind).toBe('planned');
    expect(leaveState([{ id: 'a', last_day: '2026-11-20', returns_on: null }], 'left').kind).toBe('left');
    expect(leaveState([{ id: 'a', last_day: '2026-11-20', returns_on: '2026-12-01' }], 'left').kind).toBe('returning');
  });

  it('kennzeichnet Ausgetretene in der Auswahl', () => {
    expect(candidateLabel({ ...anna, status: 'active' })).toBe('Müller, Anna');
    expect(candidateLabel({ ...anna, status: 'left' })).toBe('Müller, Anna (ausgetreten)');
  });
});

describe('Schueler/in: Austritt', () => {
  it('zeigt den Status und speichert nach Bestaetigung einen Austritt mit Stichtag', async () => {
    const { writes, memberships } = setup();
    const s = await section();
    expect(s.getByText('aktiv')).toBeInTheDocument();
    const before = memberships().length;

    await userEvent.clear(s.getByLabelText('Stichtag (letzter Tag an der Schule)'));
    await userEvent.type(s.getByLabelText('Stichtag (letzter Tag an der Schule)'), '2027-01-31');
    await userEvent.click(s.getByRole('button', { name: 'Austritt speichern' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('31.01.2027');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Austritt speichern' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Austritt gespeichert: letzter Tag an der Schule ist der 31.01.2027.');
    expect(writes()).toEqual([expect.objectContaining({ method: 'POST', url: '/api/students/s1/leave', data: { last_day: '2027-01-31' } })]);
    expect(await screen.findByText(/Austritt geplant: letzter Tag an der Schule ist der 31\.01\.2027/)).toBeInTheDocument();
    await waitFor(() => expect(memberships().length).toBeGreaterThan(before), { timeout: 2000 });
  });

  it('sperrt einen Stichtag in der Vergangenheit, bevor etwas gesendet wird', async () => {
    const { writes } = setup();
    const s = await section();

    await userEvent.clear(s.getByLabelText('Stichtag (letzter Tag an der Schule)'));
    await userEvent.type(s.getByLabelText('Stichtag (letzter Tag an der Schule)'), '2026-11-20');

    expect(s.getByRole('alert')).toHaveTextContent('frühestens heute');
    expect(s.getByRole('button', { name: 'Austritt speichern' })).toBeDisabled();
    expect(writes()).toHaveLength(0);
  });

  it('nimmt einen geplanten Austritt nach Bestaetigung zurueck', async () => {
    const { writes } = setup({ leaves: [{ id: 'l1', last_day: '2027-01-31', returns_on: null }] });
    const s = await section();

    await userEvent.click(s.getByRole('button', { name: 'Austritt zurücknehmen' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('bleiben beendet');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Zurücknehmen' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Der Austritt wurde zurückgenommen.');
    expect(writes()).toEqual([expect.objectContaining({ url: '/api/students/s1/withdraw-leave' })]);
    expect(await screen.findByRole('button', { name: 'Austritt speichern' })).toBeInTheDocument();
  });

  it('bietet einer ausgetretenen Schueler/in die Rueckkehr an und zeigt die Historie', async () => {
    const { writes } = setup({ leaves: [{ id: 'l0', last_day: '2026-09-30', returns_on: '2026-10-05' }, { id: 'l1', last_day: '2026-10-31', returns_on: null }] });
    const s = await section();
    expect(s.getByText('ausgetreten')).toBeInTheDocument();
    expect(s.getByText('Ausgetreten seit 01.11.2026.')).toBeInTheDocument();
    expect(within(s.getByRole('list', { name: 'Austritte und Rückkehr' })).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Austritt mit Stichtag 30.09.2026, Rückkehr am 05.10.2026',
      'Austritt mit Stichtag 31.10.2026'
    ]);
    expect(s.queryByRole('button', { name: 'Austritt zurücknehmen' })).not.toBeInTheDocument();

    await userEvent.click(s.getByRole('button', { name: 'Rückkehr speichern' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Rückkehr gespeichert: ab 21.11.2026 wieder aktiv.');
    expect(writes()).toEqual([expect.objectContaining({ url: '/api/students/s1/return', data: { returns_on: TODAY } })]);
  });

  it('nennt eine geplante Rueckkehr und erlaubt einen neuen Austritt erst ab ihr', async () => {
    const { writes } = setup({ leaves: [{ id: 'l1', last_day: '2026-10-31', returns_on: '2026-12-07' }] });
    const s = await section();
    expect(s.getByText('ausgetreten')).toBeInTheDocument();
    expect(s.getByText('Ausgetreten seit 01.11.2026. Rückkehr am 07.12.2026 geplant.')).toBeInTheDocument();
    const field = s.getByLabelText('Stichtag (letzter Tag an der Schule)');
    expect(field).toHaveValue('2026-12-07');

    await userEvent.clear(field);
    await userEvent.type(field, '2026-12-01');
    expect(s.getByRole('alert')).toHaveTextContent('Tag der Rückkehr');
    expect(s.getByRole('button', { name: 'Austritt speichern' })).toBeDisabled();
    expect(writes()).toHaveLength(0);
  });

  it('uebersetzt eine Ablehnung der API', async () => {
    setup({ extra: { 'POST /api/students/s1/leave': { status: 409, data: { error: 'x', code: 'student_leave_planned' } } } });
    const s = await section();

    await userEvent.click(s.getByRole('button', { name: 'Austritt speichern' }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Austritt speichern' }));

    expect(await screen.findByText(/schon ein Austritt geplant/)).toBeInTheDocument();
  });

  it('zeigt ohne students.manage nur den Status', async () => {
    setup({ canManage: false, leaves: [{ id: 'l1', last_day: '2027-01-31', returns_on: null }] });
    const s = await section();

    expect(s.getByText(/Austritt geplant/)).toBeInTheDocument();
    expect(s.queryByRole('button')).not.toBeInTheDocument();
  });
});
