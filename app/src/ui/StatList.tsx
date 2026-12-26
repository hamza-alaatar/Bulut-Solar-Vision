import styles from './StatList.module.css';

export function StatList({ rows, testId }: { rows: [label: string, value: string | number][]; testId: string }) {
  return (
    <dl className={styles.list} data-testid={testId}>
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
