import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { of, throwError } from 'rxjs';
import type { Mock } from 'vitest';
import { LoadingState } from '../../../enums/loading-state';
import { AdminMessage } from '../../../models/admin-message';
import { selectInstanceName } from '../../../ngrx/selectors/instance-settings.selectors';
import { PageTitleService } from '../../../services/core/page-title.service';
import { AdminMessagesService } from '../../../services/crud/admin-messages.service';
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
