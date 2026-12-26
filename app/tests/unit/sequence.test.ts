import { describe, expect, it } from 'vitest';
import { checkSequence } from '../../src/core/session/sequence';

const last = { boot: 'a', seq: 100, up: 60_000 };

describe('sequence and restart detection', () => {
  it('accepts the first packet and the next one', () => {
    expect(checkSequence(null, { boot: 'a', seq: 57, up: 9 }, true)).toEqual({ accept: true, restarted: false, lost: 0 });
    expect(checkSequence(last, { boot: 'a', seq: 101, up: 60_050 }, true)).toEqual({ accept: true, restarted: false, lost: 0 });
  });

  it('counts a gap on a running link, but not across a reconnect', () => {
    expect(checkSequence(last, { boot: 'a', seq: 105, up: 60_250 }, true)).toMatchObject({ accept: true, lost: 4 });
    expect(checkSequence(last, { boot: 'a', seq: 900, up: 99_000 }, false)).toMatchObject({ accept: true, lost: 0 });
  });

  it('drops duplicates and late packets', () => {
    expect(checkSequence(last, last, true)).toEqual({ accept: false, reason: 'duplicate' });
    expect(checkSequence(last, { boot: 'a', seq: 98, up: 59_900 }, true)).toEqual({ accept: false, reason: 'out-of-order' });
  });

  it('detects a restart from a new boot id', () => {
    expect(checkSequence(last, { boot: 'b', seq: 100, up: 60_000 }, true)).toEqual({ accept: true, restarted: true, lost: 0 });
  });

  it('detects a restart when the firmware reuses its boot id', () => {
    expect(checkSequence(last, { boot: 'a', seq: 1, up: 50 }, true)).toEqual({ accept: true, restarted: true, lost: 0 });
    expect(checkSequence(last, { boot: 'a', seq: 100, up: 5_000 }, false)).toMatchObject({ restarted: true });
  });
});
