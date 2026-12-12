import { useCallback, useState, type FormEvent } from 'react';
import { Button, Card, Checkbox, Chip, ConfirmDialog, FormField, Select, TextInput } from '@hoelzle/react-ui';
import type { AxiosInstance } from 'axios';
import { personBody, personName, duplicateCandidates, type PersonCandidate } from '../accounts/persons';
import { formatDay } from '../shared/format';
import { useResource } from '../shared/useResource';
import ContactDetailsForm from './ContactDetailsForm';
import GuardianAddForm, { type GuardianDraft } from './GuardianAddForm';
import InfoHint from './InfoHint';
import {
  CONTACT_HINT,
  describeGuardianFailure,
  fetchGuardians,
  LINK_STATUS_LABEL,
  periodLabel,
  PHONE_LABEL,
  phoneProblem,
  RELATIONSHIP_LABEL,
  RELATIONSHIP_OPTIONS,
  VIEW_HINT,
  type Address,
  type EmergencyContact,
  type GuardianAction,
  type GuardianLink,
  type GuardianOverview,
  type Phone,
  type Relationship
} from './guardians';

interface Props {
  apiClient: AxiosInstance;
  studentId: string;
  /** Recht `guardians.manage`: zuordnen, ändern, beenden, löschen, Kontaktdaten und Notfallkontakte pflegen. */
  canManage: boolean;
  /** Heutiger Tag (Gerät); nur für Tests austauschbar. Was zulässig ist, entscheidet die API mit der Uhr der Schule. */
  today: string;
}

/**
 * Abschnitt „Erziehungsberechtigte“ im Detail einer Schüler/in (Ticket 100; Glossar: Erziehungsberechtigte/r, Einsicht, Kontakt,
 * Notfallkontakt). Zeigt je Zuordnung Person, Beziehung, Zeitraum, Einsicht und Kontakt (je mit Tooltip) und die Kontaktdaten der
 * Person. Mit `guardians.manage`: Einsicht und Kontakt unabhängig umschalten (wirkt sofort), Beziehung ändern, beenden oder befristen,
 * am Tag der Anlage löschen, Kontaktdaten pflegen und neue Personen zuordnen. Die eigene Zuordnung ändert niemand selbst. Ein fehlendes
 * zweites Elternteil wird nie als fehlend angezeigt. Darunter die weiteren Notfallkontakte des Kindes.
 */
