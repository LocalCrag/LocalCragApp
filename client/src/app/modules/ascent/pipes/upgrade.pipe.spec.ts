import { TestBed } from '@angular/core/testing';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { Ascent } from '../../../models/ascent';
import { selectInstanceSettingsState } from '../../../ngrx/selectors/instance-settings.selectors';
import { UpgradePipe } from './upgrade.pipe';

function ascent(gradeValue: number): Ascent {
  return {
    gradeValue,
    line: { authorGradeValue: 5, userGradeValue: 7 },
  } as unknown as Ascent;
}

describe('UpgradePipe', () => {
  let store: MockStore;
  let pipe: UpgradePipe;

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
    pipe = TestBed.runInInjectionContext(() => new UpgradePipe());
  });

  afterEach(() => pipe.ngOnDestroy());

  it('compares with the author grade', () => {
    expect(pipe.transform(ascent(6))).toBe(true);
    expect(pipe.transform(ascent(5))).toBe(false);
    expect(pipe.transform(ascent(4))).toBe(false);
  });

  it('compares with the user grade when the instance shows user grades', () => {
    setUserGrades(true);
    expect(pipe.transform(ascent(6))).toBe(false);
    expect(pipe.transform(ascent(8))).toBe(true);
  });
});
