import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import TeachingGroupMembersSection from './TeachingGroupMembersSection';
import { GROUP_MEMBERSHIPS_ENDPOINT, classAdditionProblem, classAdditionText, describeGroupMembershipFailure } from './teachingGroupMemberships';
import type { SchoolClass } from '../classes/classes';
import { fakeClient, type FakeCall } from '../test/fakeHttp';

const TODAY = '2026-11-21';
const YEAR = { id: 'y1', name: '2026/27' };
const CLASSES = [
  { id: 'c1', grade_level: 7, name: '7a', archived: false, school_year: YEAR },
  { id: 'c2', grade_level: 7, name: '7b', archived: false, school_year: YEAR }
] as unknown as SchoolClass[];
const membership = (id: string, first: string, last: string, over: Record<string, unknown> = {}) => ({
  id,
  teaching_group_id: 'g1',
  teaching_group: { id: 'g1', name: 'Ma 7ab', archived: false, subject: { id: 'sub', code: 'Ma', name: 'Mathematik' }, school_year: YEAR },
  student: { id: `s-${id}`, first_name: first, last_name: last },
  starts_on: '2026-09-14',
  ends_on: null,
  last_day: '2027-07-29',
  status: 'running',
  ...over
});

function setup({ canManage = true, archived = false, members = [membership('m1', 'Anna', 'Zander'), membership('m2', 'Ben', 'Albers', { starts_on: '2026-12-01', status: 'upcoming' })], upcoming = [] as unknown[], extra = {} }: { canManage?: boolean; archived?: boolean; members?: unknown[]; upcoming?: unknown[]; extra?: Parameters<typeof fakeClient>[0] } = {}) {
  const { client, calls } = fakeClient({
    [`GET ${GROUP_MEMBERSHIPS_ENDPOINT}`]: (call: FakeCall) => ({ data: { on: call.params?.on ?? TODAY, teaching_group_memberships: members, upcoming } }),
    'GET /api/students': { data: { students: [{ id: 's9', first_name: 'Cem', last_name: 'Yilmaz', birth_date: null }], page: 1, per_page: 50, total: 1 } },
    [`POST ${GROUP_MEMBERSHIPS_ENDPOINT}`]: { status: 201, data: {} },
    [`POST ${GROUP_MEMBERSHIPS_ENDPOINT}/from-class`]: {
      status: 201,
      data: { on: TODAY, added: [membership('m3', 'Cem', 'Yilmaz'), membership('m4', 'Dana', 'Berg')], skipped: [{ student: { id: 's1', first_name: 'Anna', last_name: 'Zander' }, reason: 'already_member' }] }
    },
    [`POST ${GROUP_MEMBERSHIPS_ENDPOINT}/m1/end`]: { data: {} },
    [`POST ${GROUP_MEMBERSHIPS_ENDPOINT}/m2/delete`]: { data: { deleted: true, id: 'm2' } },
    ...extra
  });
  render(<TeachingGroupMembersSection apiClient={client} teachingGroupId="g1" classes={CLASSES} canManage={canManage} archived={archived} today={TODAY} />);
  return { calls, writes: () => calls.filter((c) => c.method !== 'GET') };
}

