import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import ClassMembersSection from './ClassMembersSection';
import { MEMBERSHIPS_ENDPOINT, changeFormProblem, describeMembershipFailure, memberFormProblem } from './classMemberships';
import { fakeClient, type FakeCall } from '../test/fakeHttp';

const TODAY = '2026-11-21';
const membership = (id: string, first: string, last: string, over: Record<string, unknown> = {}) => ({
  id,
  class_id: 'c1',
  class: { id: 'c1', grade_level: 7, name: '7a', archived: false, school_year: { id: 'y1', name: '2026/27' } },
  student: { id: `s-${id}`, first_name: first, last_name: last },
  starts_on: '2026-09-14',
  ends_on: null,
  last_day: '2027-07-29',
  status: 'running',
  ...over
});

function setup({ canManage = true, archived = false, members = [membership('m1', 'Anna', 'Zander'), membership('m2', 'Ben', 'Albers', { starts_on: '2026-12-01', status: 'upcoming' })], upcoming = [] as unknown[], extra = {} }: { canManage?: boolean; archived?: boolean; members?: unknown[]; upcoming?: unknown[]; extra?: Parameters<typeof fakeClient>[0] } = {}) {
  const { client, calls } = fakeClient({
    [`GET ${MEMBERSHIPS_ENDPOINT}`]: (call: FakeCall) => ({ data: { on: call.params?.on ?? TODAY, class_memberships: members, upcoming } }),
    'GET /api/students': { data: { students: [{ id: 's9', first_name: 'Cem', last_name: 'Yilmaz', birth_date: null }], page: 1, per_page: 50, total: 1 } },
    [`POST ${MEMBERSHIPS_ENDPOINT}`]: { status: 201, data: {} },
    [`POST ${MEMBERSHIPS_ENDPOINT}/m1/end`]: { data: {} },
    [`POST ${MEMBERSHIPS_ENDPOINT}/m2/delete`]: { data: { deleted: true, id: 'm2' } },
    ...extra
  });
  render(<ClassMembersSection apiClient={client} classId="c1" canManage={canManage} archived={archived} today={TODAY} />);
  return { calls, writes: () => calls.filter((c) => c.method !== 'GET') };
}

