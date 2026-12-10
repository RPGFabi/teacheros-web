import { describe, expect, it } from 'vitest';
import { ACCOUNT_ACTION_NAMES, ACCOUNT_ACTION_SPECS } from './accountActions';

describe('Kontoaktionen', () => {
  it('nennen die Namen in der Reihenfolge der Abschnitte unter „Konto“', () => {
    expect(ACCOUNT_ACTION_NAMES).toEqual(['deactivate', 'revoke_sessions', 'reset_totp', 'reactivate', 'resync_login']);
  });

  it('beschreiben je Aktion Route, Beschriftung und Fehlertexte', () => {
    for (const name of ACCOUNT_ACTION_NAMES) {
      const spec = ACCOUNT_ACTION_SPECS[name];
      expect(spec.path).not.toBe('');
      expect(spec.label).not.toBe('');
      expect(spec.failure.fallback).not.toBe('');
      expect(spec.failure.permissionNotHeld).not.toBe('');
    }
  });
});