describe('Fachgruppe: Mitglieder', () => {
  it('zeigt die Mitglieder zum heutigen Tag und laedt zu einem anderen Datum', async () => {
    const { calls } = setup({ canManage: false });

    expect(await screen.findByRole('rowheader', { name: 'Zander, Anna' })).toBeInTheDocument();
    expect(calls[0].params).toEqual({ teaching_group_id: 'g1', on: TODAY });
    expect(screen.queryByRole('form', { name: 'Alle aus Klasse hinzufügen' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Beenden/ })).not.toBeInTheDocument();

    const date = screen.getByLabelText('Stand am');
    await userEvent.clear(date);
    await userEvent.type(date, '2027-01-15');
    await waitFor(() => expect(calls.at(-1)?.params).toEqual({ teaching_group_id: 'g1', on: '2027-01-15' }));
  });

  it('fuegt alle aus einer Klasse hinzu und nennt die Uebersprungenen', async () => {
    const { writes } = setup();

    const form = within(await screen.findByRole('form', { name: 'Alle aus Klasse hinzufügen' }));
    expect(form.getByRole('button', { name: 'Alle hinzufügen' })).toBeDisabled();
    await userEvent.selectOptions(form.getByLabelText('Klasse'), 'c2');
    await userEvent.click(form.getByRole('button', { name: 'Alle hinzufügen' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Aus der Klasse 7b: 2 Schüler/innen aufgenommen. Übersprungen (schon Mitglied): Zander, Anna.');
    expect(writes()[0]).toMatchObject({ url: `${GROUP_MEMBERSHIPS_ENDPOINT}/from-class`, data: { teaching_group_id: 'g1', class_id: 'c2' } });
  });

  it('sendet einen Stichtag fuer das Sammelhinzufuegen mit', async () => {
    const { writes } = setup();

    const form = within(await screen.findByRole('form', { name: 'Alle aus Klasse hinzufügen' }));
    await userEvent.selectOptions(form.getByLabelText('Klasse'), 'c1');
    await userEvent.type(form.getByLabelText('Stichtag (leer: heute)'), '2026-12-01');
    await userEvent.click(form.getByRole('button', { name: 'Alle hinzufügen' }));

    await waitFor(() => expect(writes()[0]?.data).toEqual({ teaching_group_id: 'g1', class_id: 'c1', on: '2026-12-01' }));
  });

  it('sucht eine Schueler/in und fuegt sie hinzu; eine Ablehnung erscheint als Hinweis', async () => {
    const { writes } = setup({ extra: { [`POST ${GROUP_MEMBERSHIPS_ENDPOINT}`]: { status: 409, data: { error: 'x', code: 'student_not_in_teaching_group_class' } } } });

    await userEvent.type(await screen.findByLabelText('Name suchen'), 'Yil');
    await userEvent.click(screen.getByRole('button', { name: 'Suchen' }));
    const form = within(await screen.findByRole('form', { name: 'Mitglied hinzufügen' }));
    await userEvent.selectOptions(form.getByLabelText('Schüler/in'), 's9');
    await userEvent.click(form.getByRole('button', { name: 'Hinzufügen' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/keiner Klasse der Fachgruppe/);
    expect(writes()[0].data).toEqual({ teaching_group_id: 'g1', student_id: 's9' });
  });

  it('beendet eine laufende und loescht nur eine kommende Mitgliedschaft', async () => {
    const { writes } = setup();

    await userEvent.click(await screen.findByRole('button', { name: 'Beenden: Anna Zander' }));
    expect(screen.queryByRole('button', { name: 'Löschen: Anna Zander' })).not.toBeInTheDocument();
    await userEvent.click(within(screen.getByRole('form', { name: 'Mitgliedschaft beenden' })).getByRole('button', { name: 'Beenden' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Die Mitgliedschaft von Anna Zander wurde beendet.');
    expect(writes()[0]).toMatchObject({ url: `${GROUP_MEMBERSHIPS_ENDPOINT}/m1/end`, data: {} });

    await userEvent.click(screen.getByRole('button', { name: 'Löschen: Ben Albers' }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Löschen' }));
    await waitFor(() => expect(writes()[1]?.url).toBe(`${GROUP_MEMBERSHIPS_ENDPOINT}/m2/delete`));
  });

  it('bietet in einer archivierten Fachgruppe kein Hinzufuegen an', async () => {
    setup({ archived: true });

    expect(await screen.findByText(/Die Fachgruppe ist archiviert/)).toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Alle aus Klasse hinzufügen' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Name suchen')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Beenden: Anna Zander' })).toBeInTheDocument();
  });

  it('zeigt kommende Mitgliedschaften getrennt und laesst sie loeschen', async () => {
    const { writes } = setup({ members: [membership('m1', 'Anna', 'Zander')], upcoming: [membership('m3', 'Cem', 'Yilmaz', { starts_on: '2027-02-01', status: 'upcoming' })], extra: { [`POST ${GROUP_MEMBERSHIPS_ENDPOINT}/m3/delete`]: { data: { deleted: true, id: 'm3' } } } });

    const table = within(await screen.findByRole('table', { name: 'Kommende Mitgliedschaften' }));
    expect(table.getByRole('rowheader', { name: 'Yilmaz, Cem' })).toBeInTheDocument();
    expect(within(screen.getByRole('table', { name: 'Mitglieder am gewählten Tag' })).queryByText('Yilmaz, Cem')).not.toBeInTheDocument();

    await userEvent.click(table.getByRole('button', { name: 'Löschen: Cem Yilmaz' }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Löschen' }));
    await waitFor(() => expect(writes()[0]?.url).toBe(`${GROUP_MEMBERSHIPS_ENDPOINT}/m3/delete`));
  });

  it('zeigt ohne kommende Mitgliedschaften keinen eigenen Abschnitt', async () => {
    setup();

    expect(await screen.findByRole('rowheader', { name: 'Zander, Anna' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Kommende Mitgliedschaften' })).not.toBeInTheDocument();
  });

  it('weist darauf hin, wenn die Namenssuche die Hoechstzahl erreicht', async () => {
    const many = Array.from({ length: 50 }, (_, i) => ({ id: `s${i}`, first_name: 'Max', last_name: `Muster${i}`, birth_date: null }));
    const { calls } = setup({ extra: { 'GET /api/students': { data: { students: many, page: 1, per_page: 50, total: 80 } } } });

    await userEvent.type(await screen.findByLabelText('Name suchen'), 'Mus');
    await userEvent.click(screen.getByRole('button', { name: 'Suchen' }));

    expect(await screen.findByText('Es werden nur die ersten 50 Treffer angezeigt. Bitte die Suche eingrenzen.')).toBeInTheDocument();
    expect(calls.find((c) => c.url === '/api/students')?.params).toEqual({ q: 'Mus', status: 'all', per_page: 50 });
  });

  it('zeigt eine leere Liste', async () => {
    setup({ members: [] });

    expect(await screen.findByText('An diesem Tag gehört niemand der Fachgruppe an.')).toBeInTheDocument();
  });
});

describe('Fachgruppenmitgliedschaften: Texte', () => {
  it('beschreibt das Ergebnis des Sammelhinzufuegens', () => {
    const one = { on: TODAY, added: [membership('m1', 'A', 'B')], skipped: [] } as never;
    expect(classAdditionText('7a', one)).toBe('Aus der Klasse 7a: 1 Schüler/in aufgenommen.');
    const skipped = { on: TODAY, added: [], skipped: [{ student: { id: 's1', first_name: 'Ben', last_name: 'Albers' }, reason: 'already_member' }, { student: { id: 's2', first_name: 'Anna', last_name: 'Zander' }, reason: 'already_member' }] } as never;
    expect(classAdditionText('7a', skipped)).toBe('Aus der Klasse 7a: 0 Schüler/innen aufgenommen. Übersprungen (schon Mitglied): Albers, Ben; Zander, Anna.');
    const mixed = {
      on: TODAY,
      added: [],
      skipped: [
        { student: { id: 's1', first_name: 'Anna', last_name: 'Zander' }, reason: 'already_member' },
        { student: { id: 's2', first_name: 'Ben', last_name: 'Albers' }, reason: 'membership_after_leave' },
        { student: { id: 's3', first_name: 'Cem', last_name: 'Yilmaz' }, reason: 'student_inactive' }
      ]
    } as never;
    expect(classAdditionText('7a', mixed)).toBe(
      'Aus der Klasse 7a: 0 Schüler/innen aufgenommen. Übersprungen (schon Mitglied): Zander, Anna. Übersprungen (Austritt geplant): Albers, Ben. Übersprungen (ausgetreten): Yilmaz, Cem.'
    );
    expect(classAdditionProblem('')).toMatch(/Klasse/);
    expect(classAdditionProblem('c1')).toBeUndefined();
  });

  it('uebersetzt Fehlercodes und faellt sonst auf den Text der Aktion zurueck', () => {
    const err = (code: string) => ({ response: { status: 409, data: { error: 'x', code } } });
    expect(describeGroupMembershipFailure(err('teaching_group_membership_overlap'))).toMatch(/schon an/);
    expect(describeGroupMembershipFailure(err('class_not_in_teaching_group'), 'from-class')).toMatch(/nicht \(mehr\) zur Fachgruppe/);
    expect(describeGroupMembershipFailure(err('unbekannt'), 'from-class')).toBe('Die Schüler/innen der Klasse konnten nicht hinzugefügt werden. Bitte versuchen Sie es erneut.');
  });
});
