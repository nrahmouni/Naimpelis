import { describe, expect, it } from 'vitest';
import {
  formatLocalDateKey,
  formatLocalKickoffDateLabel,
  formatLocalKickoffTime,
  formatMinutesUntilKickoff,
} from '../src/utils/localMatchTime';

describe('localMatchTime', () => {
  it('formats kickoffMs in the requested timezone without treating fallbackTime as a timezone', () => {
    // 2026-12-12T17:30:00Z is 18:30 in Europe/Madrid (CET, UTC+1)
    const kickoffMs = Date.parse('2026-12-12T17:30:00Z');
    expect(formatLocalKickoffTime(kickoffMs, '17:30', 'Europe/Madrid')).toBe('18:30');
    expect(formatLocalKickoffTime('2026-12-12T17:30:00Z', '18:30', 'Europe/Madrid')).toBe('18:30');
    expect(formatLocalKickoffTime(kickoffMs, '18:30', 'Atlantic/Canary')).toBe('17:30');
  });

  it('uses fallbackTime when kickoffSource is missing or invalid', () => {
    expect(formatLocalKickoffTime(undefined, '18:30', 'Europe/Madrid')).toBe('18:30');
    expect(formatLocalKickoffTime('', '21:00', 'Europe/Madrid')).toBe('21:00');
    expect(formatLocalKickoffTime(null, '', 'Europe/Madrid')).toBe('--:--');
  });

  it('formats YYYYMMDD date keys in local timezone', () => {
    expect(formatLocalDateKey('2026-12-12T23:30:00Z', 'Europe/Madrid')).toBe('20261213');
    expect(formatLocalDateKey('2026-12-12T17:30:00Z', 'Europe/Madrid')).toBe('20261212');
  });

  it('formats kickoff date label with fallback, nowMs, and timezone', () => {
    const nowMs = Date.parse('2026-12-12T15:09:00Z');
    const todayMatchMs = Date.parse('2026-12-12T17:30:00Z');
    const tomorrowMatchMs = Date.parse('2026-12-13T20:00:00Z');
    expect(formatLocalKickoffDateLabel(todayMatchMs, '12 dic', nowMs, 'Europe/Madrid')).toBe('Hoy');
    expect(formatLocalKickoffDateLabel(tomorrowMatchMs, '13 dic', nowMs, 'Europe/Madrid')).toBe('Mañana');
    expect(formatLocalKickoffDateLabel(undefined, 'Mar, 15/12', nowMs, 'Europe/Madrid')).toBe('Mar, 15/12');
  });

  it('computes countdown from Unix ms timestamp and hides countdown for past matches', () => {
    const nowMs = Date.parse('2026-12-12T15:10:00Z');
    const kickoffMs = Date.parse('2026-12-12T17:30:00Z'); // 2h 20m ahead
    expect(formatMinutesUntilKickoff(kickoffMs, nowMs)).toBe('En 2h 20m');
    expect(formatMinutesUntilKickoff(nowMs - 60_000, nowMs)).toBe('');
  });
});
