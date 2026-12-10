import { AxiosError } from 'axios';
import { describe, expect, it } from 'vitest';
import { birthDateProblem, describeStudentFailure, studentFormProblem, studentNameProblem } from './students';

const failure = (status: number, code?: string) =>
  new AxiosError('x', 'ERR_BAD_REQUEST', undefined, null, { data: code ? { error: 'x', code } : {}, status, statusText: '', headers: {}, config: {} as never });

describe('Pruefung der Namen', () => {
  it.each([
    ['Anna', 'Müller'],
    ['  Anna-Lena ', '  van der Berg  '],
    ['a', 'b'],
    ['ä'.repeat(60), 'x'.repeat(60)]
  ])('akzeptiert Vorname "%s" und Nachname "%s"', (first, last) => {
    expect(studentNameProblem(first, last)).toBeUndefined();
  });

  it.each([
    ['', 'Müller', /Vorname/],
    ['   ', 'Müller', /Vorname/],
    ['x'.repeat(61), 'Müller', /Vorname.*60/],
    ['Anna', '', /Nachname/],
    ['Anna', 'ä'.repeat(61), /Nachname.*60/]
  ])('lehnt Vorname "%s" und Nachname "%s" ab', (first, last, text) => {
    expect(studentNameProblem(first, last)).toMatch(text);
  });
});

describe('Pruefung des Geburtsdatums', () => {
  const today = '2026-11-22';

  it.each(['', '2012-05-17', today, '1900-01-01'])('akzeptiert "%s" (leer = ohne Geburtsdatum)', (value) => {
    expect(birthDateProblem(value, today)).toBeUndefined();
  });

  it.each([
    ['2026-11-23', /Zukunft/],
    ['2999-01-01', /Zukunft/],
    ['1899-12-31', /1900/],
    ['2012-02-30', /Datum/],
    ['17.05.2012', /Datum/]
  ])('lehnt "%s" ab', (value, text) => {
    expect(birthDateProblem(value, today)).toMatch(text);
  });
});

describe('Pruefung des Formulars', () => {
  it('meldet zuerst die Namen, dann das Geburtsdatum', () => {
    expect(studentFormProblem('', 'Müller', '2999-01-01', '2026-11-22')).toMatch(/Vorname/);
    expect(studentFormProblem('Anna', 'Müller', '2999-01-01', '2026-11-22')).toMatch(/Zukunft/);
    expect(studentFormProblem('Anna', 'Müller', '', '2026-11-22')).toBeUndefined();
  });
});

describe('Fehlertexte der Schueler/innen-Aktionen', () => {
  it.each([
    ['forbidden', 403, 'create', /Schüler\/innen verwalten/],
    ['invalid_request', 400, 'create', /Vorname.*Nachname/s],
    ['student_not_found', 404, 'update', /gibt es nicht mehr/],
    ['student_linked', 409, 'delete', /Mitgliedschaft.*nicht gelöscht/s]
  ] as const)('uebersetzt %s', (code, status, action, text) => {
    expect(describeStudentFailure(failure(status, code), action)).toMatch(text);
  });

  it.each([
    ['create', /nicht angelegt werden/],
    ['update', /nicht gespeichert werden/],
    ['delete', /nicht gelöscht werden/]
  ] as const)('nennt bei einem unbekannten Fehler den allgemeinen Text (%s)', (action, text) => {
    expect(describeStudentFailure(failure(500), action)).toMatch(text);
  });
});
