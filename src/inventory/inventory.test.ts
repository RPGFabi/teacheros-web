import { AxiosError } from 'axios';
import { describe, expect, it } from 'vitest';
import { apiQuantity, areaFormProblem, describeInventoryFailure, formatQuantity, quantityProblem, requiredTextProblem, withdrawalProblem } from './inventory';

const failure = (status: number, data?: Record<string, unknown>) =>
  new AxiosError('x', 'ERR_BAD_REQUEST', undefined, null, { data: data ?? {}, status, statusText: '', headers: {}, config: {} as never });

describe('Pruefung der Eingaben', () => {
  it('verlangt Pflichttexte von 1 bis zur Obergrenze und zaehlt Zeichen statt Bytes', () => {
    expect(requiredTextProblem('  ', 'einen Namen', 60)).toBe('Bitte geben Sie einen Namen an.');
    expect(requiredTextProblem('Chemie', 'einen Namen', 60)).toBeUndefined();
    expect(requiredTextProblem('ä'.repeat(60), 'einen Namen', 60)).toBeUndefined();
    expect(requiredTextProblem('ä'.repeat(61), 'einen Namen', 60)).toMatch(/höchstens 60 Zeichen/);
  });

  it.each([
    ['teachers', 'teachers', undefined],
    ['teachers', 'managers', undefined],
    ['selected', 'selected', undefined],
    ['selected', 'teachers', 'weiter gefasst'],
    ['managers', 'selected', 'weiter gefasst']
  ] as const)('Sichtbarkeit %s mit Entnahmerecht %s: %s', (visibility, withdrawal, problem) => {
    const result = withdrawalProblem(visibility, withdrawal);
    if (problem === undefined) expect(result).toBeUndefined();
    else expect(result).toMatch(problem);
  });

  it('prueft das Bereichsformular auf Namen und Entnahmerecht', () => {
    expect(areaFormProblem('', 'teachers', 'teachers')).toMatch(/Namen/);
    expect(areaFormProblem('Chemie', 'managers', 'teachers')).toMatch(/Sichtbarkeit/);
    expect(areaFormProblem('Chemie', 'teachers', 'managers')).toBeUndefined();
  });

  it.each(['0', '12', '1,5', '1.5', '0,001', '99999999999,999'])('akzeptiert die Menge %s', (text) => {
    expect(quantityProblem(text)).toBeUndefined();
  });

  it.each(['', 'abc', '-1', '1,2345', '1,', ',5', '1e3', '1 2'])('lehnt die Menge "%s" ab', (text) => {
    expect(quantityProblem(text)).toMatch(/Menge/);
  });

  it('verlangt bei Zugang und Austragen eine Menge groesser als 0', () => {
    expect(quantityProblem('0', { allowZero: false })).toBe('Die Menge muss größer als 0 sein.');
    expect(quantityProblem('0,000', { allowZero: false })).toBe('Die Menge muss größer als 0 sein.');
    expect(quantityProblem('0,5', { allowZero: false })).toBeUndefined();
  });

  it('wandelt Mengen zwischen Anzeige (Komma) und API (Punkt)', () => {
    expect(formatQuantity('1.500')).toBe('1,500');
    expect(apiQuantity(' 1,5 ')).toBe('1.5');
  });
});

describe('Fehlertexte', () => {
  it.each([
    ['books_area_exists', 409, /höchstens eine/],
    ['area_not_found', 404, /nicht sehen/],
    ['item_linked', 409, /stattdessen aus/],
    ['item_on_loan', 409, /zuerst zurück/],
    ['stock_linked', 409, /bebucht/],
    ['storage_location_linked', 409, /nichts mehr dort/],
    ['forbidden', 403, /Verantwortliche/]
  ])('%s (%i) hat einen eigenen Text', (code, status, text) => {
    expect(describeInventoryFailure(failure(status, { error: 'x', code }), 'create')).toMatch(text);
  });

  it('nennt bei zu grosser Abbuchung die aktuelle Menge und Einheit aus der Antwort', () => {
    const text = describeInventoryFailure(failure(409, { error: 'x', code: 'stock_insufficient', current_quantity: '2.500', requested_quantity: '5.000', unit: 'kg' }), 'discard');
    expect(text).toBe('Vom Bestand ist nicht so viel vorhanden: Aktuell sind 2,500 kg da. Bitte geben Sie eine kleinere Menge an.');
  });

  it('faellt ohne Menge in der Antwort auf einen allgemeinen Satz zurueck', () => {
    expect(describeInventoryFailure(failure(409, { error: 'x', code: 'stock_insufficient' }), 'discard')).toBe('Vom Bestand ist nicht so viel vorhanden.');
  });

  it('nutzt ohne bekannten Code den Text zur Aktion', () => {
    expect(describeInventoryFailure(failure(500), 'receipt')).toMatch(/Der Zugang konnte nicht gebucht werden/);
    expect(describeInventoryFailure(failure(500), 'area_delete')).toMatch(/Inventarbereich konnte nicht gelöscht/);
  });
});
