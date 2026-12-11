import { AxiosError } from 'axios';
import { describe, expect, it } from 'vitest';
import { bytesToBase64, copiesQuantityProblem, describeBooksFailure, isIsbn, isIsbnBarcode, titleFormProblem } from './books';

const failure = (status: number, data?: Record<string, unknown>) =>
  new AxiosError('x', 'ERR_BAD_REQUEST', undefined, null, { data: data ?? {}, status, statusText: '', headers: {}, config: {} as never });

describe('ISBN erkennen (wie die API: ISBN-13 mit 978/979 und ISBN-10)', () => {
  it.each(['978-3-16-148410-0', '9783161484100', '9791034337590', '0306406152', '080442957X', '0 8044 2957 x'])('%s ist eine ISBN', (text) => {
    expect(isIsbn(text)).toBe(true);
  });
  it.each(['9783161484101', '4006381333931', '0306406153', '10000007', 'MB-0042', '', '03064X6152'])('%s ist keine ISBN', (text) => {
    expect(isIsbn(text)).toBe(false);
  });
  it('zehn reine Ziffern im Strichcode sind keine ISBN', () => {
    expect(isIsbnBarcode('0306406152')).toBe(false);
    expect(isIsbnBarcode('0-306-40615-2')).toBe(true);
    expect(isIsbnBarcode('9783161484100')).toBe(true);
  });
});

describe('Eingaben der Bücherverwaltung', () => {
  it.each(['1', '30', '200'])('akzeptiert die Anzahl %s', (text) => {
    expect(copiesQuantityProblem(text)).toBeUndefined();
  });
  it.each(['', '0', '201', '2,5', '-3', 'abc', '1e2'])('lehnt die Anzahl "%s" ab', (text) => {
    expect(copiesQuantityProblem(text)).toMatch(/Anzahl/);
  });

  it('prüft Titel und ISBN des Buchtitels', () => {
    expect(titleFormProblem('', '')).toMatch(/Titel/);
    expect(titleFormProblem('Mathe 7', '')).toBeUndefined();
    expect(titleFormProblem('Mathe 7', '978-3-16-148410-0')).toBeUndefined();
    expect(titleFormProblem('Mathe 7', '12345')).toMatch(/ISBN/);
    expect(titleFormProblem('x'.repeat(121), '')).toMatch(/höchstens 120/);
  });

  it('wandelt Bytes in base64 (auch große Dateien in Blöcken)', () => {
    expect(bytesToBase64(new TextEncoder().encode('Titel;Strichcode\n'))).toBe('VGl0ZWw7U3RyaWNoY29kZQo=');
    const big = new Uint8Array(100_000).fill(65);
    expect(atob(bytesToBase64(big))).toBe('A'.repeat(100_000));
  });
});

describe('Fehlertexte der Bücherverwaltung', () => {
  it('nennt zu bekannten Codes einen verständlichen Text', () => {
    expect(describeBooksFailure(failure(400, { code: 'isbn_not_copy_number' }), 'adopt')).toMatch(/ISBN/);
    expect(describeBooksFailure(failure(409, { code: 'number_taken' }), 'adopt')).toMatch(/bereits vergeben/);
    expect(describeBooksFailure(failure(409, { code: 'book_title_linked' }), 'title_delete')).toMatch(/Exemplare/);
    expect(describeBooksFailure(failure(409, { code: 'request_id_reused' }), 'copies_create')).toMatch(/Formular neu/);
    expect(describeBooksFailure(failure(404, { code: 'books_area_not_found' }), 'title_create')).toMatch(/Bücherverwaltung/);
  });
  it('fällt je Aktion auf einen allgemeinen Text zurück', () => {
    expect(describeBooksFailure(failure(500), 'copies_create')).toMatch(/Exemplare/);
    expect(describeBooksFailure(failure(500), 'import_commit')).toMatch(/übernommen/);
  });
});
