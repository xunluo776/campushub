import { stripDangerousKeys } from '../sanitize';

// Unit tests for the body cleaner in middleware/sanitize.ts.
describe('stripDangerousKeys', () => {
  it('removes Mongo operator keys at any depth', () => {
    const input = {
      userId: { $ne: null },
      filter: { status: { $in: ['PENDING'] }, name: 'ok' },
      list: [{ $gt: 1, keep: 2 }],
    };

    expect(stripDangerousKeys(input)).toEqual({
      userId: {},
      filter: { status: {}, name: 'ok' },
      list: [{ keep: 2 }],
    });
  });

  it('removes dotted keys and prototype keys', () => {
    const input = JSON.parse(
      '{"a.b": 1, "__proto__": {"polluted": true}, "constructor": {"x": 1}, "prototype": 2, "ok": 3}',
    );

    const cleaned = stripDangerousKeys(input) as Record<string, unknown>;

    expect(cleaned).toEqual({ ok: 3 });
    expect(Object.prototype.hasOwnProperty.call(cleaned, '__proto__')).toBe(false);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('leaves normal values alone', () => {
    expect(stripDangerousKeys('text')).toBe('text');
    expect(stripDangerousKeys(5)).toBe(5);
    expect(stripDangerousKeys(null)).toBeNull();
    expect(stripDangerousKeys({ startTime: '2026-12-01T10:00:00Z' })).toEqual({
      startTime: '2026-12-01T10:00:00Z',
    });
  });
});
