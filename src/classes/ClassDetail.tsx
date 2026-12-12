import type { AxiosInstance } from 'axios';
import { Button, Card, Chip } from '@hoelzle/react-ui';
import AssignmentSection from '../shared/assignments/AssignmentSection';
import ClassMembersSection from './ClassMembersSection';
import { CLASS_LEADERS } from './classLeaders';
import type { SchoolClass } from './classes';
import { Page } from '../shared/page/Page';

interface Props {
  apiClient: AxiosInstance;
  /** Die Klasse, wie die Liste sie zeigt (`GET /api/classes`); es gibt keinen eigenen Endpunkt fuer eine einzelne Klasse. */
  schoolClass: SchoolClass;
  /** Recht `teacher_assignments.manage` aus GET /api/me; ohne es zeigt der Abschnitt „Klassenleitung“ nur die Klassenleitungen. */
  canManageAssignments: boolean;
  /** Recht `students.view` (Ticket #73): Abschnitt „Mitglieder“ sehen. Standard: nein. */
  canViewStudents?: boolean;
  /** Recht `students.manage` (Ticket #73): Mitglieder hinzufügen, beenden, löschen. Standard: nein. */
  canManageStudents?: boolean;
  onBack: () => void;
}

/** Detailansicht einer Klasse (Tickets #68, #73): Schuljahr, Klassenstufe, die Abschnitte „Klassenleitung“ und (mit `students.view`) „Mitglieder“. */
export default function ClassDetail({ apiClient, schoolClass, canManageAssignments, canViewStudents = false, canManageStudents = false, onBack }: Props) {
  return (
    <Page title={`Klasse ${schoolClass.name}`} before={<p><Button variant="secondary" onClick={onBack}>Zurück zu den Klassen</Button></p>}>
      <Card className="pw-card">
        <dl>
          <dt>Schuljahr</dt>
          <dd>{schoolClass.school_year.name}</dd>
          <dt>Klassenstufe</dt>
          <dd>{schoolClass.grade_level}</dd>
          {schoolClass.archived && (
            <>
              <dt>Status</dt>
              <dd>
                <Chip variant="neutral">Archiviert</Chip>
              </dd>
            </>
          )}
        </dl>
      </Card>
      <AssignmentSection apiClient={apiClient} config={CLASS_LEADERS} parentId={schoolClass.id} canManage={canManageAssignments} archived={schoolClass.archived} />
      {canViewStudents && <ClassMembersSection apiClient={apiClient} classId={schoolClass.id} canManage={canManageStudents} archived={schoolClass.archived} />}
    </Page>
  );
}
