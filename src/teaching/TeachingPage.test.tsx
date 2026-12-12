import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import TeachingPage from './TeachingPage';
import { periodText, studentsEndpoint, TEACHING_ENDPOINT } from './teaching';
import { fakeClient } from '../test/fakeHttp';

const YEAR = { id: 'y1', name: '2026/27' };
const OVERVIEW = {
  on: '2026-11-21',
  class_leaderships: [{ class: { id: 'c7a', grade_level: 7, name: '7a', archived: false, school_year: YEAR }, starts_on: '2026-09-14', ends_on: null }],
  teaching_groups: [
    {
      teaching_group: {
        id: 'g1',
        name: 'Ma 7ab',
        archived: true,
        subject: { id: 'sub', code: 'Ma', name: 'Mathematik' },
        school_year: YEAR,
        classes: [{ id: 'c7a', name: '7a' }, { id: 'c7b', name: '7b' }]
      },
      starts_on: '2026-09-14',
      ends_on: '2027-01-31'
    }
  ]
};
const CLASS_URL = `${TEACHING_ENDPOINT}/classes/c7a/students`;
const GROUP_URL = `${TEACHING_ENDPOINT}/teaching-groups/g1/students`;

describe('Mein Unterricht', () => {
  it('zeigt Klassenleitungen und Fachgruppen von heute', async () => {
    const { client } = fakeClient({ [`GET ${TEACHING_ENDPOINT}`]: { data: OVERVIEW } });
    render(<TeachingPage apiClient={client} />);

    expect(await screen.findByRole('rowheader', { name: '7a' })).toBeInTheDocument();
    expect(screen.getByText('seit 14.09.2026, bis Schuljahresende')).toBeInTheDocument();
    const group = screen.getByRole('rowheader', { name: /Ma 7ab \(Ma\)/ });
    expect(group).toHaveTextContent('archiviert');
    expect(screen.getByText('7a, 7b')).toBeInTheDocument();
    expect(screen.getByText('14.09.2026 bis 31.01.2027')).toBeInTheDocument();
  });

  it('zeigt Hinweise ohne Zuordnung', async () => {
    const { client } = fakeClient({ [`GET ${TEACHING_ENDPOINT}`]: { data: { on: '2026-11-21', class_leaderships: [], teaching_groups: [] } } });
    render(<TeachingPage apiClient={client} />);

    expect(await screen.findByText('Sie leiten heute keine Klasse.')).toBeInTheDocument();
    expect(screen.getByText('Sie sind heute keiner Fachgruppe zugeordnet.')).toBeInTheDocument();
  });

  it('oeffnet die heutigen Schueler/innen einer Fachgruppe und geht zurueck', async () => {
    const { client } = fakeClient({
      [`GET ${TEACHING_ENDPOINT}`]: { data: OVERVIEW },
      [`GET ${GROUP_URL}`]: {
        data: {
          on: '2026-11-21',
          teaching_group: { id: 'g1', name: 'Ma 7ab' },
          students: [
            { id: 's1', first_name: 'Emil', last_name: 'Kurz', class: null },
            { id: 's2', first_name: 'Anna', last_name: 'Zander', class: { id: 'c7a', name: '7a' } }
          ]
        }
      }
    });
    render(<TeachingPage apiClient={client} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Schüler/innen der Fachgruppe Ma 7ab' }));

    expect(screen.getByRole('heading', { level: 1, name: 'Schüler/innen: Fachgruppe Ma 7ab' })).toBeInTheDocument();
    expect(await screen.findByRole('rowheader', { name: 'Zander, Anna' })).toBeInTheDocument();
    expect(screen.getByRole('rowheader', { name: 'Kurz, Emil' })).toBeInTheDocument();
    expect(screen.queryByText(/Geburtsdatum/)).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Zurück' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Mein Unterricht' })).toBeInTheDocument();
  });

  it('meldet, wenn die Zuordnung inzwischen nicht mehr gilt, und laedt die Uebersicht neu', async () => {
    let overviewCalls = 0;
    const { client } = fakeClient({
      [`GET ${TEACHING_ENDPOINT}`]: () => {
        overviewCalls += 1;
        return { data: overviewCalls === 1 ? OVERVIEW : { ...OVERVIEW, class_leaderships: [] } };
      },
      [`GET ${CLASS_URL}`]: { status: 404, data: { code: 'class_not_found' } }
    });
    render(<TeachingPage apiClient={client} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Schüler/innen der Klasse 7a' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Auf die Klasse 7a haben Sie heute keinen Zugriff mehr');
    expect(await screen.findByText('Sie leiten heute keine Klasse.')).toBeInTheDocument();
  });

  it('meldet einen Ladefehler', async () => {
    const { client } = fakeClient({ [`GET ${TEACHING_ENDPOINT}`]: { status: 500 } });
    render(<TeachingPage apiClient={client} />);

    expect(await screen.findByRole('alert')).toHaveTextContent('konnte nicht geladen werden');
  });
});

describe('Unterrichtszugang: Hilfen', () => {
  it('baut die Pfade und den Zeitraum', () => {
    expect(studentsEndpoint({ kind: 'class', id: 'c 1', label: '' })).toBe('/api/teaching/classes/c%201/students');
    expect(studentsEndpoint({ kind: 'teaching-group', id: 'g1', label: '' })).toBe('/api/teaching/teaching-groups/g1/students');
    expect(periodText({ starts_on: '2026-09-14', ends_on: '2026-10-01' })).toBe('14.09.2026 bis 01.10.2026');
  });
  it('bietet der Klassenleitung den Passwort-Reset fuer Konten ohne E-Mail an (Ticket #30)', async () => {
    const action = { allowed: true, code: null, reason: null };
    const account = (id: string, login: string, hasEmail: boolean) => ({ id, login_name: login, status: 'active', has_email: hasEmail, password_reset_pending: false, password_reset_action: action });
    const { client } = fakeClient({
      [`GET ${TEACHING_ENDPOINT}`]: { data: OVERVIEW },
      [`GET ${CLASS_URL}`]: {
        data: {
          on: '2026-11-21',
          class: { id: 'c7a', name: '7a' },
          students: [
            { id: 's1', first_name: 'Anna', last_name: 'Zander', class: { id: 'c7a', name: '7a' }, account: account('a1', 'anna.zander', false) },
            { id: 's2', first_name: 'Ben', last_name: 'Albers', class: { id: 'c7a', name: '7a' }, account: account('a2', 'ben@example.test', true) },
            { id: 's3', first_name: 'Carl', last_name: 'Meier', class: { id: 'c7a', name: '7a' }, account: null }
          ]
        }
      }
    });
    render(<TeachingPage apiClient={client} />);

    await userEvent.click(await screen.findByRole('button', { name: 'Schüler/innen der Klasse 7a' }));

    expect(await screen.findByRole('columnheader', { name: 'Konto' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Passwort zurücksetzen …' })).toHaveLength(1);
    expect(screen.getByText('Kein Konto')).toBeInTheDocument();
  });
});
