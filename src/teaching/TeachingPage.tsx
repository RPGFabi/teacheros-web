import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Card, Chip } from '@hoelzle/react-ui';
import type { AxiosInstance } from 'axios';
import { errorCode } from '../api/errors';
import { formatDay } from '../shared/format';
import { useResource } from '../shared/useResource';
import PasswordReset from '../accounts/PasswordReset';
import { periodText, studentsEndpoint, TEACHING_ENDPOINT, type StudentList, type TeachingOverview, type TeachingTarget } from './teaching';

interface Props {
  apiClient: AxiosInstance;
}

const archivedChip = (archived: boolean) =>
  archived ? (
    <>
      {' '}<Chip variant="neutral">archiviert</Chip>
    </>
  ) : null;

/**
 * „Mein Unterricht“ (Ticket #20; Glossar: Unterrichtszugang): die heute gültigen Klassenleitungen und Fachgruppen-Zuordnungen
 * des eigenen Kontos; ein Klick zeigt die heutigen Schüler/innen, nur zum Lesen. Was die Lehrkraft sehen darf, entscheidet allein
 * die API (Recht `teaching.view` und die Zuordnung am heutigen Tag).
 */
export default function TeachingPage({ apiClient }: Props) {
  const fetchOverview = useCallback(async () => (await apiClient.get<TeachingOverview>(TEACHING_ENDPOINT)).data, [apiClient]);
  const { data: overview, loadError, reload } = useResource(fetchOverview);
  const [target, setTarget] = useState<TeachingTarget | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (target !== null) {
    return (
      <StudentsView
        apiClient={apiClient}
        target={target}
        onBack={() => setTarget(null)}
        onGone={() => {
          setTarget(null);
          setNotice(`Auf ${target.label} haben Sie heute keinen Zugriff mehr: Ihre Zuordnung gilt nicht mehr.`);
          void reload();
        }}
      />
    );
  }

  const open = (next: TeachingTarget) => {
    setNotice(null);
    setTarget(next);
  };

  return (
    <main className="content">
      <h1>Mein Unterricht</h1>
      {notice && <p role="status">{notice}</p>}
      {loadError && (
        <Card>
          <p role="alert">Ihr Unterricht konnte nicht geladen werden.</p>
          <Button variant="secondary" onClick={() => void reload()}>Erneut laden</Button>
        </Card>
      )}
      {!loadError && overview === null && <p>Ihr Unterricht wird geladen …</p>}
      {!loadError && overview !== null && (
        <>
          <p>Stand {formatDay(overview.on)}: Sie sehen nur, was Ihnen heute zugeordnet ist.</p>
          <h2>Klassenleitung</h2>
          <Card>
            {overview.class_leaderships.length === 0 ? (
              <p>Sie leiten heute keine Klasse.</p>
            ) : (
              <table className="responsive-table">
                <thead>
                  <tr>
                    <th scope="col">Klasse</th>
                    <th scope="col">Schuljahr</th>
                    <th scope="col">Zeitraum</th>
                    <th scope="col">Schüler/innen</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.class_leaderships.map((l) => (
                    <tr key={l.class.id}>
                      <th scope="row">
                        {l.class.name}
                        {archivedChip(l.class.archived)}
                      </th>
                      <td data-label="Schuljahr">{l.class.school_year.name}</td>
                      <td data-label="Zeitraum">{periodText(l)}</td>
                      <td data-label="Schüler/innen">
                        <Button variant="secondary" onClick={() => open({ kind: 'class', id: l.class.id, label: `die Klasse ${l.class.name}` })}>
                          Schüler/innen der Klasse {l.class.name}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
          <h2>Fachgruppen</h2>
          <Card>
            {overview.teaching_groups.length === 0 ? (
              <p>Sie sind heute keiner Fachgruppe zugeordnet.</p>
            ) : (
              <table className="responsive-table">
                <thead>
                  <tr>
                    <th scope="col">Fachgruppe</th>
                    <th scope="col">Klassen</th>
                    <th scope="col">Schuljahr</th>
                    <th scope="col">Zeitraum</th>
                    <th scope="col">Schüler/innen</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.teaching_groups.map((a) => (
                    <tr key={a.teaching_group.id}>
                      <th scope="row">
                        {a.teaching_group.name} ({a.teaching_group.subject.code})
                        {archivedChip(a.teaching_group.archived)}
                      </th>
                      <td data-label="Klassen">{a.teaching_group.classes.map((c) => c.name).join(', ') || '–'}</td>
                      <td data-label="Schuljahr">{a.teaching_group.school_year.name}</td>
                      <td data-label="Zeitraum">{periodText(a)}</td>
                      <td data-label="Schüler/innen">
                        <Button variant="secondary" onClick={() => open({ kind: 'teaching-group', id: a.teaching_group.id, label: `die Fachgruppe ${a.teaching_group.name}` })}>
                          Schüler/innen der Fachgruppe {a.teaching_group.name}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </>
      )}
    </main>
  );
}

interface StudentsViewProps {
  apiClient: AxiosInstance;
  target: TeachingTarget;
  onBack: () => void;
  onGone: () => void;
}

/** Die heutigen Schüler/innen einer Klasse oder Fachgruppe; `404` heißt: die Zuordnung gilt nicht mehr. */
function StudentsView({ apiClient, target, onBack, onGone }: StudentsViewProps) {
  const gone = useRef(onGone);
  useEffect(() => {
    gone.current = onGone;
  }, [onGone]);
  const fetchStudents = useCallback(async () => {
    try {
      return (await apiClient.get<StudentList>(studentsEndpoint(target))).data;
    } catch (err) {
      if (errorCode(err) === 'class_not_found' || errorCode(err) === 'teaching_group_not_found') {
        gone.current();
      }
      throw err;
    }
  }, [apiClient, target]);
  const { data: list, loadError, reload } = useResource(fetchStudents);
  const title = target.label.replace(/^die /, '');
  // Spalte „Konto“ nur, wenn die API Konten liefert (Klassenliste mit Reset-Recht, Ticket #30).
  const showsAccounts = list?.students.some((s) => s.account !== undefined) ?? false;

  return (
    <main className="content">
      <Button variant="secondary" onClick={onBack}>Zurück</Button>
      <h1>Schüler/innen: {title.charAt(0).toUpperCase() + title.slice(1)}</h1>
      <Card>
        {loadError && (
          <>
            <p role="alert">Die Schüler/innen konnten nicht geladen werden.</p>
            <Button variant="secondary" onClick={() => void reload()}>Erneut laden</Button>
          </>
        )}
        {!loadError && list === null && <p>Schüler/innen werden geladen …</p>}
        {!loadError && list !== null && list.students.length === 0 && <p>Heute gehört niemand dazu.</p>}
        {!loadError && list !== null && list.students.length > 0 && (
          <>
            <p>Stand {formatDay(list.on)}</p>
            <table className="responsive-table">
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Klasse</th>
                  {showsAccounts && <th scope="col">Konto</th>}
                </tr>
              </thead>
              <tbody>
                {list.students.map((s) => (
                  <tr key={s.id}>
                    <th scope="row">
                      {s.last_name}, {s.first_name}
                    </th>
                    <td data-label="Klasse">{s.class?.name ?? '–'}</td>
                    {showsAccounts && (
                      <td data-label="Konto">
                        {!s.account ? (
                          'Kein Konto'
                        ) : (
                          <>
                            {s.account.login_name}
                            {!s.account.has_email && s.account.status === 'active' && (
                              <div>
                                <PasswordReset
                                  apiClient={apiClient}
                                  accountId={s.account.id}
                                  accountName={`${s.first_name} ${s.last_name}`}
                                  action={s.account.password_reset_action}
                                  pending={s.account.password_reset_pending}
                                />
                              </div>
                            )}
                          </>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </Card>
    </main>
  );
}
