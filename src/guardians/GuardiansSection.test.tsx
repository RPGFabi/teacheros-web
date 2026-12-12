import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import GuardiansSection from './GuardiansSection';
import { CONTACT_HINT, VIEW_HINT, type GuardianLink } from './guardians';
import { fakeClient } from '../test/fakeHttp';

const TODAY = '2026-11-21';
const link = (id: string, first: string, last: string, over: Partial<GuardianLink> = {}, person: Partial<GuardianLink['person']> = {}): GuardianLink => ({
  id,
  student_id: 's1',
  guardian_id: `p-${id}`,
  relationship: 'mother',
  can_view: true,
  can_contact: true,
  starts_on: '2026-09-14',
  ends_on: null,
  status: 'active',
  deletable: false,
  ...over,
  person: { id: `p-${id}`, first_name: first, last_name: last, has_account: false, is_self: false, phones: [], address: null, ...person }
});

function setup({ canManage = true, guardians = [link('g1', 'Anke', 'Arnold')], emergency = [] as unknown[], extra = {} as Parameters<typeof fakeClient>[0] } = {}) {
  const { client, calls } = fakeClient({
    'GET /api/students/s1/guardians': { data: { guardians, emergency_contacts: emergency } },
    'POST /api/guardian-links/g1/update': { data: {} },
    'POST /api/guardian-links/g1/end': { data: {} },
    'POST /api/guardian-links/g1/delete': { data: {} },
    'POST /api/students/s1/guardians': { status: 201, data: {} },
    'POST /api/persons/p-g1/contact-details': { data: {} },
    'POST /api/students/s1/emergency-contacts': { status: 201, data: {} },
    ...extra
  });
  render(<GuardiansSection apiClient={client} studentId="s1" canManage={canManage} today={TODAY} />);
  return { calls, writes: () => calls.filter((c) => c.method !== 'GET') };
}