export default function GuardiansSection({ apiClient, studentId, canManage, today }: Props) {
  const fetch = useCallback(() => fetchGuardians(apiClient, studentId), [apiClient, studentId]);
  const { data, loadError, reload, busy, notice, error, run, clearMessages } = useResource<GuardianOverview, GuardianAction>(fetch, describeGuardianFailure);
  const [duplicates, setDuplicates] = useState<PersonCandidate[] | null>(null);
  const [addKey, setAddKey] = useState(0);

  const add = async (draft: GuardianDraft) => {
    setDuplicates(null);
    const found: { candidates: PersonCandidate[] | null } = { candidates: null };
    const ok = await run('add', async () => {
      try {
        await apiClient.post(`/api/students/${studentId}/guardians`, {
          ...personBody(draft.person),
          relationship: draft.relationship,
          can_view: draft.canView,
          can_contact: draft.canContact,
          starts_on: draft.startsOn,
          ...(draft.endsOn !== '' && { ends_on: draft.endsOn })
        });
      } catch (err) {
        found.candidates = duplicateCandidates(err);
        throw err;
      }
      return 'Die Person ist dem Kind zugeordnet.';
    });
    if (found.candidates !== null) {
      clearMessages();
      setDuplicates(found.candidates);
    }
    if (ok) {
      setAddKey((k) => k + 1);
    }
  };

  const update = (link: GuardianLink, change: { relationship?: Relationship; can_view?: boolean; can_contact?: boolean }) =>
    run('update', async () => {
      await apiClient.post(`/api/guardian-links/${link.id}/update`, change);
      return 'Zuordnung gespeichert. Die Änderung wirkt sofort.';
    });

  const end = (link: GuardianLink, endsOn: string) =>
    run('end', async () => {
      await apiClient.post(`/api/guardian-links/${link.id}/end`, { ends_on: endsOn });
      return `Zuordnung endet mit dem ${formatDay(endsOn)}; ab dem Folgetag gilt sie nicht mehr.`;
    });

  const remove = (link: GuardianLink) =>
    run('delete', async () => {
      await apiClient.post(`/api/guardian-links/${link.id}/delete`);
      return 'Zuordnung gelöscht.';
    });

  const saveContact = (personId: string, phones: Phone[], address: Address | null) =>
    run('contact', async () => {
      await apiClient.post(`/api/persons/${personId}/contact-details`, { phones, address });
      return 'Kontaktdaten gespeichert.';
    });

  const saveEmergency = (contact: Omit<EmergencyContact, 'id'>, id?: string) =>
    run('emergency', async () => {
      await apiClient.post(id === undefined ? `/api/students/${studentId}/emergency-contacts` : `/api/emergency-contacts/${id}/update`, contact);
      return 'Notfallkontakt gespeichert.';
    });

  const removeEmergency = (id: string) =>
    run('emergency', async () => {
      await apiClient.post(`/api/emergency-contacts/${id}/delete`);
      return 'Notfallkontakt gelöscht.';
    });

  return (
    <Card>
      <section aria-label="Erziehungsberechtigte">
        <h2>Erziehungsberechtigte</h2>
        {loadError && (
          <>
            <p role="alert">Die Erziehungsberechtigten konnten nicht geladen werden.</p>
            <Button variant="secondary" onClick={() => void reload()}>Erneut laden</Button>
          </>
        )}
        {!loadError && data === null && <p>Erziehungsberechtigte werden geladen …</p>}
        {notice && <p role="status">{notice}</p>}
        {error && <p role="alert">{error}</p>}
        {data !== null && (
          <>
            {data.guardians.length === 0 && <p>Noch keine Erziehungsberechtigten erfasst.</p>}
            {data.guardians.map((link) => (
              <GuardianEntry
                key={`${link.id}-${link.relationship}-${link.can_view}-${link.can_contact}-${link.ends_on ?? ''}`}
                link={link}
                canManage={canManage}
                busy={busy}
                today={today}
                onUpdate={(change) => void update(link, change)}
                onEnd={(day) => void end(link, day)}
                onDelete={() => void remove(link)}
                onSaveContact={(phones, address) => saveContact(link.person.id, phones, address)}
              />
            ))}
            {canManage && (
              <GuardianAddForm
                key={addKey}
                apiClient={apiClient}
                busy={busy}
                today={today}
                duplicates={duplicates}
                onSubmit={(draft) => void add(draft)}
                onDismissDuplicates={() => setDuplicates(null)}
              />
            )}
            <EmergencyContacts contacts={data.emergency_contacts} canManage={canManage} busy={busy} onSave={saveEmergency} onDelete={(id) => void removeEmergency(id)} />
          </>
        )}
      </section>
    </Card>
  );
}

interface EntryProps {
  link: GuardianLink;
  canManage: boolean;
  busy: boolean;
  today: string;
  onUpdate: (change: { relationship?: Relationship; can_view?: boolean; can_contact?: boolean }) => void;
  onEnd: (endsOn: string) => void;
  onDelete: () => void;
  onSaveContact: (phones: Phone[], address: Address | null) => Promise<boolean>;
}

