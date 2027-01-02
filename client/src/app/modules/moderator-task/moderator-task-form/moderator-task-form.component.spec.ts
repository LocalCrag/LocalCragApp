import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
  Router,
} from '@angular/router';
import {
  TranslocoService,
  TranslocoTestingModule,
  TranslocoDirective,
  TranslocoPipe,
} from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { of, throwError, config, Subject } from 'rxjs';
import type { Mock } from 'vitest';
import { ModeratorTask } from '../../../models/moderator-task';
import { ObjectType } from '../../../models/object';
import { PageTitleService } from '../../../services/core/page-title.service';
import { AreasService } from '../../../services/crud/areas.service';
import { CragsService } from '../../../services/crud/crags.service';
import { LinesService } from '../../../services/crud/lines.service';
import { ModeratorTasksService } from '../../../services/crud/moderator-tasks.service';
import { RegionService } from '../../../services/crud/region.service';
import { SectorsService } from '../../../services/crud/sectors.service';
import { UsersService } from '../../../services/crud/users.service';
import { ConfirmDialogService } from '../../shared/components/confirm-dialog/confirm-dialog.service';
import { ModeratorTaskFormComponent } from './moderator-task-form.component';
import { HttpErrorResponse } from '@angular/common/http';
import { ApplicationInitStatus, NO_ERRORS_SCHEMA } from '@angular/core';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';

describe('ModeratorTaskFormComponent', () => {
  let fixture: ComponentFixture<ModeratorTaskFormComponent>;
  let component: ModeratorTaskFormComponent;
  let deleteTask: Mock;
  let navigate: Mock;
  let confirm: { open: Mock };

  beforeEach(() => {
    const task = Object.assign(new ModeratorTask(), {
      id: 'task-1',
      title: 'Fix the topo',
      objectType: ObjectType.Region,
      objectId: 'region-1',
    });
    deleteTask = vi.fn();
    confirm = { open: vi.fn() };

    TestBed.configureTestingModule({
      imports: [ModeratorTaskFormComponent],
      providers: [
        provideRouter([]),
        provideMockStore(),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              data: { scopeType: ObjectType.Region },
              paramMap: convertToParamMap({ 'task-id': 'task-1' }),
            },
          },
        },
        {
          provide: TranslocoService,
          useValue: { translate: (key: string) => key },
        },
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
        { provide: ConfirmDialogService, useValue: confirm },
        {
          provide: ModeratorTasksService,
          useValue: { getTask: () => of(task), deleteTask },
        },
        { provide: UsersService, useValue: { getModerators: () => of([]) } },
        { provide: RegionService, useValue: {} },
        { provide: CragsService, useValue: {} },
        { provide: SectorsService, useValue: {} },
        { provide: AreasService, useValue: {} },
        { provide: LinesService, useValue: {} },
      ],
    });
    // Only the delete request handling is under test, not the template.
    TestBed.overrideComponent(ModeratorTaskFormComponent, {
      set: { template: '', imports: [] },
    });
    navigate = vi
      .spyOn(TestBed.inject(Router), 'navigate')
      .mockResolvedValue(true);
    fixture = TestBed.createComponent(ModeratorTaskFormComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  /** Opens the delete confirmation and accepts it. */
  function confirmDelete() {
    component.confirmDelete(new Event('click'));
    confirm.open.mock.lastCall[0].accept();
  }

  it('opens the task list after the task was deleted', () => {
    deleteTask.mockReturnValue(of(null));

    confirmDelete();

    expect(deleteTask).toHaveBeenCalledWith('task-1');
    expect(navigate).toHaveBeenCalledWith(['/topo/moderator-tasks']);
  });

  it('leaves the loading state when deleting the task fails', () => {
    deleteTask.mockReturnValue(throwError(() => new Error('500')));

    confirmDelete();

    expect(component.loadingState()).toBe(component.loadingStates.DEFAULT);
    expect(navigate).not.toHaveBeenCalled();
  });
});

describe('ModeratorTaskFormComponent rendered', () => {
  let fixture: ComponentFixture<ModeratorTaskFormComponent>;
  let requests: Subject<unknown>[];
  let onUnhandledError: Mock;

  /** A request that the test answers later. */
  function request(): Subject<unknown> {
    const subject = new Subject<unknown>();
    requests.push(subject);
    return subject;
  }

  beforeEach(async () => {
    requests = [];
    onUnhandledError = vi.fn();
    config.onUnhandledError = onUnhandledError;
    await TestBed.configureTestingModule({
      imports: [
        ModeratorTaskFormComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideRouter([]),
        provideMockStore(),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              data: { scopeType: ObjectType.Region },
              paramMap: convertToParamMap({ 'task-id': 'task-1' }),
            },
          },
        },
        { provide: ConfirmDialogService, useValue: { open: vi.fn() } },
        {
          provide: ModeratorTasksService,
          useValue: { getTask: () => request() },
        },
        { provide: UsersService, useValue: { getModerators: () => of([]) } },
        { provide: RegionService, useValue: {} },
        { provide: CragsService, useValue: {} },
        { provide: SectorsService, useValue: {} },
        { provide: AreasService, useValue: {} },
        { provide: LinesService, useValue: {} },
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
      ],
    })
      // The children are not under test.
      .overrideComponent(ModeratorTaskFormComponent, {
        set: {
          imports: [LoadErrorComponent, TranslocoDirective, TranslocoPipe],
          schemas: [NO_ERRORS_SCHEMA],
        },
      })
      .compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    fixture = TestBed.createComponent(ModeratorTaskFormComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => {
    config.onUnhandledError = null;
  });

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function shown() {
    return {
      skeleton: !!element().querySelector('[hlmSkeleton]'),
      error: !!element().querySelector('[data-cy="load-error"]'),
      content: !!element().querySelector('form'),
    };
  }

  it('offers to try again when the task to edit cannot be loaded', async () => {
    expect(shown()).toEqual({ skeleton: false, error: false, content: true });

    requests[0].error(new HttpErrorResponse({ status: 500 }));
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();

    expect(onUnhandledError).not.toHaveBeenCalled();
    expect(shown()).toEqual({ skeleton: false, error: true, content: false });

    element()
      .querySelector<HTMLButtonElement>('[data-cy="load-error-retry"]')
      .click();
    await fixture.whenStable();

    expect(requests.length).toBe(2);
    expect(shown()).toEqual({ skeleton: false, error: false, content: true });

    requests[1].next(
      Object.assign(new ModeratorTask(), {
        id: 'task-1',
        title: 'Fix the topo',
        objectType: ObjectType.Region,
        objectId: 'region-1',
      }),
    );
    requests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({ skeleton: false, error: false, content: true });
    expect(fixture.componentInstance.taskForm.get('title').value).toBe(
      'Fix the topo',
    );
  });
});
