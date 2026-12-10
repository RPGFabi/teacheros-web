import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import StudentClassesSection from './StudentClassesSection';
import { MEMBERSHIPS_ENDPOINT } from '../classes/classMemberships';
import { fakeClient } from '../test/fakeHttp';

const TODAY = '2026-11-21';
const YEAR = { id: 'y1', name: '2026/27' };
const membership = (id: string, classId: string, name: string, over: Record<string, unknown> = {}) => ({
  id,
  class_id: classId,
  class: { id: classId, grade_level: 7, name, archived: false, school_year: YEAR },
  student: { id: 's1', first_name: 'Anna', last_name: 'Zander' },
  starts_on: '2026-09-14',
  ends_on: null,
  last_day: '2027-07-29',
  status: 'running',
  ...over
});
const schoolClass = (id: string, name: string) => ({ id, grade_level: 7, name, archived: false, school_year: YEAR });

function setup({ canManage = true, history = [membership('m1', 'c1', '7a'), membership('m0', 'c0', '6a', { starts_on: '2025-09-15', ends_on: '2026-07-30', last_day: '2026-07-30', status: 'ended', class: { id: 'c0', grade_level: 6, name: '6a', archived: false, school_year: { id: 'y0', name: '2025/26' } } })], extra = {} }: { canManage?: boolean; history?: unknown[]; extra?: Parameters<typeof fakeClient>[0] } = {}) {
  const { client, calls } = fakeClient({
    [`GET ${MEMBERSHIPS_ENDPOINT}`]: { data: { class_memberships: history } },
    [`GET ${MEMBERSHIPS_ENDPOINT}/m1/change-targets`]: { data: { classes: [schoolClass('c2', '7b')] } },
    [`POST ${MEMBERSHIPS_ENDPOINT}/m1/change`]: {
      status: 201,
      data: { ended: membership('m1', 'c1', '7a', { ends_on: '2026-11-30' }), class_membership: membership('m2', 'c2', '7b', { starts_on: '2026-12-01', status: 'upcoming' }) }
    },
    [`POST ${MEMBERSHIPS_ENDPOINT}/m1/end`]: { data: {} },
    ...extra
  });
  render(<StudentClassesSection apiClient={client} studentId="s1" canManage={canManage} today={TODAY} />);
  return { calls, writes: () => calls.filter((c) => c.method !== 'GET') };
}

describe('Schueler/in: Klassen', () => {
  it('zeigt die Historie mit Schuljahr und Status, ohne Recht ohne Aktionen', async () => {
    const { calls } = setup({ canManage: false });

    const rows = await screen.findAllByRole('row');
    expect(rows).toHaveLength(3);
    expect(within(rows[1]).getByRole('rowheader')).toHaveTextContent('7a');
    expect(within(rows[2]).getByText('2025/26')).toBeInTheDocument();
    expect(within(rows[2]).getByText('beendet')).toBeInTheDocument();
    expect(calls[0].params).toEqual({ student_id: 's1' });
    expect(screen.queryByRole('button', { name: /Klasse wechseln/ })).not.toBeInTheDocument();
  });

  it('wechselt die Klasse zum Stichtag, nur fuer nicht beendete Mitgliedschaften', async () => {
    const { calls, writes } = setup();

    expect(await screen.findByRole('button', { name: 'Klasse wechseln: 7a' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Klasse wechseln: 6a' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Klasse wechseln: 7a' }));

    const form = within(await screen.findByRole('form', { name: 'Klasse wechseln' }));
    const select = await form.findByLabelText('Neue Klasse');
    expect(within(select).queryByRole('option', { name: '7a' })).not.toBeInTheDocument();
    expect(calls.some((c) => c.url === `${MEMBERSHIPS_ENDPOINT}/m1/change-targets`)).toBe(true);
    expect(calls.some((c) => c.url === '/api/classes/selectable')).toBe(false);

    await userEvent.selectOptions(select, 'c2');
    await userEvent.type(form.getByLabelText('Stichtag (erster Tag in der neuen Klasse)'), '2026-12-01');
    await userEvent.click(form.getByRole('button', { name: 'Wechseln' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Klassenwechsel gespeichert: ab 01.12.2026 in 7b, in 7a bis 30.11.2026.');
    expect(writes()[0]).toMatchObject({ url: `${MEMBERSHIPS_ENDPOINT}/m1/change`, data: { class_id: 'c2', changes_on: '2026-12-01' } });
  });

  it('sperrt einen Stichtag in der Vergangenheit schon im Formular', async () => {
    const { writes } = setup();

    await userEvent.click(await screen.findByRole('button', { name: 'Klasse wechseln: 7a' }));
    const form = within(await screen.findByRole('form', { name: 'Klasse wechseln' }));
    await userEvent.selectOptions(await form.findByLabelText('Neue Klasse'), 'c2');
    await userEvent.type(form.getByLabelText('Stichtag (erster Tag in der neuen Klasse)'), '2026-11-20');

    expect(form.getByRole('alert')).toHaveTextContent(/frühestens heute/);
    expect(form.getByRole('button', { name: 'Wechseln' })).toBeDisabled();
    expect(writes()).toHaveLength(0);
  });

  it('zeigt die Ablehnung der API', async () => {
    setup({ extra: { [`POST ${MEMBERSHIPS_ENDPOINT}/m1/change`]: { status: 422, data: { error: 'x', code: 'invalid_validity' } } } });

    await userEvent.click(await screen.findByRole('button', { name: 'Klasse wechseln: 7a' }));
    const form = within(await screen.findByRole('form', { name: 'Klasse wechseln' }));
    await userEvent.selectOptions(await form.findByLabelText('Neue Klasse'), 'c2');
    await userEvent.type(form.getByLabelText('Stichtag (erster Tag in der neuen Klasse)'), '2026-12-01');
    await userEvent.click(form.getByRole('button', { name: 'Wechseln' }));

    await waitFor(() => expect(screen.getAllByRole('alert').some((a) => /Zeitraum passt nicht/.test(a.textContent ?? ''))).toBe(true));
  });

  it('beendet eine Mitgliedschaft', async () => {
    const { writes } = setup();

    await userEvent.click(await screen.findByRole('button', { name: 'Beenden: 7a' }));
    const form = within(screen.getByRole('form', { name: 'Mitgliedschaft beenden' }));
    await userEvent.type(form.getByLabelText('Letzter Tag (leer: heute)'), '2026-12-18');
    await userEvent.click(form.getByRole('button', { name: 'Beenden' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Die Mitgliedschaft in 7a wurde beendet.');
    expect(writes()[0].data).toEqual({ ends_on: '2026-12-18' });
  });

  it('nennt eine leere Historie', async () => {
    setup({ history: [] });

    expect(await screen.findByText(/gehörte noch keiner Klasse an/)).toBeInTheDocument();
  });
});