describe('Klasse: Mitglieder', () => {
  it('zeigt die Mitglieder zum heutigen Tag und laedt zu einem anderen Datum', async () => {
    const { calls } = setup({ canManage: false });

    expect(await screen.findByRole('rowheader', { name: 'Zander, Anna' })).toBeInTheDocument();
    expect(calls[0].params).toEqual({ class_id: 'c1', on: TODAY });
    expect(screen.queryByRole('button', { name: /Beenden/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Schüler/in suchen' })).not.toBeInTheDocument();

    const date = screen.getByLabelText('Stand am');
    await userEvent.clear(date);
    await userEvent.type(date, '2027-01-15');
    await waitFor(() => expect(calls.at(-1)?.params).toEqual({ class_id: 'c1', on: '2027-01-15' }));
  });

  it('sucht eine Schueler/in und fuegt sie hinzu', async () => {
    const { calls, writes } = setup();

    await userEvent.type(await screen.findByLabelText('Name suchen'), 'Yil');
    await userEvent.click(screen.getByRole('button', { name: 'Suchen' }));
    const form = within(await screen.findByRole('form', { name: 'Mitglied hinzufügen' }));
    expect(calls.find((c) => c.url === '/api/students')?.params).toEqual({ q: 'Yil', status: 'all', per_page: 50 });

    await userEvent.selectOptions(form.getByLabelText('Schüler/in'), 's9');
    await userEvent.type(form.getByLabelText('Beginn'), '2026-10-01');
    await userEvent.click(form.getByRole('button', { name: 'Hinzufügen' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Cem Yilmaz wurde der Klasse hinzugefügt.');
    expect(writes()[0].data).toEqual({ class_id: 'c1', student_id: 's9', starts_on: '2026-10-01' });
  });

  it('zeigt die Ablehnung einer Ueberschneidung', async () => {
    setup({ extra: { [`POST ${MEMBERSHIPS_ENDPOINT}`]: { status: 409, data: { error: 'x', code: 'class_membership_overlap' } } } });

    await userEvent.click(await screen.findByRole('button', { name: 'Suchen' }));
    const form = within(await screen.findByRole('form', { name: 'Mitglied hinzufügen' }));
    await userEvent.selectOptions(form.getByLabelText('Schüler/in'), 's9');
    await userEvent.click(form.getByRole('button', { name: 'Hinzufügen' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/schon einer Klasse an/);
  });

  it('beendet eine laufende und loescht nur eine kommende Mitgliedschaft', async () => {
    const { writes } = setup();

    await userEvent.click(await screen.findByRole('button', { name: 'Beenden: Anna Zander' }));
    expect(screen.queryByRole('button', { name: 'Löschen: Anna Zander' })).not.toBeInTheDocument();
    await userEvent.click(within(screen.getByRole('form', { name: 'Mitgliedschaft beenden' })).getByRole('button', { name: 'Beenden' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Die Mitgliedschaft von Anna Zander wurde beendet.');
    expect(writes()[0]).toMatchObject({ url: `${MEMBERSHIPS_ENDPOINT}/m1/end`, data: {} });

    await userEvent.click(screen.getByRole('button', { name: 'Löschen: Ben Albers' }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Löschen' }));
    await waitFor(() => expect(writes()[1]?.url).toBe(`${MEMBERSHIPS_ENDPOINT}/m2/delete`));
  });

  it('bietet in einer archivierten Klasse kein Hinzufuegen an', async () => {
    setup({ archived: true });

    expect(await screen.findByText(/Die Klasse ist archiviert/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Name suchen')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Beenden: Anna Zander' })).toBeInTheDocument();
  });

  it('zeigt kommende Mitgliedschaften getrennt und laesst sie loeschen', async () => {
    const { writes } = setup({ members: [membership('m1', 'Anna', 'Zander')], upcoming: [membership('m3', 'Cem', 'Yilmaz', { starts_on: '2027-01-07', status: 'upcoming' })], extra: { [`POST ${MEMBERSHIPS_ENDPOINT}/m3/delete`]: { data: { deleted: true, id: 'm3' } } } });

    const table = within(await screen.findByRole('table', { name: 'Kommende Mitgliedschaften' }));
    expect(table.getByRole('rowheader', { name: 'Yilmaz, Cem' })).toBeInTheDocument();
    expect(within(screen.getByRole('table', { name: 'Mitglieder am gewählten Tag' })).queryByText('Yilmaz, Cem')).not.toBeInTheDocument();

    await userEvent.click(table.getByRole('button', { name: 'Löschen: Cem Yilmaz' }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Löschen' }));
    await waitFor(() => expect(writes()[0]?.url).toBe(`${MEMBERSHIPS_ENDPOINT}/m3/delete`));
  });

  it('zeigt ohne kommende Mitgliedschaften keinen eigenen Abschnitt', async () => {
    setup();

    expect(await screen.findByRole('rowheader', { name: 'Zander, Anna' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Kommende Mitgliedschaften' })).not.toBeInTheDocument();
  });

  it('zeigt eine leere Liste', async () => {
    setup({ members: [] });

    expect(await screen.findByText('An diesem Tag gehört niemand der Klasse an.')).toBeInTheDocument();
  });
});

describe('Klassenmitgliedschaften: Formularpruefung und Fehlertexte', () => {
  it('prueft das Formular Mitglied hinzufuegen', () => {
    expect(memberFormProblem('', '', '')).toMatch(/Schüler\/in/);
    expect(memberFormProblem('s1', '2026-10-02', '2026-10-01')).toMatch(/Ende/);
    expect(memberFormProblem('s1', '', '')).toBeUndefined();
  });

  it('prueft das Formular Klasse wechseln', () => {
    expect(changeFormProblem('', '2026-12-01', TODAY)).toMatch(/neue Klasse/);
    expect(changeFormProblem('c2', '', TODAY)).toMatch(/Stichtag/);
    expect(changeFormProblem('c2', '2026-11-20', TODAY)).toMatch(/frühestens heute/);
    expect(changeFormProblem('c2', TODAY, TODAY)).toBeUndefined();
  });

  it('uebersetzt Fehlercodes und faellt sonst auf den Text der Aktion zurueck', () => {
    const err = (code: string) => ({ response: { status: 422, data: { error: 'x', code } } });
    expect(describeMembershipFailure(err('change_date_in_past'), 'change')).toMatch(/Vergangenheit/);
    expect(describeMembershipFailure(err('class_change_other_school_year'), 'change')).toMatch(/innerhalb des Schuljahres/);
    expect(describeMembershipFailure(err('unbekannt'), 'change')).toBe('Die Klasse konnte nicht gewechselt werden. Bitte versuchen Sie es erneut.');
  });
});
