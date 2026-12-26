import { describe, expect, it } from 'vitest';
import type { ConnectionStatus } from '../../src/core/session/connectionStatus';
import { linkAdvice } from '../../src/core/session/linkAdvice';

const at = (status: ConnectionStatus, extra: Partial<Parameters<typeof linkAdvice>[0]> = {}) =>
  linkAdvice({ status, link: {}, counters: { accepted: 0, invalid: 0 }, lastRejection: null, address: '10.0.0.5', enabled: true, ...extra });

describe('connection advice', () => {
  it('stays silent while readings arrive', () => {
    expect(at('CONNECTED', { counters: { accepted: 9, invalid: 0 } })).toBeNull();
  });

  it('asks for the address first and never guesses one', () => {
    expect(at('NOT_CONFIGURED', { address: '' })?.title).toBe('No ESP32 address yet');
    expect(at('NOT_CONFIGURED', { enabled: false })?.title).toBe('Disconnected from 10.0.0.5');
  });

  it('tells the causes of a failed connection apart', () => {
    expect(at('RECONNECTING', { link: { reason: 'Connection timed out' } })?.title).toBe('No answer from 10.0.0.5');
    expect(at('RECONNECTING', { link: { reason: 'Connection closed' } })?.title).toBe('10.0.0.5 refused the connection');
    expect(at('RECONNECTING', { counters: { accepted: 40, invalid: 0 } })?.title).toBe('Connection to 10.0.0.5 lost');
    expect(at('DISCONNECTED')?.title).toBe('Connected, but no readings');
    expect(at('STALE', { counters: { accepted: 40, invalid: 0 } })?.title).toBe('Readings arrive late');
  });

  it('reminds the user that the router can change the address', () => {
    for (const reason of ['Connection timed out', 'Connection closed']) expect(at('RECONNECTING', { link: { reason } })?.steps.join()).toContain('The router can change it');
  });

  it('names an unknown data format instead of a network problem', () => {
    const advice = at('WAITING', { counters: { accepted: 0, invalid: 12 }, lastRejection: { reason: 'INVALID_SHAPE', detail: 'ldr is missing' } as never });
    expect(advice?.title).toBe('Unknown data format');
    expect(advice?.steps[0]).toContain('ldr is missing');
  });

  it('gives a next step for every problem', () => {
    for (const status of ['CONNECTING', 'WAITING', 'DELAYED', 'STALE', 'RECONNECTING', 'DISCONNECTED'] as const) expect(at(status)?.steps.length).toBeGreaterThan(0);
  });
});
