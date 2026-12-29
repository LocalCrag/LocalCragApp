import { ChangeDetectorRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MinutesRemainingPipe } from './minutes-remaining.pipe';

describe('MinutesRemainingPipe', () => {
  const now = new Date('2026-06-15T12:00:00Z').getTime();
  let pipe: MinutesRemainingPipe;
  let markForCheck: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    markForCheck = vi.fn();
    TestBed.configureTestingModule({
      providers: [{ provide: ChangeDetectorRef, useValue: { markForCheck } }],
    });
    pipe = TestBed.runInInjectionContext(() => new MinutesRemainingPipe());
  });

  afterEach(() => {
    pipe.ngOnDestroy();
    vi.useRealTimers();
  });

  it('returns "" for null', () => {
    expect(pipe.transform(null as unknown as Date)).toBe('');
  });

  it('throws for non-dates', () => {
    expect(() => pipe.transform('2026-01-01' as unknown as Date)).toThrow(
      'MinutesRemainingPipe works only with Dates',
    );
  });

  it('rounds up and counts down on each full minute', () => {
    const target = new Date(now + 150_000);
    expect(pipe.transform(target)).toBe('3 Minuten');
    expect(markForCheck).toHaveBeenCalled();

    vi.advanceTimersByTime(30_000);
    expect(pipe.transform(target)).toBe('2 Minuten');

    vi.advanceTimersByTime(60_000);
    expect(pipe.transform(target)).toBe('1 Minute');
  });

  it('restarts the countdown for a new date', () => {
    pipe.transform(new Date(now + 10 * 60_000));
    expect(pipe.transform(new Date(now + 60_000))).toBe('1 Minute');
  });

  it('stops updating after destroy', () => {
    const target = new Date(now + 150_000);
    pipe.transform(target);
    pipe.ngOnDestroy();
    markForCheck.mockClear();
    vi.advanceTimersByTime(120_000);
    expect(markForCheck).not.toHaveBeenCalled();
    expect(pipe.transform(target)).toBe('3 Minuten');
  });
});
