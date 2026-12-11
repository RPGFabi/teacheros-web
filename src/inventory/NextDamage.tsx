import { useCallback, useRef, useState } from 'react';
import { FormField, TextInput } from '@hoelzle/react-ui';
import { MAX_DAMAGE_LENGTH } from './damages';

/**
 * Der Schadenstext zum nächsten gescannten Buch (Ticket #89), für Ausgabe und Rückgabe gleich: Er gehört zu dem Scan, bei dem er
 * entnommen wird ({@link NextDamage.take}, beim Scan, nicht erst wenn die Warteschlange den Scan abarbeitet), und das Feld ist danach
 * sofort frei für das nächste Buch. Scheitert der Scan, kommt der Text zurück ({@link NextDamage.restore}), aber nur, wenn
 * inzwischen nichts Neues getippt wurde: Text, den die Person schon für das nächste Buch eingegeben hat, wird nie überschrieben.
 */
export interface NextDamage {
  text: string;
  setText: (text: string) => void;
  /** Entnimmt den Text für den Scan, der jetzt passiert (getrimmt, leer = kein Schaden), und leert das Feld. */
  take: () => string;
  /** Stellt den Text eines gescheiterten Scans wieder her, wenn das Feld leer ist. */
  restore: (text: string) => void;
  tooLong: boolean;
}

export function useNextDamage(): NextDamage {
  const [text, setText] = useState('');
  // Der Wert, wie er jetzt gilt: zwei Scans im selben Augenblick dürfen den Text nicht beide entnehmen.
  const current = useRef('');
  const update = useCallback((next: string) => {
    current.current = next;
    setText(next);
  }, []);
  const take = useCallback(() => {
    const taken = current.current.trim();
    if (taken !== '') update('');
    return taken;
  }, [update]);
  const restore = useCallback(
    (taken: string) => {
      if (taken !== '' && current.current === '') update(taken);
    },
    [update]
  );
  return { text, setText: update, take, restore, tooLong: text.trim().length > MAX_DAMAGE_LENGTH };
}

/** Das Eingabefeld zum Schadenstext des nächsten Buchs mit Hinweisen; `label` und `hint` nennen, wessen Schaden es ist. */
export function NextDamageField({ damage, id, label, hint }: { damage: NextDamage; id: string; label: string; hint: string }) {
  return (
    <>
      <FormField label={label} htmlFor={id}>
        <TextInput id={id} value={damage.text} onChange={(e) => damage.setText(e.target.value)} placeholder="z. B. Einband gerissen" />
      </FormField>
      <p>{hint}</p>
      {damage.tooLong && <p role="alert">Bitte beschreiben Sie den Schaden mit höchstens {MAX_DAMAGE_LENGTH} Zeichen.</p>}
    </>
  );
}
