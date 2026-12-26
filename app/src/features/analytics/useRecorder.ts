import { useRef, useState } from 'react';
import type { SessionRecorder } from '../../core/analytics/SessionRecorder';
import { recorder } from '../../state/appStore';
import { useFrameLoop } from '../../ui/motion';

/** Reads the recorder twice per second. The charts draw themselves and do not need this. */
export function useRecorder<Value>(read: (recorder: SessionRecorder) => Value): Value {
  const [value, setValue] = useState(() => read(recorder));
  const wait = useRef(0);
  useFrameLoop((delta) => {
    wait.current -= delta;
    if (wait.current > 0) return;
    wait.current = 0.5;
    setValue(() => read(recorder));
  });
  return value;
}
