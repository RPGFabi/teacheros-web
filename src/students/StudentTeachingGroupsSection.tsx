import { useCallback } from 'react';
import { Button, Card, Chip } from '@hoelzle/react-ui';
import type { AxiosInstance } from 'axios';
import { statusLabel, validityText } from '../shared/assignments/assignments';
import { useResource } from '../shared/useResource';
import { GROUP_MEMBERSHIPS_ENDPOINT, type TeachingGroupMembership } from '../teaching-groups/teachingGroupMemberships';

interface Props {
  apiClient: AxiosInstance;
  studentId: string;
}

const STATUS_VARIANT: Record<string, 'success' | 'primary' | 'neutral'> = { running: 'success', upcoming: 'primary', ended: 'neutral' };

/**
 * Abschnitt „Fachgruppen“ im Detail einer Schüler/in (Ticket #74; Glossar: Fachgruppenmitgliedschaft): alle Fachgruppen mit
 * Schuljahr, Zeitraum und Status, die neueste zuerst. Hinzufügen, Beenden und Löschen gehen in der Detailansicht der Fachgruppe.
 */
export default function StudentTeachingGroupsSection({ apiClient, studentId }: Props) {
  const fetchGroups = useCallback(
    async () => (await apiClient.get<{ teaching_group_memberships: TeachingGroupMembership[] }>(GROUP_MEMBERSHIPS_ENDPOINT, { params: { student_id: studentId } })).data.teaching_group_memberships,
    [apiClient, studentId]
  );
  const { data: memberships, loadError, reload } = useResource(fetchGroups);

  return (
    <>
      <h2>Fachgruppen</h2>
      <Card>
        {loadError && (
          <>
            <p role="alert">Die Fachgruppen konnten nicht geladen werden.</p>
            <Button variant="secondary" onClick={() => void reload()}>Erneut laden</Button>
          </>
        )}
        {!loadError && memberships === null && <p>Fachgruppen werden geladen …</p>}
        {!loadError && memberships !== null && memberships.length === 0 && <p>Die Schüler/in gehörte noch keiner Fachgruppe an. Hinzufügen lässt sie sich in der Detailansicht der Fachgruppe.</p>}
        {!loadError && memberships !== null && memberships.length > 0 && (
          <table className="responsive-table">
            <thead>
              <tr>
                <th scope="col">Fachgruppe</th>
                <th scope="col">Schuljahr</th>
                <th scope="col">Gültigkeitszeitraum</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {memberships.map((m) => (
                <tr key={m.id}>
                  <th scope="row">
                    {m.teaching_group.name} ({m.teaching_group.subject.code})
                    {m.teaching_group.archived && (
                      <>
                        {' '}<Chip variant="neutral">archiviert</Chip>
                      </>
                    )}
                  </th>
                  <td data-label="Schuljahr">{m.teaching_group.school_year.name}</td>
                  <td data-label="Gültigkeitszeitraum">{validityText(m)}</td>
                  <td data-label="Status">
                    <Chip variant={STATUS_VARIANT[m.status] ?? 'neutral'}>{statusLabel(m.status)}</Chip>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}
