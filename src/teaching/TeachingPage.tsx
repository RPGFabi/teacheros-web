import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Card, Chip } from '@hoelzle/react-ui';
import type { AxiosInstance } from 'axios';
import { errorCode } from '../api/errors';
import { formatDay } from '../shared/format';
import { useResource } from '../shared/useResource';
import PasswordReset from '../accounts/PasswordReset';
import { periodText, studentsEndpoint, TEACHING_ENDPOINT, type StudentList, type TeachingOverview, type TeachingTarget } from './teaching';
import './teaching.css';

interface Props {
  apiClient: AxiosInstance;
}

const archivedChip = (archived: boolean) =>
  archived ? (
    <>
      {' '}<Chip variant="neutral">archiviert</Chip>
    </>
  ) : null;

/** Pfeil am Kartenrand wie in den Frames; der Name bleibt die ausgeschriebene Aktion, die Klickfläche die ganze Karte. */
function OpenButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="row-open" aria-label={label} onClick={onClick}>
      <span className="row-open__chevron" aria-hidden="true">›</span>
    </button>
  );
}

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
          <p className="teaching-meta">Stand {formatDay(overview.on)}: Sie sehen nur, was Ihnen heute zugeordnet ist.</p>
          <section className="teaching-section" aria-labelledby="teaching-classes">
            <h2 id="teaching-classes">Klassenleitung</h2>
            {overview.class_leaderships.length === 0 ? (
              <p className="row-card-empty">Sie leiten heute keine Klasse.</p>
            ) : (
              <table className="row-cards">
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
                    <tr key={l.class.id} className="row-card--action">
                      <th scope="row">
                        {l.class.name}
                        {archivedChip(l.class.archived)}
                      </th>
                      <td>Schuljahr {l.class.school_year.name}</td>
                      <td>{periodText(l)}</td>
                      <td className="row-action">
                        <OpenButton
                          label={`Schüler/innen der Klasse ${l.class.name}`}
                          onClick={() => open({ kind: 'class', id: l.class.id, label: `die Klasse ${l.class.name}` })}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
          <section className="teaching-section" aria-labelledby="teaching-groups">
            <h2 id="teaching-groups">Fachgruppen</h2>
            {overview.teaching_groups.length === 0 ? (
              <p className="row-card-empty">Sie sind heute keiner Fachgruppe zugeordnet.</p>
            ) : (
              <table className="row-cards">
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
                    <tr key={a.teaching_group.id} className="row-card--action">
                      <th scope="row">
                        {a.teaching_group.name} ({a.teaching_group.subject.code})
                        {archivedChip(a.teaching_group.archived)}
                      </th>
                      <td>{a.teaching_group.classes.map((c) => c.name).join(', ') || '–'}</td>
                      <td>Schuljahr {a.teaching_group.school_year.name}</td>
                      <td>{periodText(a)}</td>
                      <td className="row-action">
                        <OpenButton
                          label={`Schüler/innen der Fachgruppe ${a.teaching_group.name}`}
                          onClick={() => open({ kind: 'teaching-group', id: a.teaching_group.id, label: `die Fachgruppe ${a.teaching_group.name}` })}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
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
      <button type="button" className="back-button" onClick={onBack}>
        <span aria-hidden="true">‹</span>Zurück
      </button>
      <h1>Schüler/innen: {title.charAt(0).toUpperCase() + title.slice(1)}</h1>
      {loadError && (
        <Card>
          <p role="alert">Die Schüler/innen konnten nicht geladen werden.</p>
          <Button variant="secondary" onClick={() => void reload()}>Erneut laden</Button>
        </Card>
      )}
      {!loadError && list === null && <p>Schüler/innen werden geladen …</p>}
      {!loadError && list !== null && list.students.length === 0 && <p className="row-card-empty">Heute gehört niemand dazu.</p>}
      {!loadError && list !== null && list.students.length > 0 && (
        <>
          <p className="teaching-meta">
            Stand {formatDay(list.on)} · {list.students.length === 1 ? '1 Schüler/in' : `${list.students.length} Schüler/innen`}
          </p>
          <table className="row-cards">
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
                  <td>{s.class ? `Klasse ${s.class.name}` : 'ohne Klasse'}</td>
                  {showsAccounts && (
                    <td>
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
    </main>
  );
}
