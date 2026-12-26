import { GlassCard } from './GlassCard';
import styles from './SectionNotice.module.css';

/** Takes the place of a page that failed. The rest of the application keeps running. */
export function SectionNotice({ title, text }: { title: string; text: string }) {
  return (
    <GlassCard title={title} className={styles.card}>
      <p>{text}</p>
    </GlassCard>
  );
}
