import type { ReactNode } from 'react';
import styles from './GlassCard.module.css';

interface Props {
  title: string;
  aside?: ReactNode;
  className?: string | undefined;
  children: ReactNode;
}

export function GlassCard({ title, aside, className, children }: Props) {
  return (
    <section className={`${styles.card} ${className ?? ''}`} aria-label={title} data-covers-scene>
      <header className={styles.header}>
        <h2>{title}</h2>
        {aside}
      </header>
      {children}
    </section>
  );
}
