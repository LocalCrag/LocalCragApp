import { ApplicationInitStatus } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
  Router,
} from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { config, of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { FaDefaultFormat } from '../../../enums/fa-default-format';
import { LineType } from '../../../enums/line-type';
import { StartingPosition } from '../../../enums/starting-position';
import { Area } from '../../../models/area';
import { CLOSED_PROJECT_GRADE_VALUE, Line } from '../../../models/line';
import { Grade, Scale } from '../../../models/scale';
import { User } from '../../../models/user';
import { toastNotification } from '../../../ngrx/actions/notifications.actions';
import { initialInstanceSettingsState } from '../../../ngrx/reducers/instance-settings.reducers';
import { LanguageService } from '../../../services/core/language.service';
import { PageTitleService } from '../../../services/core/page-title.service';
import { AreasService } from '../../../services/crud/areas.service';
import { ClosureStateService } from '../../../services/crud/closure-state.service';
import { LinesService } from '../../../services/crud/lines.service';
import { ScalesService } from '../../../services/crud/scales.service';
import {
  ConfirmDialogOptions,
  ConfirmDialogService,
} from '../../shared/components/confirm-dialog/confirm-dialog.service';
import { LineFormComponent } from './line-form.component';

const FB_GRADES: Grade[] = [
  { name: 'CLOSED_PROJECT', value: -2 },
  { name: 'OPEN_PROJECT', value: -1 },
  { name: '6A', value: 10 },
  { name: '6B', value: 12 },
  { name: '7A', value: 16 },
];

function scale(
  name: string,
  lineType: LineType,
  isDefault = false,
  grades: Grade[] = FB_GRADES,
): Scale {
  return { name, lineType, isDefault, grades } as Scale;
}

const HUECO_GRADES: Grade[] = [
  { name: 'V0', value: 1 },
  { name: 'V5', value: 20 },
];

const SCALES: Scale[] = [
  scale('Hueco', LineType.BOULDER, false, HUECO_GRADES),
  scale('FB', LineType.BOULDER, true),
  scale('UIAA', LineType.SPORT),
  scale('French', LineType.SPORT, true),
];

function area(): Area {
  const a = new Area();
  a.id = 'area-id';
  a.slug = 'area';
  a.secret = true;
  return a;
}

function existingLine(overrides: Partial<Line> = {}): Line {
  const line = new Line();
  line.id = 'line-id';
  line.slug = 'the-line';
  line.name = 'The Line';
  line.type = LineType.BOULDER;
  line.gradeScale = 'FB';
  line.authorGradeValue = 12;
  line.publicationStatus = 'published';
  line.createdById = 'someone';
  line.ascentCount = 0;
  line.videos = [];
  line.closureSchedules = [];
  line.faYear = 2010;
  line.faDate = null;
  line.startingPosition = StartingPosition.STAND;
  return Object.assign(line, overrides);
}

type RenderOptions = {
  lineSlug?: string;
  line?: Line;
  lineError?: unknown;
  scalesError?: unknown;
  moderator?: boolean;
  userId?: string;
  suggestProjectClimbed?: boolean;
  drawOnTopoImage?: string;
  settings?: Partial<typeof initialInstanceSettingsState>;
};

describe('LineFormComponent', () => {
  let fixture: ComponentFixture<LineFormComponent>;
  let component: LineFormComponent;
  let linesService: {
    getLine: Mock;
    createLine: Mock;
    updateLine: Mock;
    deleteLine: Mock;
    findByName: Mock;
  };
  let scalesService: { getScales: Mock; getScale: Mock };
  let navigate: Mock;
  let dispatch: Mock;
  let confirmOptions: ConfirmDialogOptions | undefined;

  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  async function render(options: RenderOptions = {}) {
    linesService = {
      getLine: vi.fn(() =>
        options.lineError
          ? throwError(() => options.lineError)
          : of(options.line ?? existingLine()),
      ),
      createLine: vi.fn((line: Line) => {
        const created = new Line();
        created.id = 'new-line-id';
        created.slug = 'new-line';
        created.name = line.name;
        return of(created);
      }),
      updateLine: vi.fn((line: Line) => of(line)),
      deleteLine: vi.fn(() => of(null)),
      findByName: vi.fn(() => of([])),
    };
    scalesService = {
      getScales: vi.fn(() =>
        options.scalesError
          ? throwError(() => options.scalesError)
          : of(SCALES.map((s) => ({ ...s }))),
      ),
      getScale: vi.fn((type: LineType, name: string) =>
        of(SCALES.find((s) => s.lineType === type && s.name === name)),
      ),
    };
    confirmOptions = undefined;
    const user = Object.assign(new User(), {
      id: options.userId ?? 'me',
      moderator: options.moderator ?? true,
    });
    await TestBed.configureTestingModule({
      imports: [
        LineFormComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideRouter([]),
        provideMockStore({
          initialState: {
            auth: { authResolved: true, user },
            instanceSettings: {
              ...initialInstanceSettingsState,
              ...options.settings,
            },
          },
        }),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              data: { suggestProjectClimbed: !!options.suggestProjectClimbed },
              paramMap: convertToParamMap({
                'crag-slug': 'crag',
                'sector-slug': 'sector',
                'area-slug': 'area',
                ...(options.lineSlug ? { 'line-slug': options.lineSlug } : {}),
              }),
              queryParamMap: convertToParamMap(
                options.drawOnTopoImage
                  ? { drawOnTopoImage: options.drawOnTopoImage }
                  : {},
              ),
            },
          },
        },
        { provide: LinesService, useValue: linesService },
        { provide: AreasService, useValue: { getArea: () => of(area()) } },
        {
          provide: ClosureStateService,
          useValue: { getAreaClosureState: () => of(null) },
        },
        { provide: ScalesService, useValue: scalesService },
        {
          provide: LanguageService,
          useValue: { renderedLanguage$: of(true), calculatedLanguage: 'en' },
        },
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
        {
          provide: ConfirmDialogService,
          useValue: {
            open: (o: ConfirmDialogOptions) => {
              confirmOptions = o;
            },
          },
        },
      ],
    }).compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    navigate = vi
      .spyOn(TestBed.inject(Router), 'navigate')
      .mockResolvedValue(true) as Mock;
    dispatch = vi.spyOn(TestBed.inject(MockStore), 'dispatch') as Mock;
    fixture = TestBed.createComponent(LineFormComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function form() {
    return component.lineForm;
  }

  function created(): Line {
    return linesService.createLine.mock.lastCall![0];
  }

  describe('create', () => {
    it('offers only line types that have scales and selects the default boulder scale', async () => {
      await render();
      expect(component.typeOptions()!.map((o) => o.value)).toEqual([
        LineType.BOULDER,
        LineType.SPORT,
      ]);
      expect(form().get('type')!.value).toBe(LineType.BOULDER);
      expect(form().get('scale')!.value).toBe('FB');
      expect(component.scaleOptions()!.map((o) => o.value)).toEqual([
        'FB',
        'Hueco',
      ]);
      expect(scalesService.getScale).toHaveBeenCalledWith(
        LineType.BOULDER,
        'FB',
      );
      expect(component.grades()!.map((g) => g.value)).toEqual([
        -2, -1, 10, 12, 16,
      ]);
      expect(component.editMode()).toBe(false);
    });

    it('inherits the secret flag from the parent area', async () => {
      await render();
      expect(form().get('secret')!.value).toBe(true);
    });

    it('uses instance defaults for starting position and gym arrow color', async () => {
      await render({
        settings: {
          gymMode: true,
          arrowColor: '#ff0000',
          defaultStartingPosition: 'SIT' as never,
        },
      });
      expect(form().get('startingPosition')!.value).toBe('SIT');
      expect(form().get('color')!.value).toBe('#ff0000');
    });

    it('hides closed projects when the instance disables them', async () => {
      await render({ settings: { noClosedProjects: true } });
      expect(component.grades()!.map((g) => g.value)).not.toContain(-2);
    });

    it('switching to sport picks the sport default scale and resets the grade', async () => {
      await render();
      form().get('grade')!.setValue(12);
      form().get('type')!.setValue(LineType.SPORT);
      expect(form().get('scale')!.value).toBe('French');
      expect(form().get('grade')!.value).toBeNull();
    });

    it('clears bolting info when leaving the sport type', async () => {
      await render();
      form().get('type')!.setValue(LineType.SPORT);
      form().patchValue({ bolter: 'Bob', boltDate: new Date(2020, 1, 1) });
      form().get('type')!.setValue(LineType.BOULDER);
      expect(form().get('bolter')!.value).toBeNull();
      expect(form().get('boltDate')!.value).toBeNull();
    });

    it('requires a name and a grade', async () => {
      await render();
      component.saveLine();
      expect(linesService.createLine).not.toHaveBeenCalled();
      expect(form().get('name')!.hasError('required')).toBe(true);
      expect(form().get('grade')!.hasError('required')).toBe(true);
      expect(form().get('name')!.touched).toBe(true);
      form().patchValue({ name: 'x'.repeat(121) });
      expect(form().get('name')!.hasError('maxlength')).toBe(true);
    });

    it('creates the line, drops sport-only fields and returns to the line list', async () => {
      await render();
      form().patchValue({
        name: 'Crimpfest',
        grade: 12,
        bolter: 'ignored',
        crimps: true,
        faName: 'Alice',
        faYear: new Date(2015, 6, 15),
        closureSchedules: [{ id: 'c' }],
      });
      component.saveLine();
      const line = created();
      expect(linesService.createLine.mock.lastCall![1]).toBe('area');
      expect(line.name).toBe('Crimpfest');
      expect(line.type).toBe(LineType.BOULDER);
      expect(line.gradeScale).toBe('FB');
      expect(line.authorGradeValue).toBe(12);
      expect(line.bolter).toBeNull();
      expect(line.crimps).toBe(true);
      expect(line.faYear).toBe(2015);
      expect(line.faDate).toBeNull();
      expect(line.faName).toBe('Alice');
      expect(line.assumedGradeMin).toBeNull();
      expect(line.projectOwner).toBeNull();
      expect(line.projectClosedSince).toBeNull();
      expect(line.closureSchedules).toEqual([{ id: 'c' }]);
      expect(dispatch).toHaveBeenCalledWith(toastNotification('LINE_CREATED'));
      expect(navigate).toHaveBeenCalledWith([
        '/topo',
        'crag',
        'sector',
        'area',
        'lines',
      ]);
    });

    it('leaves the loading state when creating fails', async () => {
      await render();
      form().patchValue({ name: 'New line', grade: 12 });
      linesService.createLine.mockReturnValueOnce(
        throwError(() => new HttpErrorResponse({ status: 400 })),
      );
      component.saveLine();
      expect(linesService.createLine).toHaveBeenCalledTimes(1);
      expect(component.loadingState()).toBe(component.loadingStates.DEFAULT);
      expect(navigate).not.toHaveBeenCalled();
    });

    it('keeps bolting info for sport lines', async () => {
      await render();
      form().get('type')!.setValue(LineType.SPORT);
      form().patchValue({ name: 'Bolts', grade: 12, bolter: 'Bob' });
      component.saveLine();
      expect(created().bolter).toBe('Bob');
      expect(created().gradeScale).toBe('French');
    });

    it('does not send closure schedules for non-moderators', async () => {
      await render({ moderator: false });
      form().patchValue({
        name: 'Line',
        grade: 10,
        closureSchedules: [{ id: 'c' }],
      });
      component.saveLine();
      expect(created().closureSchedules).not.toEqual([{ id: 'c' }]);
    });

    it('sends the FA date only in date format', async () => {
      await render({ settings: { faDefaultFormat: FaDefaultFormat.DATE } });
      const date = new Date(2020, 3, 4);
      form().patchValue({ name: 'Line', grade: 10, faDate: date });
      component.saveLine();
      expect(created().faDate).toBe(date);
      expect(created().faYear).toBeNull();
    });

    it('toggles the FA format and clears the year', async () => {
      await render();
      form().patchValue({ faYear: new Date(2000, 1, 1) });
      component.toggleFaFormat();
      expect(component.faFormat()).toBe(FaDefaultFormat.DATE);
      expect(form().get('faYear')!.value).toBeNull();
      component.toggleFaFormat();
      expect(component.faFormat()).toBe(FaDefaultFormat.YEAR);
    });

    it('continues to drawing the path when opened from a topo image', async () => {
      await render({ drawOnTopoImage: 'topo-1' });
      form().patchValue({ name: 'Line', grade: 10 });
      component.saveLine();
      expect(navigate).toHaveBeenCalledWith(
        [
          '/topo',
          'crag',
          'sector',
          'area',
          'topo-images',
          'topo-1',
          'edit-line-paths',
        ],
        { queryParams: { line: 'new-line-id' } },
      );
    });

    it('cancel returns to the topo image or the line list', async () => {
      await render({ drawOnTopoImage: 'topo-1' });
      component.cancel();
      expect(navigate).toHaveBeenCalledWith(
        ['/topo', 'crag', 'sector', 'area', 'topo-images'],
        { fragment: 'topo-1' },
      );
    });

    it('toggles the rating when the same star is chosen twice', async () => {
      await render();
      component.setRating(3);
      expect(form().get('rating')!.value).toBe(3);
      component.setRating(3);
      expect(form().get('rating')!.value).toBeNull();
    });
  });

  describe('projects', () => {
    beforeEach(async () => {
      await render();
      form().patchValue({
        name: 'Project',
        faName: 'Nobody',
        faYear: new Date(2001, 1, 1),
      });
    });

    it('disables and clears first-ascent inputs for a project grade', () => {
      form().get('grade')!.setValue(-1);
      expect(component.faInputsDisabled).toBe(true);
      expect(form().get('faName')!.disabled).toBe(true);
      expect(form().get('faName')!.value).toBeNull();
      expect(form().get('faYear')!.value).toBeNull();
      component.toggleFaFormat();
      expect(component.faFormat()).toBe(FaDefaultFormat.YEAR);

      form().get('grade')!.setValue(10);
      expect(form().get('faName')!.enabled).toBe(true);
    });

    it('offers assumed grade bounds from real grades only', () => {
      form().get('grade')!.setValue(-1);
      expect(component.showAssumedGradeBounds).toBe(true);
      expect(component.assumedGradeMinOptions.map((g) => g.value)).toEqual([
        10, 12, 16,
      ]);
      form().get('assumedGradeMin')!.setValue(12);
      expect(component.assumedGradeMaxOptions.map((g) => g.value)).toEqual([
        12, 16,
      ]);
      form().get('assumedGradeMax')!.setValue(12);
      expect(component.assumedGradeMinOptions.map((g) => g.value)).toEqual([
        10, 12,
      ]);
    });

    it('requires both assumed bounds in the right order', () => {
      form().get('grade')!.setValue(-1);
      form().get('assumedGradeMin')!.setValue(12);
      expect(form().hasError('assumedGradeIncomplete')).toBe(true);
      form().get('assumedGradeMax')!.setValue(10);
      expect(form().hasError('assumedGradeOrder')).toBe(true);
      component.saveLine();
      expect(linesService.createLine).not.toHaveBeenCalled();
      form().get('assumedGradeMax')!.setValue(16);
      expect(form().valid).toBe(true);
      component.saveLine();
      expect(created().assumedGradeMin).toBe(12);
      expect(created().assumedGradeMax).toBe(16);
      expect(created().faName).toBeNull();
    });

    it('drops assumed bounds once the line gets a real grade', () => {
      form().get('grade')!.setValue(-1);
      form().patchValue({ assumedGradeMin: 10, assumedGradeMax: 12 });
      form().get('grade')!.setValue(16);
      expect(form().get('assumedGradeMin')!.value).toBeNull();
      expect(form().get('assumedGradeMax')!.value).toBeNull();
    });

    it('a closed project starts its claim today and keeps a free-text owner', () => {
      form().get('grade')!.setValue(CLOSED_PROJECT_GRADE_VALUE);
      expect(component.showClosedProjectClaim).toBe(true);
      const since: Date = form().get('projectClosedSince')!.value;
      expect(since.toDateString()).toBe(new Date().toDateString());

      component.setProjectOwnerName('Bob');
      component.saveLine();
      expect(created().projectOwner).toBe('Bob');
      expect(created().projectOwnerUser).toBeNull();
      expect(created().projectClosedSince).toBe(since);
    });

    it('a registered project owner replaces the free-text owner', () => {
      form().get('grade')!.setValue(CLOSED_PROJECT_GRADE_VALUE);
      component.setProjectOwnerName('Bob');
      const owner = Object.assign(new User(), { id: 'u1' });
      component.setProjectOwnerUser(owner);
      expect(form().get('projectOwner')!.value).toBeNull();
      component.saveLine();
      expect(created().projectOwnerUser).toBe(owner);
      expect(created().projectOwner).toBeNull();
    });

    it('leaving the closed project grade drops the claim', () => {
      form().get('grade')!.setValue(CLOSED_PROJECT_GRADE_VALUE);
      component.setProjectOwnerName('Bob');
      form().get('grade')!.setValue(-1);
      expect(form().get('projectOwner')!.value).toBeNull();
      expect(form().get('projectClosedSince')!.value).toBeNull();
    });
  });

  describe('edit', () => {
    it('prefills a published line for moderators and saves via update', async () => {
      await render({
        lineSlug: 'the-line',
        line: existingLine({ crimps: true, description: '<p>x</p>' }),
      });
      expect(component.editMode()).toBe(true);
      expect(form().enabled).toBe(true);
      expect(component.typeOptions()).toEqual([
        { label: LineType.BOULDER, value: LineType.BOULDER },
      ]);
      expect(form().getRawValue()).toMatchObject({
        name: 'The Line',
        grade: 12,
        scale: 'FB',
        crimps: true,
      });
      expect((form().get('faYear')!.value as Date).getFullYear()).toBe(2010);

      form().patchValue({ name: 'Renamed' });
      component.saveLine();
      const updated: Line = linesService.updateLine.mock.lastCall![0];
      expect(updated.slug).toBe('the-line');
      expect(updated.name).toBe('Renamed');
      expect(updated.faYear).toBe(2010);
      expect(dispatch).toHaveBeenCalledWith(toastNotification('LINE_UPDATED'));
      expect(navigate).toHaveBeenCalledWith([
        '/topo',
        'crag',
        'sector',
        'area',
        'the-line',
      ]);
    });

    it('leaves the loading state when the update fails', async () => {
      await render({ lineSlug: 'the-line' });
      linesService.updateLine.mockReturnValueOnce(
        throwError(() => new HttpErrorResponse({ status: 400 })),
      );
      component.saveLine();
      expect(linesService.updateLine).toHaveBeenCalledTimes(1);
      expect(component.loadingState()).toBe(component.loadingStates.DEFAULT);
      expect(navigate).not.toHaveBeenCalled();

      // The form can be saved again.
      component.saveLine();
      expect(linesService.updateLine).toHaveBeenCalledTimes(2);
      expect(dispatch).toHaveBeenCalledWith(toastNotification('LINE_UPDATED'));
    });

    it('reloads the grades when the scale of a line without ascents changes', async () => {
      await render({ lineSlug: 'the-line' });
      expect(component.scaleOptions()!.length).toBeGreaterThan(1);
      form().get('scale')!.setValue('Hueco');
      expect(component.grades()!.map((g) => g.name)).toEqual(['V0', 'V5']);
    });

    it('switches to date format when the line has an FA date', async () => {
      await render({
        lineSlug: 'the-line',
        line: existingLine({ faYear: null, faDate: new Date(2011, 1, 1) }),
      });
      expect(component.faFormat()).toBe(FaDefaultFormat.DATE);
    });

    it('hides project grades once the line has ascents', async () => {
      await render({
        lineSlug: 'the-line',
        line: existingLine({ ascentCount: 3 }),
      });
      expect(component.grades()!.every((g) => g.value >= 0)).toBe(true);
    });

    it('sends non-moderators away from published lines', async () => {
      await render({ lineSlug: 'the-line', moderator: false });
      expect(navigate).toHaveBeenCalledWith(['']);
      expect(component.line()).toBeNull();
    });

    it('lets members edit their own draft', async () => {
      await render({
        lineSlug: 'the-line',
        moderator: false,
        line: existingLine({ publicationStatus: 'draft', createdById: 'me' }),
      });
      expect(navigate).not.toHaveBeenCalled();
      expect(component.line()?.slug).toBe('the-line');
    });

    it("sends moderators to the suggestion review for someone else's draft", async () => {
      await render({
        lineSlug: 'the-line',
        line: existingLine({ publicationStatus: 'draft' }),
      });
      expect(navigate).toHaveBeenCalledWith(['/suggestions'], {
        queryParams: { line: 'the-line' },
      });
    });

    it("sends members away from someone else's draft", async () => {
      await render({
        lineSlug: 'the-line',
        moderator: false,
        line: existingLine({ publicationStatus: 'draft' }),
      });
      expect(navigate).toHaveBeenCalledWith(['']);
    });

    it('shows the not-found page for an unknown line', async () => {
      await render({
        lineSlug: 'missing',
        lineError: new HttpErrorResponse({ status: 404 }),
      });
      expect(navigate).toHaveBeenCalledWith(['/not-found']);
    });

    it('deletes the line after confirmation', async () => {
      await render({ lineSlug: 'the-line' });
      component.confirmDeleteLine(new Event('click'));
      expect(confirmOptions?.destructive).toBe(true);
      expect(linesService.deleteLine).not.toHaveBeenCalled();
      confirmOptions!.accept!();
      expect(linesService.deleteLine).toHaveBeenCalledWith(component.line());
      expect(dispatch).toHaveBeenCalledWith(toastNotification('LINE_DELETED'));
      expect(navigate).toHaveBeenCalledWith([
        '/topo',
        'crag',
        'sector',
        'area',
        'lines',
      ]);
    });
  });

  describe('suggest project climbed', () => {
    const project = () => existingLine({ authorGradeValue: -1 });

    it('sends moderators to the regular edit form', async () => {
      await render({
        lineSlug: 'the-line',
        suggestProjectClimbed: true,
        line: project(),
      });
      expect(navigate).toHaveBeenCalledWith([
        '/topo',
        'crag',
        'sector',
        'area',
        'the-line',
        'edit',
      ]);
    });

    it('sends members back to lines that are not open projects', async () => {
      await render({
        lineSlug: 'the-line',
        suggestProjectClimbed: true,
        moderator: false,
      });
      expect(navigate).toHaveBeenCalledWith([
        '/topo',
        'crag',
        'sector',
        'area',
        'the-line',
      ]);
    });

    it('links the suggestor to their pending suggestion', async () => {
      await render({
        lineSlug: 'the-line',
        suggestProjectClimbed: true,
        moderator: false,
        line: existingLine({
          authorGradeValue: -1,
          pendingProjectClimbedSuggestionExists: true,
          pendingProjectClimbedSuggestionOwn: true,
          pendingProjectClimbedSuggestionSlug: 'suggestion-slug',
        }),
      });
      expect(component.pendingSuggestionLink()).toEqual([
        '/topo',
        'crag',
        'sector',
        'area',
        'suggestion-slug',
        'edit',
      ]);
      expect(component.faSuggestionTaken()).toBe(false);
    });

    it("tells others that someone else's suggestion is pending", async () => {
      await render({
        lineSlug: 'the-line',
        suggestProjectClimbed: true,
        moderator: false,
        line: existingLine({
          authorGradeValue: -1,
          pendingProjectClimbedSuggestionExists: true,
          pendingProjectClimbedSuggestionOwn: false,
        }),
      });
      expect(component.faSuggestionTaken()).toBe(true);
      expect(component.line()).toBeNull();
    });

    it('requires a real grade and files a suggestion for the project', async () => {
      await render({
        lineSlug: 'the-line',
        suggestProjectClimbed: true,
        moderator: false,
        line: project(),
      });
      expect(component.editMode()).toBe(false);
      expect(form().get('grade')!.value).toBeNull();
      expect(component.grades()!.every((g) => g.value >= 0)).toBe(true);

      form().get('grade')!.setValue(-1);
      expect(form().get('grade')!.hasError('realGrade')).toBe(true);
      component.saveLine();
      expect(linesService.createLine).not.toHaveBeenCalled();

      form().patchValue({ grade: 16, faName: 'Me' });
      component.saveLine();
      expect(created().faSuggestionForProjectId).toBe('line-id');
      expect(created().authorGradeValue).toBe(16);
      expect(linesService.updateLine).not.toHaveBeenCalled();
      expect(dispatch).toHaveBeenCalledWith(
        toastNotification('PROJECT_CLIMBED_MESSAGE_SENT'),
      );
      expect(navigate).toHaveBeenCalledWith([
        '/topo',
        'crag',
        'sector',
        'area',
        'the-line',
      ]);
    });
  });

  it('stops following the instance settings when the form is destroyed', async () => {
    await render();
    const store = TestBed.inject(MockStore);
    const title = TestBed.inject(Title);
    const renamed = (instanceName: string) => ({
      auth: { authResolved: true, user: null },
      instanceSettings: { ...initialInstanceSettingsState, instanceName },
    });

    store.setState(renamed('Renamed'));
    expect(title.getTitle()).toBe('lineFormBrowserTitle - Renamed');
    const lineForm = form();

    fixture.destroy();
    title.setTitle('Next page');
    store.setState(renamed('Renamed again'));

    expect(title.getTitle()).toBe('Next page');
    expect(form()).toBe(lineForm);
  });

  describe('when the form cannot be loaded', () => {
    let onUnhandledError: Mock;

    beforeEach(() => {
      // What RxJS reports here is what reaches the global error handler.
      onUnhandledError = vi.fn();
      config.onUnhandledError = onUnhandledError;
    });

    afterEach(() => {
      config.onUnhandledError = null;
    });

    function element(): HTMLElement {
      return fixture.nativeElement;
    }

    function shown() {
      return {
        error: !!element().querySelector('[data-cy="load-error"]'),
        skeleton: !!element().querySelector('lc-form-skeleton'),
        form: !!element().querySelector('form'),
      };
    }

    async function reported(): Promise<unknown[]> {
      await new Promise((resolve) => setTimeout(resolve));
      return onUnhandledError.mock.calls.map(([error]) => error.status);
    }

    async function tryAgain() {
      element()
        .querySelector<HTMLButtonElement>('[data-cy="load-error-retry"]')
        .click();
      await fixture.whenStable();
    }

    it('offers to try again when the scales of a new line cannot be loaded', async () => {
      await render({ scalesError: new HttpErrorResponse({ status: 500 }) });

      expect(shown()).toEqual({ error: true, skeleton: false, form: false });
      expect(await reported()).toEqual([500]);

      scalesService.getScales.mockReturnValue(
        of(SCALES.map((s) => ({ ...s }))),
      );
      await tryAgain();

      expect(scalesService.getScales).toHaveBeenCalledTimes(2);
      expect(shown()).toEqual({ error: false, skeleton: false, form: true });
      expect(form().get('scale')!.value).toBe('FB');
    });

    it('offers to try again when the line to edit cannot be loaded', async () => {
      await render({
        lineSlug: 'the-line',
        lineError: new HttpErrorResponse({ status: 500 }),
      });

      expect(shown()).toEqual({ error: true, skeleton: false, form: false });
      expect(navigate).not.toHaveBeenCalled();
      expect(await reported()).toEqual([500]);

      await tryAgain();

      expect(shown()).toEqual({ error: true, skeleton: false, form: false });
      expect(await reported()).toEqual([500, 500]);

      linesService.getLine.mockReturnValue(of(existingLine()));
      await tryAgain();

      expect(linesService.getLine).toHaveBeenCalledTimes(3);
      expect(shown()).toEqual({ error: false, skeleton: false, form: true });
      expect(form().enabled).toBe(true);
      expect(form().get('name')!.value).toBe(existingLine().name);
    });

    it('treats an ended session like any failed load, without reporting it', async () => {
      await render({
        lineSlug: 'the-line',
        lineError: new HttpErrorResponse({ status: 401 }),
      });

      expect(shown()).toEqual({ error: true, skeleton: false, form: false });
      expect(navigate).not.toHaveBeenCalled();
      expect(await reported()).toEqual([]);
    });
  });
});
