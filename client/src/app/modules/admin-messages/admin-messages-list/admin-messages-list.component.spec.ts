import { HttpErrorResponse } from '@angular/common/http';
import {
  ApplicationInitStatus,
  NO_ERRORS_SCHEMA,
  Pipe,
  PipeTransform,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { TranslocoDirective, TranslocoTestingModule } from '@jsverse/transloco';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { Observable, of, Subject, throwError } from 'rxjs';
import { LoadingState } from '../../../enums/loading-state';
import { AdminMessage } from '../../../models/admin-message';
import { selectIsMobile } from '../../../ngrx/selectors/device.selectors';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { PageTitleService } from '../../../services/core/page-title.service';
import { AdminMessagesService } from '../../../services/crud/admin-messages.service';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { AdminMessagesListComponent } from './admin-messages-list.component';

@Pipe({ name: 'date' })
class DateStubPipe implements PipeTransform {
  transform(): string {
    return '';
  }
}

describe('AdminMessagesListComponent', () => {
  let fixture: ComponentFixture<AdminMessagesListComponent>;
  let component: AdminMessagesListComponent;

  async function render(items: Observable<AdminMessage[]>) {
    // The loading logic is under test, not the rows of the template.
    TestBed.overrideComponent(AdminMessagesListComponent, {
      set: { template: '', imports: [] },
    });
    await TestBed.configureTestingModule({
      imports: [
        AdminMessagesListComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideMockStore({
          selectors: [
            { selector: selectIsMobile, value: false },
            { selector: selectInstanceName, value: 'Instance' },
          ],
        }),
        {
          provide: AdminMessagesService,
          useValue: { getAllMessages: () => items },
        },
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(AdminMessagesListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  it('shows the loaded messages', async () => {
    const item = new AdminMessage();

    await render(of([item]));

    expect(component.messages()).toEqual([item]);
    expect(component.loading()).toBe(LoadingState.DEFAULT);
  });

  it('leaves the loading state when the messages cannot be loaded', async () => {
    await render(throwError(() => new HttpErrorResponse({ status: 500 })));

    expect(component.loading()).toBe(LoadingState.DEFAULT);
  });

  it('stops setting the browser title once it is destroyed', async () => {
    await render(of([]));
    const setTitle = vi.spyOn(TestBed.inject(Title), 'setTitle');
    const store = TestBed.inject(MockStore);

    fixture.destroy();
    store.overrideSelector(selectInstanceName, 'Renamed');
    store.refreshState();

    expect(setTitle).not.toHaveBeenCalled();
  });
});

describe('AdminMessagesListComponent rendered', () => {
  let fixture: ComponentFixture<AdminMessagesListComponent>;
  let requests: Subject<AdminMessage[]>[];

  beforeEach(async () => {
    requests = [];
    // Only the states of the list are under test, not its controls and rows.
    TestBed.overrideComponent(AdminMessagesListComponent, {
      set: {
        imports: [LoadErrorComponent, TranslocoDirective, DateStubPipe],
        schemas: [NO_ERRORS_SCHEMA],
      },
    });
    await TestBed.configureTestingModule({
      imports: [
        AdminMessagesListComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideMockStore({
          selectors: [
            { selector: selectIsMobile, value: false },
            { selector: selectInstanceName, value: 'Instance' },
          ],
        }),
        {
          provide: AdminMessagesService,
          useValue: {
            getAllMessages: () => {
              const request = new Subject<AdminMessage[]>();
              requests.push(request);
              return request;
            },
          },
        },
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
      ],
    }).compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    fixture = TestBed.createComponent(AdminMessagesListComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  function shown() {
    const element = fixture.nativeElement as HTMLElement;
    return {
      skeleton: !!element.querySelector('lc-list-skeleton'),
      error: !!element.querySelector('[data-cy="load-error"]'),
      empty: !!element.querySelector('[hlmAlert]:not([variant])'),
      rows: element.querySelectorAll('.col-span-12').length,
    };
  }

  it('offers to try again when the messages cannot be loaded', async () => {
    expect(shown()).toEqual({
      skeleton: true,
      error: false,
      empty: false,
      rows: 0,
    });

    requests[0].error(new HttpErrorResponse({ status: 500 }));
    await fixture.whenStable();

    expect(shown()).toEqual({
      skeleton: false,
      error: true,
      empty: false,
      rows: 0,
    });

    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('[data-cy="load-error-retry"]')
      .click();
    await fixture.whenStable();

    expect(requests.length).toBe(2);
    expect(shown()).toEqual({
      skeleton: true,
      error: false,
      empty: false,
      rows: 0,
    });

    const message = new AdminMessage();
    message.id = 'm1';
    requests[1].next([message]);
    requests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({
      skeleton: false,
      error: false,
      empty: false,
      rows: 1,
    });
  });

  it('says that there are no messages only after an empty list was loaded', async () => {
    requests[0].next([]);
    requests[0].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({
      skeleton: false,
      error: false,
      empty: true,
      rows: 0,
    });
  });
});