describe('Erziehungsberechtigte im Schuelerdetail', () => {
  it('zeigt Zuordnung, Kontaktdaten und je einen Tooltip fuer Einsicht und Kontakt, ohne Recht ohne Aktionen', async () => {
    setup({
      canManage: false,
      guardians: [link('g1', 'Anke', 'Arnold', { can_contact: false }, { phones: [{ label: 'mobile', number: '030 23125 001' }], address: { street: 'Fiktivweg 1', postal_code: '00000', city: 'Musterstadt' } })]
    });

    const entry = within(await screen.findByRole('article', { name: 'Erziehungsberechtigte/r Arnold, Anke' }));
    expect(entry.getByText(/Einsicht: ja/)).toBeInTheDocument();
    expect(entry.getByText(/Kontakt: nein/)).toBeInTheDocument();
    expect(entry.getByText('Telefon (mobil): 030 23125 001')).toBeInTheDocument();
    expect(entry.getByText('Adresse: Fiktivweg 1, 00000 Musterstadt')).toBeInTheDocument();
    const tips = entry.getAllByRole('tooltip').map((t) => t.textContent);
    expect(tips).toEqual([`Einsicht${VIEW_HINT}`, `Kontakt${CONTACT_HINT}`]);
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Erziehungsberechtigte/n zuordnen' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Notfallkontakt hinzufügen' })).not.toBeInTheDocument();
  });

  it('meldet ein fehlendes zweites Elternteil nie als fehlend', async () => {
    setup({ guardians: [] });
    expect(await screen.findByText('Noch keine Erziehungsberechtigten erfasst.')).toBeInTheDocument();
    expect(screen.queryByText(/fehlt/)).not.toBeInTheDocument();
  });

  it('schaltet Einsicht und Kontakt unabhaengig voneinander', async () => {
    const { writes } = setup();

    const entry = within(await screen.findByRole('article', { name: 'Erziehungsberechtigte/r Arnold, Anke' }));
    await userEvent.click(entry.getByRole('checkbox', { name: 'Einsicht' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Die Änderung wirkt sofort');
    expect(writes()).toEqual([expect.objectContaining({ url: '/api/guardian-links/g1/update', data: { can_view: false } })]);
    await userEvent.click(entry.getByRole('checkbox', { name: 'Kontakt' }));
    expect(writes()[1]).toMatchObject({ url: '/api/guardian-links/g1/update', data: { can_contact: false } });
  });

  it('beendet nach Bestaetigung und bietet Loeschen nur am Tag der Anlage', async () => {
    const { writes } = setup({ guardians: [link('g1', 'Anke', 'Arnold', { deletable: true })] });

    const entry = within(await screen.findByRole('article', { name: 'Erziehungsberechtigte/r Arnold, Anke' }));
    expect(entry.getByRole('button', { name: 'Löschen (heute angelegt)' })).toBeInTheDocument();
    await userEvent.click(entry.getByRole('button', { name: 'Heute beenden' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Beenden' }));
    expect(writes()[0]).toMatchObject({ url: '/api/guardian-links/g1/end', data: { ends_on: TODAY } });
  });

  it('bietet bei beendeten, eigenen oder nicht heute angelegten Zuordnungen die passenden Aktionen nicht an', async () => {
    setup({
      guardians: [
        link('g1', 'Anke', 'Arnold', { status: 'ended', ends_on: '2026-10-31' }),
        link('g2', 'Selma', 'Selbst', {}, { is_self: true }),
        link('g3', 'Bernd', 'Berg')
      ]
    });

    const ended = within(await screen.findByRole('article', { name: 'Erziehungsberechtigte/r Arnold, Anke' }));
    expect(ended.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(ended.getByText('beendet')).toBeInTheDocument();
    const own = within(screen.getByRole('article', { name: 'Erziehungsberechtigte/r Selbst, Selma' }));
    expect(own.getByText(/Das sind Sie/)).toBeInTheDocument();
    expect(own.queryByRole('checkbox')).not.toBeInTheDocument();
    const other = within(screen.getByRole('article', { name: 'Erziehungsberechtigte/r Berg, Bernd' }));
    expect(other.queryByRole('button', { name: /Löschen/ })).not.toBeInTheDocument();
  });

  it('ordnet eine neue Person zu und zeigt bei Namensgleichheit den Dublettenhinweis mit Kindern', async () => {
    let attempts = 0;
    const { writes } = setup({
      extra: {
        'POST /api/students/s1/guardians': () =>
          ++attempts === 1
            ? {
                status: 409,
                data: {
                  code: 'person_duplicate',
                  candidates: [{ id: 'p9', first_name: 'Doris', last_name: 'Doppel', has_account: true, details_visible: false, is_student: null, birth_date: null, class_name: null, children: [{ id: 's2', first_name: 'Kai', last_name: 'Zwei' }] }]
                }
              }
            : { status: 201, data: {} }
      }
    });

    const form = within(await screen.findByRole('form', { name: 'Erziehungsberechtigte/n zuordnen' }));
    expect(form.getByRole('checkbox', { name: 'Einsicht' })).toBeChecked();
    expect(form.getByRole('checkbox', { name: 'Kontakt' })).toBeChecked();
    await userEvent.click(form.getByRole('button', { name: 'Neue Person' }));
    await userEvent.type(form.getByLabelText('Vorname'), 'Doris');
    await userEvent.type(form.getByLabelText('Nachname'), 'Doppel');
    await userEvent.selectOptions(form.getByLabelText('Beziehung'), 'foster_parent');
    await userEvent.click(form.getByRole('checkbox', { name: 'Kontakt' }));
    await userEvent.click(form.getByRole('button', { name: 'Zuordnen' }));

    const hint = within(await screen.findByRole('region', { name: 'Mögliche Dublette' }));
    expect(hint.getByText(/Kinder: Kai Zwei/)).toBeInTheDocument();
    const take = hint.getByRole('button', { name: 'Vorhandene Person nehmen: Doppel, Doris' });
    expect(take).toBeEnabled();
    await userEvent.click(take);

    expect(await screen.findByRole('status')).toHaveTextContent('Die Person ist dem Kind zugeordnet.');
    expect(writes()[0].data).toEqual({ person: { first_name: 'Doris', last_name: 'Doppel' }, relationship: 'foster_parent', can_view: true, can_contact: false, starts_on: TODAY });
    expect(writes()[1].data).toEqual({ person_id: 'p9', relationship: 'foster_parent', can_view: true, can_contact: false, starts_on: TODAY });
  }, 20_000);

  it('pflegt Kontaktdaten an der Person und prueft die Nummer vorab', async () => {
    const { writes } = setup();

    const entry = within(await screen.findByRole('article', { name: 'Erziehungsberechtigte/r Arnold, Anke' }));
    await userEvent.click(entry.getByRole('button', { name: 'Kontaktdaten bearbeiten: Arnold, Anke' }));
    const form = within(entry.getByRole('form', { name: 'Kontaktdaten' }));
    await userEvent.click(form.getByRole('button', { name: 'Nummer hinzufügen' }));
    await userEvent.type(form.getByLabelText('Nummer 1'), 'abc');
    expect(form.getByRole('alert')).toHaveTextContent(/Telefonnummer/);
    await userEvent.clear(form.getByLabelText('Nummer 1'));
    await userEvent.type(form.getByLabelText('Nummer 1'), '030 23125 001');
    await userEvent.selectOptions(form.getByLabelText('Bezeichnung 1'), 'work');
    await userEvent.type(form.getByLabelText('Straße und Hausnummer'), 'Fiktivweg 1');
    expect(form.getByRole('alert')).toHaveTextContent(/vollständig/);
    await userEvent.type(form.getByLabelText('Postleitzahl'), '00000');
    await userEvent.type(form.getByLabelText('Ort'), 'Musterstadt');
    await userEvent.click(form.getByRole('button', { name: 'Kontaktdaten speichern' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Kontaktdaten gespeichert.');
    expect(writes()[0]).toMatchObject({
      url: '/api/persons/p-g1/contact-details',
      data: { phones: [{ label: 'work', number: '030 23125 001' }], address: { street: 'Fiktivweg 1', postal_code: '00000', city: 'Musterstadt' } }
    });
  }, 20_000);

  it('legt weitere Notfallkontakte mit Name, Beziehung und Nummer an', async () => {
    const { writes } = setup({ emergency: [{ id: 'e1', name: 'Oma Erna', relationship: 'Großmutter', phone: '030 23125 900' }] });

    const section = within(await screen.findByRole('region', { name: 'Weitere Notfallkontakte' }));
    expect(section.getByText(/Oma Erna \(Großmutter\): 030 23125 900/)).toBeInTheDocument();
    await userEvent.click(section.getByRole('button', { name: 'Notfallkontakt hinzufügen' }));
    const form = within(section.getByRole('form', { name: 'Notfallkontakt hinzufügen' }));
    await userEvent.type(form.getByLabelText('Name'), 'Onkel Udo');
    await userEvent.type(form.getByLabelText('Beziehung'), 'Onkel');
    await userEvent.type(form.getByLabelText('Nummer'), '030 23125 901');
    await userEvent.click(form.getByRole('button', { name: 'Speichern' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Notfallkontakt gespeichert.');
    expect(writes()[0]).toMatchObject({ url: '/api/students/s1/emergency-contacts', data: { name: 'Onkel Udo', relationship: 'Onkel', phone: '030 23125 901' } });
  }, 20_000);

  it('uebersetzt die Ablehnung einer eigenen Zuordnung', async () => {
    setup({ extra: { 'POST /api/guardian-links/g1/update': { status: 403, data: { code: 'own_guardian_link' } } } });

    const entry = within(await screen.findByRole('article', { name: 'Erziehungsberechtigte/r Arnold, Anke' }));
    await userEvent.click(entry.getByRole('checkbox', { name: 'Einsicht' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('ändern Sie nicht selbst');
  });
});
