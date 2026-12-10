import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import StudentTeachingGroupsSection from './StudentTeachingGroupsSection';
import { GROUP_MEMBERSHIPS_ENDPOINT } from '../teaching-groups/teachingGroupMemberships';
import { fakeClient } from '../test/fakeHttp';

const YEAR = { id: 'y1', name: '2026/27' };
const membership = (id: string, name: string, over: Record<string, unknown> = {}) => ({
  id,
  teaching_group_id: `g-${id}`,
  teaching_group: { id: `g-${id}`, name, archived: false, subject: { id: 'sub', code: 'Ma', name: 'Mathematik' }, school_year: YEAR },
  student: { id: 's1', first_name: 'Anna', last_name: 'Zander' },
  starts_on: '2026-09-14',
  ends_on: null,
  last_day: '2027-07-29',
  status: 'running',
  ...over
});

describe('Schueler/in: Fachgruppen', () => {
  it('zeigt die Fachgruppen der Schueler/in', async () => {
    const { client, calls } = fakeClient({
      [`GET ${GROUP_MEMBERSHIPS_ENDPOINT}`]: { data: { teaching_group_memberships: [membership('m1', 'Ma 7ab'), membership('m2', 'Ma Foerder', { status: 'ended' })] } }
    });
    render(<StudentTeachingGroupsSection apiClient={client} studentId="s1" />);

    expect(await screen.findByRole('rowheader', { name: 'Ma 7ab (Ma)' })).toBeInTheDocument();
    expect(screen.getByRole('rowheader', { name: /Ma Foerder/ })).toBeInTheDocument();
    expect(calls[0].params).toEqual({ student_id: 's1' });
  });

  it('zeigt einen Hinweis ohne Fachgruppen', async () => {
    const { client } = fakeClient({ [`GET ${GROUP_MEMBERSHIPS_ENDPOINT}`]: { data: { teaching_group_memberships: [] } } });
    render(<StudentTeachingGroupsSection apiClient={client} studentId="s1" />);

    expect(await screen.findByText(/noch keiner Fachgruppe an/)).toBeInTheDocument();
  });
});