/** Eine Zuordnung mit Person, Schaltern und, wenn erlaubt, ihren Handlungen. */
function GuardianEntry({ link, canManage, busy, today, onUpdate, onEnd, onDelete, onSaveContact }: EntryProps) {
  const name = personName(link.person);
  const editable = canManage && !link.person.is_self && link.status !== 'ended';
  const [endsOn, setEndsOn] = useState(today < link.starts_on ? link.starts_on : today);
  const [confirm, setConfirm] = useState<'end' | 'delete' | null>(null);
  const [editingContact, setEditingContact] = useState(false);
  const idPrefix = `guardian-${link.id}`;

  const submitEnd = (event: FormEvent) => {
    event.preventDefault();
    if (endsOn !== '') setConfirm('end');
  };

  return (
    <article aria-label={`Erziehungsberechtigte/r ${name}`}>
      <h3>
        {name} <small>({RELATIONSHIP_LABEL[link.relationship]})</small>{' '}
        <Chip variant={link.status === 'active' ? 'success' : 'neutral'}>{LINK_STATUS_LABEL[link.status]}</Chip>
      </h3>
      <p>Gültig {periodLabel(link, formatDay)}{link.person.has_account ? ' · hat ein Konto' : ''}</p>
      {link.person.is_self && <p>Das sind Sie. Ihre eigene Zuordnung ändern Sie nicht selbst.</p>}
      {editable ? (
        <>
          <p>
            <Checkbox label="Einsicht" checked={link.can_view} disabled={busy} onChange={() => onUpdate({ can_view: !link.can_view })} />{' '}
            <InfoHint title="Einsicht" text={VIEW_HINT} />
          </p>
          <p>
            <Checkbox label="Kontakt" checked={link.can_contact} disabled={busy} onChange={() => onUpdate({ can_contact: !link.can_contact })} />{' '}
            <InfoHint title="Kontakt" text={CONTACT_HINT} />
          </p>
          <FormField label="Beziehung" htmlFor={`${idPrefix}-relationship`}>
            <Select
              id={`${idPrefix}-relationship`}
              value={link.relationship}
              disabled={busy}
              options={RELATIONSHIP_OPTIONS}
              onChange={(e) => onUpdate({ relationship: e.target.value as Relationship })}
            />
          </FormField>
        </>
      ) : (
        <p>
          Einsicht: {link.can_view ? 'ja' : 'nein'} <InfoHint title="Einsicht" text={VIEW_HINT} /> · Kontakt: {link.can_contact ? 'ja' : 'nein'}{' '}
          <InfoHint title="Kontakt" text={CONTACT_HINT} />
        </p>
      )}
      <ContactSummary phones={link.person.phones} address={link.person.address} />
      {canManage && !editingContact && (
        <Button variant="secondary" disabled={busy} onClick={() => setEditingContact(true)} aria-label={`Kontaktdaten bearbeiten: ${name}`}>
          Kontaktdaten bearbeiten
        </Button>
      )}
      {canManage && editingContact && (
        <ContactDetailsForm
          idPrefix={idPrefix}
          phones={link.person.phones}
          address={link.person.address}
          busy={busy}
          onSave={(phones, address) => void onSaveContact(phones, address).then((ok) => ok && setEditingContact(false))}
          onCancel={() => setEditingContact(false)}
        />
      )}
      {editable && (
        <form aria-label={`Zuordnung beenden: ${name}`} onSubmit={submitEnd}>
          <FormField label="Letzter Tag" htmlFor={`${idPrefix}-ends-on`}>
            <TextInput id={`${idPrefix}-ends-on`} type="date" min={today} value={endsOn} onChange={(e) => setEndsOn(e.target.value)} />
          </FormField>
          <Button type="submit" variant="secondary" disabled={busy || endsOn === ''}>
            {endsOn === today ? 'Heute beenden' : 'Befristen'}
          </Button>
        </form>
      )}
      {editable && link.deletable && (
        <Button variant="ghost" disabled={busy} onClick={() => setConfirm('delete')}>Löschen (heute angelegt)</Button>
      )}
      <ConfirmDialog
        open={confirm === 'end'}
        title={`Zuordnung von ${name} beenden?`}
        description={`Letzter Tag: ${endsOn === '' ? '–' : formatDay(endsOn)}. Ab dem Folgetag gibt die Zuordnung keine Einsicht und keinen Kontakt mehr. Sie bleibt gespeichert.`}
        confirmText="Beenden"
        variant="danger"
        onConfirm={() => {
          setConfirm(null);
          onEnd(endsOn);
        }}
        onCancel={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm === 'delete'}
        title={`Zuordnung von ${name} löschen?`}
        description="Löschen ist nur am Tag der Anlage möglich, etwa bei einem Tippfehler. Die Person selbst bleibt erhalten."
        confirmText="Löschen"
        variant="danger"
        onConfirm={() => {
          setConfirm(null);
          onDelete();
        }}
        onCancel={() => setConfirm(null)}
      />
    </article>
  );
}

function ContactSummary({ phones, address }: { phones: Phone[]; address: Address | null }) {
  if (phones.length === 0 && address === null) {
    return <p>Keine Kontaktdaten hinterlegt.</p>;
  }
  return (
    <ul aria-label="Kontaktdaten">
      {phones.map((p, i) => (
        <li key={i}>
          Telefon ({PHONE_LABEL[p.label]}): {p.number}
        </li>
      ))}
      {address !== null && (
        <li>
          Adresse: {address.street}, {address.postal_code} {address.city}
        </li>
      )}
    </ul>
  );
}

