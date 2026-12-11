import { useId, type ReactNode } from 'react';

/** What a control must spread to be labelled, described and flagged by its Field. */
export interface FieldControlProps {
  id: string;
  'aria-describedby'?: string;
  'aria-invalid'?: true;
}

export interface FieldProps {
  label: ReactNode;
  /** Help shown under the label; announced with the control via aria-describedby. */
  hint?: ReactNode;
  /** A validation message for this control. Marks it invalid and is announced when it appears. */
  error?: ReactNode;
  className?: string;
  /** Render the control, spreading the props it receives onto it (`<input className="mtg-input" {...p} />`). */
  children: (control: FieldControlProps) => ReactNode;
}

/**
 * A label, one control, and its hint and error, wired together so each app
 * stops hand-writing `htmlFor` / `aria-describedby` pairs (and forgetting
 * `aria-invalid`). The control stays the caller's — a text input, a textarea
 * or a select all fit — so the field decides the wiring, not the widget.
 */
export function Field({ label, hint, error, className, children }: FieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ');
  const control: FieldControlProps = { id };
  if (describedBy) control['aria-describedby'] = describedBy;
  if (error) control['aria-invalid'] = true;
  return (
    <div className={className ? `mtg-field ${className}` : 'mtg-field'}>
      <label className="mtg-field-label" htmlFor={id}>
        {label}
      </label>
      {hint ? (
        <p className="mtg-field-hint" id={hintId}>
          {hint}
        </p>
      ) : null}
      {children(control)}
      {error ? (
        <p className="mtg-field-error" id={errorId} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
