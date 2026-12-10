import { formatDay } from '../shared/format';

/** Unterrichtszugang (Ticket #20; Glossar: Unterrichtszugang): nur lesend, nur über die heute gültigen eigenen Zuordnungen. */
export const TEACHING_ENDPOINT = '/api/teaching';

export interface Ref {
  id: string;
  name: string;
}

export interface ClassLeadership {
  class: { id: string; grade_level: number; name: string; archived: boolean; school_year: Ref };
  starts_on: string;
  ends_on: string | null;
}

export interface GroupAssignment {
  teaching_group: { id: string; name: string; archived: boolean; subject: { id: string; code: string; name: string }; school_year: Ref; classes: Ref[] };
  starts_on: string;
  ends_on: string | null;
}

export interface TeachingOverview {
  on: string;
  class_leaderships: ClassLeadership[];
  teaching_groups: GroupAssignment[];
}

export interface TeachingStudent {
  id: string;
  first_name: string;
  last_name: string;
  class: Ref | null;
}

export interface StudentList {
  on: string;
  students: TeachingStudent[];
}

/** Was die Lehrkraft gerade ansieht: eine geleitete Klasse oder eine zugeordnete Fachgruppe. */
export type TeachingTarget = { kind: 'class'; id: string; label: string } | { kind: 'teaching-group'; id: string; label: string };

export function studentsEndpoint(target: TeachingTarget): string {
  return `${TEACHING_ENDPOINT}/${target.kind === 'class' ? 'classes' : 'teaching-groups'}/${encodeURIComponent(target.id)}/students`;
}

/** Zeitraum der eigenen Zuordnung; ein offenes Ende reicht bis zum Ende des Schuljahres. */
export function periodText(entry: { starts_on: string; ends_on: string | null }): string {
  return entry.ends_on === null ? `seit ${formatDay(entry.starts_on)}, bis Schuljahresende` : `${formatDay(entry.starts_on)} bis ${formatDay(entry.ends_on)}`;
}
