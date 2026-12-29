import { TestBed } from '@angular/core/testing';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { Ascent } from '../../../models/ascent';
import { selectInstanceSettingsState } from '../../../ngrx/selectors/instance-settings.selectors';
import { DowngradePipe } from './downgrade.pipe';

function ascent(gradeValue: number): Ascent {
  return {
    gradeValue,
    line: { authorGradeValue: 5, userGradeValue: 7 },
  } as unknown as Ascent;
}

describe('DowngradePipe', () => {
  let store: MockStore;
  let pipe: DowngradePipe;

  function setUserGrades(displayUserGrades: boolean): void {
    store.overrideSelector(selectInstanceSettingsState, {
      displayUserGrades,
    } as never);
    store.refreshState();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideMockStore()] });
    store = TestBed.inject(MockStore);
    setUserGrades(false);
    pipe = TestBed.runInInjectionContext(() => new DowngradePipe());
  });

  afterEach(() => pipe.ngOnDestroy());

  it('compares with the author grade', () => {
    expect(pipe.transform(ascent(4))).toBe(true);
    expect(pipe.transform(ascent(5))).toBe(false);
    expect(pipe.transform(ascent(6))).toBe(false);
  });

  it('compares with the user grade when the instance shows user grades', () => {
    setUserGrades(true);
    expect(pipe.transform(ascent(6))).toBe(true);
    expect(pipe.transform(ascent(7))).toBe(false);
  });
});
