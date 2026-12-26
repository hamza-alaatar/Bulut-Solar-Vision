import { useId, type CSSProperties, type ReactNode } from 'react';
import styles from './controls.module.css';

export interface Option<Id extends string | number> {
  id: Id;
  label: string;
  /** Full name when the visible label is an abbreviation. */
  name?: string;
}

/** A few exclusive choices in one row. Real radio buttons, so the keyboard works as expected. */
export function Segmented<Id extends string | number>({ label, options, value, onChange }: { label: string; options: readonly Option<Id>[]; value: Id; onChange: (id: Id) => void }) {
  const name = useId();
  return (
    <div className={styles.segmented} role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <label key={option.id}>
          <input type="radio" name={name} aria-label={option.name ?? option.label} checked={option.id === value} onChange={() => onChange(option.id)} />
          <span>{option.label}</span>
        </label>
      ))}
    </div>
  );
}

interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (value: number) => string;
  onChange: (value: number) => void;
  hint?: string;
  /** Labels under the track, evenly spread. */
  scale?: readonly string[];
}

export function Slider({ label, value, min, max, step, format, onChange, hint, scale }: SliderProps) {
  const id = useId();
  // The fill starts at zero when the range has two sides, otherwise at the left end.
  const position = (at: number) => ((at - min) / (max - min)) * 100;
  const start = min < 0 ? position(0) : 0;
  const end = position(Math.min(max, Math.max(min, value)));
  return (
    <div className={styles.slider}>
      <label htmlFor={id}>
        {label} <output>{format(value)}</output>
      </label>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={format(value)}
        style={{ '--from': `${Math.min(start, end)}%`, '--to': `${Math.max(start, end)}%` } as CSSProperties}
        onChange={(event) => onChange(event.target.valueAsNumber)}
      />
      {scale && (
        <p className={styles.scale} data-ends={scale.length === 2} aria-hidden="true">
          {scale.map((text, i) => (
            <span key={i}>{text}</span>
          ))}
        </p>
      )}
      {hint && <p className={styles.hint}>{hint}</p>}
    </div>
  );
}

export function Select<Id extends string>({ label, options, value, onChange, hint }: { label: string; options: readonly Option<Id>[]; value: Id; onChange: (id: Id) => void; hint?: string | undefined }) {
  const id = useId();
  return (
    <div className={styles.select}>
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(event) => onChange(event.target.value as Id)}>
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>
      {hint && <p className={styles.hint}>{hint}</p>}
    </div>
  );
}

export function Toggle({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (checked: boolean) => void; hint?: string }) {
  return (
    <label className={styles.toggle}>
      <input type="checkbox" role="switch" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span>
        {label}
        {hint && <small>{hint}</small>}
      </span>
    </label>
  );
}

export function Warning({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    <p className={styles.warning} role="status" data-testid={testId}>
      {children}
    </p>
  );
}