interface EmergencyProps {
  contacts: EmergencyContact[];
  canManage: boolean;
  busy: boolean;
  onSave: (contact: Omit<EmergencyContact, 'id'>, id?: string) => Promise<boolean>;
  onDelete: (id: string) => void;
}

/** Weitere Notfallkontakte des Kindes: genau Name, Beziehung und Nummer; keine Person, kein Konto. */
function EmergencyContacts({ contacts, canManage, busy, onSave, onDelete }: EmergencyProps) {
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [deleting, setDeleting] = useState<EmergencyContact | null>(null);
  return (
    <section aria-label="Weitere Notfallkontakte">
      <h3>Weitere Notfallkontakte</h3>
      <p>Gelten nur für dieses Kind. Erziehungsberechtigte stehen oben.</p>
      {contacts.length === 0 && <p>Keine weiteren Notfallkontakte.</p>}
      <ul>
        {contacts.map((c) => (
          <li key={c.id}>
            {editing === c.id ? (
              <EmergencyForm initial={c} busy={busy} onSave={(value) => void onSave(value, c.id).then((ok) => ok && setEditing(null))} onCancel={() => setEditing(null)} />
            ) : (
              <>
                {c.name} ({c.relationship}): {c.phone}{' '}
                {canManage && (
                  <>
                    <Button variant="ghost" disabled={busy} aria-label={`Notfallkontakt bearbeiten: ${c.name}`} onClick={() => setEditing(c.id)}>Bearbeiten</Button>{' '}
                    <Button variant="ghost" disabled={busy} aria-label={`Notfallkontakt löschen: ${c.name}`} onClick={() => setDeleting(c)}>Löschen</Button>
                  </>
                )}
              </>
            )}
          </li>
        ))}
      </ul>
      {canManage && editing === 'new' && (
        <EmergencyForm busy={busy} onSave={(value) => void onSave(value).then((ok) => ok && setEditing(null))} onCancel={() => setEditing(null)} />
      )}
      {canManage && editing === null && (
        <Button variant="secondary" disabled={busy} onClick={() => setEditing('new')}>Notfallkontakt hinzufügen</Button>
      )}
      <ConfirmDialog
        open={deleting !== null}
        title={`Notfallkontakt ${deleting?.name ?? ''} löschen?`}
        description="Der Notfallkontakt wird endgültig gelöscht."
        confirmText="Löschen"
        variant="danger"
        onConfirm={() => {
          if (deleting !== null) onDelete(deleting.id);
          setDeleting(null);
        }}
        onCancel={() => setDeleting(null)}
      />
    </section>
  );
}

function EmergencyForm({ initial, busy, onSave, onCancel }: { initial?: EmergencyContact; busy: boolean; onSave: (c: Omit<EmergencyContact, 'id'>) => void; onCancel: () => void }) {
  const [name, setName] = useState(initial?.name ?? '');
  const [relationship, setRelationship] = useState(initial?.relationship ?? '');
  const [phone, setPhone] = useState(initial?.phone ?? '');
  const id = initial?.id ?? 'new';
  const problem =
    name.trim() === '' || relationship.trim() === '' ? 'Bitte Name, Beziehung und Nummer angeben.' : phoneProblem(phone);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (problem === undefined) onSave({ name: name.trim(), relationship: relationship.trim(), phone: phone.trim() });
  };
  return (
    <form aria-label={initial ? 'Notfallkontakt bearbeiten' : 'Notfallkontakt hinzufügen'} onSubmit={submit}>
      <FormField label="Name" htmlFor={`emergency-${id}-name`}>
        <TextInput id={`emergency-${id}-name`} value={name} onChange={(e) => setName(e.target.value)} />
      </FormField>
      <FormField label="Beziehung" htmlFor={`emergency-${id}-relationship`}>
        <TextInput id={`emergency-${id}-relationship`} value={relationship} onChange={(e) => setRelationship(e.target.value)} />
      </FormField>
      <FormField label="Nummer" htmlFor={`emergency-${id}-phone`}>
        <TextInput id={`emergency-${id}-phone`} type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
      </FormField>
      <p aria-live="polite">{problem !== undefined && (name !== '' || phone !== '') && <span role="alert">{problem}</span>}</p>
      <Button type="submit" disabled={busy || problem !== undefined}>Speichern</Button>{' '}
      <Button variant="ghost" type="button" disabled={busy} onClick={onCancel}>Abbrechen</Button>
    </form>
  );
}
