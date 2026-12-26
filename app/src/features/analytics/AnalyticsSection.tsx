import styles from './AnalyticsSection.module.css';
import { PowerComparison } from '../power/PowerComparison';
import { DataStreamCard } from './DataStreamCard';
import { DirectionShare } from './DirectionShare';
import { EventList } from './EventList';
import { HistoryCharts } from './HistoryCharts';
import { SessionCard } from './SessionCard';

/** What the four sensors, the power model, the connection and the virtual farm did during this session. */
export function AnalyticsSection() {
  return (
    <div className={styles.layout}>
      <div className={styles.charts}>
        <SessionCard />
        <PowerComparison />
        <HistoryCharts />
      </div>
      <div className={styles.side}>
        <DataStreamCard />
        <DirectionShare />
        <EventList />
      </div>
    </div>
  );
}
