import { HttpErrorResponse } from '@angular/common/http';
import { ApplicationInitStatus, NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import {
  TranslocoDirective,
  TranslocoPipe,
  TranslocoTestingModule,
} from '@jsverse/transloco';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { config, of, Subject, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { LoadingState } from '../../../enums/loading-state';
import { AdminMessage } from '../../../models/admin-message';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { PageTitleService } from '../../../services/core/page-title.service';
import { AdminMessagesService } from '../../../services/crud/admin-messages.service';
import { LoadErrorComponent } from '../../shared/components/load-error/load-error.component';
import { AdminMessagesFormComponent } from './admin-messages-form.component';

describe('AdminMessagesFormComponent', () => {
  let fixture: ComponentFixture<AdminMessagesFormComponent>;
  let component: AdminMessagesFormComponent;
  let service: { getMessage: Mock; createMessage: Mock; updateMessage: Mock };
  let navigate: Mock;

  async function render(messageId?: string) {
    const existing = Object.assign(new AdminMessage(), {
      id: 'message-id',
      title: 'Old',
      text: 'Old text',
    });
    service = {
      getMessage: vi.fn(() => of(existing)),
      createMessage: vi.fn((item: AdminMessage) => of(item)),
      updateMessage: vi.fn((item: AdminMessage) => of(item)),
    };
    navigate = vi.fn();
    // The save logic is under test, not the inputs of the template.
    TestBed.overrideComponent(AdminMessagesFormComponent, {
      set: { template: '', imports: [] },
    });
    await TestBed.configureTestingModule({
      imports: [
        AdminMessagesFormComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideMockStore({
          selectors: [{ selector: selectInstanceName, value: 'Instance' }],
        }),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap(
                messageId ? { 'message-id': messageId } : {},
              ),
            },
          },
        },
        { provide: Router, useValue: { navigate } },
        { provide: AdminMessagesService, useValue: service },
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(AdminMessagesFormComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    component.adminMessageForm.patchValue({ title: 'Title', text: 'Text' });
  }

  function failure() {
    return throwError(() => new HttpErrorResponse({ status: 400 }));
  }

  it('leaves the loading state when creating fails, so saving can be retried', async () => {
    await render();
    service.createMessage.mockReturnValueOnce(failure());

    component.saveAdminMessage();

    expect(component.loadingState()).toBe(LoadingState.DEFAULT);
    expect(navigate).not.toHaveBeenCalled();

    component.saveAdminMessage();

    expect(service.createMessage).toHaveBeenCalledTimes(2);
    expect(navigate).toHaveBeenCalledWith(['/admin-messages']);
  });

  it('leaves the loading state when updating fails, so saving can be retried', async () => {
    await render('existing');
    service.updateMessage.mockReturnValueOnce(failure());

    component.saveAdminMessage();

    expect(component.loadingState()).toBe(LoadingState.DEFAULT);
    expect(navigate).not.toHaveBeenCalled();

    component.saveAdminMessage();

    expect(service.updateMessage).toHaveBeenCalledTimes(2);
    expect(navigate).toHaveBeenCalledWith(['/admin-messages']);
  });

  it.each([undefined, 'existing'])(
    'stops setting the browser title once it is destroyed (%s)',
    async (messageId) => {
      await render(messageId);
      const setTitle = vi.spyOn(TestBed.inject(Title), 'setTitle');
      const store = TestBed.inject(MockStore);

      fixture.destroy();
      store.overrideSelector(selectInstanceName, 'Renamed');
      store.refreshState();

      expect(setTitle).not.toHaveBeenCalled();
    },
  );
});

describe('AdminMessagesFormComponent rendered in edit mode', () => {
  let fixture: ComponentFixture<AdminMessagesFormComponent>;
  let requests: Subject<AdminMessage>[];
  let unhandledError: Mock;

  beforeEach(async () => {
    requests = [];
    // Where RxJS sends an error that no subscriber handles.
    unhandledError = vi.fn();
    config.onUnhandledError = unhandledError;
    // Only the states of the page are under test, not the form controls.
    TestBed.overrideComponent(AdminMessagesFormComponent, {
      set: {
        imports: [LoadErrorComponent, TranslocoDirective, TranslocoPipe],
        schemas: [NO_ERRORS_SCHEMA],
      },
    });
    await TestBed.configureTestingModule({
      imports: [
        AdminMessagesFormComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: { en: {} },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
        }),
      ],
      providers: [
        provideMockStore({
          selectors: [{ selector: selectInstanceName, value: 'Instance' }],
        }),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { paramMap: convertToParamMap({ 'message-id': 'x' }) },
          },
        },
        { provide: Router, useValue: { navigate: vi.fn() } },
        {
          provide: AdminMessagesService,
          useValue: {
            getMessage: () => {
              const request = new Subject<AdminMessage>();
              requests.push(request);
              return request;
            },
          },
        },
        { provide: PageTitleService, useValue: { setTitle: vi.fn() } },
      ],
    }).compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;
    fixture = TestBed.createComponent(AdminMessagesFormComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => {
    config.onUnhandledError = null;
  });

  function shown() {
    const element = fixture.nativeElement as HTMLElement;
    return {
      form: !!element.querySelector('form'),
      error: !!element.querySelector('[data-cy="load-error"]'),
    };
  }

  it('offers to try again when the message to edit cannot be loaded', async () => {
    expect(shown()).toEqual({ form: true, error: false });

    requests[0].error(new HttpErrorResponse({ status: 500 }));
    await fixture.whenStable();

    expect(shown()).toEqual({ form: false, error: true });
    // The failure is still reported.
    await vi.waitFor(() => expect(unhandledError).toHaveBeenCalledTimes(1));

    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('[data-cy="load-error-retry"]')
      .click();
    await fixture.whenStable();

    expect(requests.length).toBe(2);
    expect(shown()).toEqual({ form: true, error: false });

    requests[1].next(
      Object.assign(new AdminMessage(), { id: 'x', title: 'T', text: 'X' }),
    );
    requests[1].complete();
    await fixture.whenStable();

    expect(shown()).toEqual({ form: true, error: false });
    expect(fixture.componentInstance.adminMessageForm.enabled).toBe(true);
    expect(fixture.componentInstance.loadingState()).toBe(LoadingState.DEFAULT);
  });

  it('offers to try again after the session ended, without reporting an error', async () => {
    requests[0].error(new HttpErrorResponse({ status: 401 }));
    await fixture.whenStable();

    expect(shown()).toEqual({ form: false, error: true });
    expect(TestBed.inject(Router).navigate).not.toHaveBeenCalled();
    await new Promise((resolve) => setTimeout(resolve));
    expect(unhandledError).not.toHaveBeenCalled();
  });

  it('opens the not-found page when the message does not exist', async () => {
    requests[0].error(new HttpErrorResponse({ status: 404 }));
    await fixture.whenStable();

    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith([
      '/not-found',
    ]);
    expect(shown()).toEqual({ form: true, error: false });
  });
});
