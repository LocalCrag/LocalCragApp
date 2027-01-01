import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
  Router,
} from '@angular/router';
import { TranslocoService } from '@jsverse/transloco';
import { provideMockStore } from '@ngrx/store/testing';
import { of, throwError } from 'rxjs';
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
