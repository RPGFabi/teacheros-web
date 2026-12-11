/** Fehlercode der API (`{error, code}`) aus einem fehlgeschlagenen Axios-Aufruf; `undefined` ohne Antwort oder Code. */
export function errorCode(err: unknown): string | undefined {
  const code = (err as { response?: { data?: { code?: unknown } } } | null | undefined)?.response?.data?.code;
  return typeof code === 'string' ? code : undefined;
}

/** Grund (`reason`) einer Fehlerantwort, etwa bei `account_inactive` / `account_disabled`; `undefined` ohne Antwort oder Grund. */
export function errorReason(err: unknown): string | undefined {
  const reason = (err as { response?: { data?: { reason?: unknown } } } | null | undefined)?.response?.data?.reason;
  return typeof reason === 'string' ? reason : undefined;
}

/** HTTP-Status einer Fehlerantwort; `undefined` ohne Antwort (Netzwerkfehler). */
export function errorStatus(err: unknown): number | undefined {
  const status = (err as { response?: { status?: unknown } } | null | undefined)?.response?.status;
  return typeof status === 'number' ? status : undefined;
}

/** Meldung (`error`) einer Fehlerantwort, wenn die API eine nennt; `undefined` ohne Antwort oder bei leerer Meldung. */
export function errorMessage(err: unknown): string | undefined {
  const message = (err as { response?: { data?: { error?: unknown } } } | null | undefined)?.response?.data?.error;
  return typeof message === 'string' && message !== '' ? message : undefined;
}

/** Der Rumpf einer Fehlerantwort, etwa mit Angaben wie `current_quantity` oder dem Ergebnis einer abgelehnten Übernahme; `undefined` ohne Antwort. Die Felder sind ungeprüft. */
export function errorData<T extends object>(err: unknown): Partial<T> | undefined {
  const data = (err as { response?: { data?: unknown } } | null | undefined)?.response?.data;
  return typeof data === 'object' && data !== null ? (data as Partial<T>) : undefined;
}

/** Texte einer Fehlerbehandlung: je Fehlercode der API und, wenn kein Code passt, je Aktion ein allgemeiner Text. */
export interface FailureTexts<A extends string> {
  codes: Record<string, string>;
  fallback: Record<A, string>;
  /**
   * Bei einem unbekannten Code mit diesem HTTP-Status zeigt die Seite die Meldung der API selbst (der Einwand eines
   * anderen Moduls kommt mit eigenem Code und deutscher Meldung).
   */
  showApiMessageOnStatus?: number;
}

/**
 * Verstaendlicher Text zu einer abgelehnten Anfrage: der Text zum Fehlercode, sonst auf Wunsch die Meldung der API, sonst der
 * allgemeine Text der Aktion. Das eine Muster hinter den `describe…Failure` der Seiten.
 */
export function describeFailure<A extends string>(err: unknown, action: A, texts: FailureTexts<A>): string {
  const code = errorCode(err);
  if (code !== undefined && Object.prototype.hasOwnProperty.call(texts.codes, code)) {
    return texts.codes[code];
  }
  if (texts.showApiMessageOnStatus !== undefined) {
    const message = errorMessage(err);
    if (errorStatus(err) === texts.showApiMessageOnStatus && message !== undefined) return message;
  }
  return texts.fallback[action];
}
