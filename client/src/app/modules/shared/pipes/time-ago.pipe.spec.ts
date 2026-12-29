import { TestBed } from '@angular/core/testing';
import { TranslocoService } from '@jsverse/transloco';
import { TimeAgoPipe } from './time-ago.pipe';

describe('TimeAgoPipe', () => {
  const now = new Date('2026-06-15T12:00:00Z').getTime();
  let pipe: TimeAgoPipe;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    TestBed.configureTestingModule({
      providers: [
        {
          provide: TranslocoService,
          useValue: {
            translate: (key: string, params?: { count: number }) =>
              params ? `${key}:${params.count}` : key,
          },
        },
      ],
    });
    pipe = TestBed.runInInjectionContext(() => new TimeAgoPipe());
  });

  afterEach(() => vi.useRealTimers());

  const ago = (ms: number) => new Date(now - ms);
  const MIN = 60_000;
  const HOUR = 60 * MIN;
  const DAY = 24 * HOUR;

  it.each([null, undefined, '', 'not a date'])('returns "" for %s', (v) => {
    expect(pipe.transform(v)).toBe('');
  });

  it('shows "now" under a minute and for future dates', () => {
    expect(pipe.transform(ago(59_000))).toBe('time.now');
    expect(pipe.transform(new Date(now + 10 * MIN))).toBe('time.now');
  });

  it.each([
    [MIN, 'time.minute:1'],
    [59 * MIN, 'time.minute:59'],
    [HOUR, 'time.hour:1'],
    [23 * HOUR, 'time.hour:23'],
    [DAY, 'time.day:1'],
    [29 * DAY, 'time.day:29'],
    [30 * DAY, 'time.month:1'],
    [359 * DAY, 'time.month:11'],
    [365 * DAY, 'time.year:1'],
    [3 * 365 * DAY, 'time.year:3'],
  ])('formats %i ms ago as %s', (ms, expected) => {
    expect(pipe.transform(ago(ms))).toBe(expected);
  });

  it('accepts timestamps and date strings', () => {
    expect(pipe.transform(now - 2 * HOUR)).toBe('time.hour:2');
    expect(pipe.transform(new Date(now - 3 * DAY).toISOString())).toBe(
      'time.day:3',
    );
  });

  // 360–364 days give months = 12, which skips the month branch, but
  // years = floor(days / 365) = 0, so the pipe renders "0 years ago".
  it('never renders zero years', () => {
    expect(pipe.transform(ago(360 * DAY))).toBe('time.year:1');
    expect(pipe.transform(ago(362 * DAY))).toBe('time.year:1');
    expect(pipe.transform(ago(364 * DAY))).toBe('time.year:1');
  });
});
