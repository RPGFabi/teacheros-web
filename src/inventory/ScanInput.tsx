import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Button, FormField, TextInput } from '@hoelzle/react-ui';

interface Props {
  /** Beschriftung des Feldes (auch der zugängliche Name). */
  label: string;
  /** Wird für jeden Code genau einmal aufgerufen (Handscanner: Ziffern, dann Enter). Der Code ist getrimmt und nicht leer. */
  onScan: (code: string) => void;
  /** Beschriftung des Knopfes für die Eingabe von Hand; ohne Angabe gibt es keinen Knopf (Enter genügt). */
  submitLabel?: string;
  placeholder?: string;
  disabled?: boolean;
  /** Weitere Quellen für denselben Code, z. B. der Kamera-Scan der Ausgabe (#89), neben dem Feld. */
  children?: ReactNode;
}

let nextId = 0;

/**
 * Eingabefeld für Strichcodes (Ticket #88; #89 baut die Kamera daran an). Ein Handscanner ist eine Tastatur: er tippt die
 * Ziffern und drückt Enter. Das Feld meldet den Code, leert sich sofort und behält den Fokus, damit der nächste Scan ohne
 * Mausklick ankommt; es wartet nicht auf die Antwort des Servers, die Reihenfolge der Scans bleibt Sache des Aufrufers.
 * Weitere Quellen (Kamera) rufen denselben `onScan` auf und stehen als `children` neben dem Feld.
 */
export default function ScanInput({ label, onScan, submitLabel, placeholder, disabled = false, children }: Props) {
  const [value, setValue] = useState('');
  const [id] = useState(() => `scan-input-${++nextId}`);

  // Der Fokus gehört dem Feld (das react-ui-TextInput reicht keinen Verweis durch, deshalb über die Kennung).
  const focus = () => document.getElementById(id)?.focus();

  // Beim Einblenden und wenn die Sperre endet, soll der nächste Scan im Feld landen.
  useEffect(() => {
    if (!disabled) document.getElementById(id)?.focus();
  }, [disabled, id]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const code = value.trim();
    setValue('');
    if (code !== '') onScan(code);
    focus();
  };

  return (
    <form onSubmit={submit}>
      <FormField label={label} htmlFor={id}>
        <TextInput id={id} value={value} disabled={disabled} autoComplete="off" autoCapitalize="off" spellCheck={false} placeholder={placeholder} onChange={(e) => setValue(e.target.value)} />
      </FormField>
      {submitLabel !== undefined && (
        <Button type="submit" disabled={disabled}>{submitLabel}</Button>
      )}
      {children}
    </form>
  );
}
