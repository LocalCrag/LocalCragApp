import { ApplicationInitStatus } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { of, throwError } from 'rxjs';
import {
  InstanceSettingsService,
  StorageUsage,
} from '../../../../services/crud/instance-settings.service';
import { StorageUsageComponent } from './storage-usage.component';

function usage(capacity: number | null): StorageUsage {
  return {
    videos: 1024,
    galleryImages: 2048,
    topoImages: 0,
    other: 1024,
    capacity,
  };
}

describe('StorageUsageComponent', () => {
  async function render(
    response: StorageUsage | 'error',
  ): Promise<ComponentFixture<StorageUsageComponent>> {
    const getStorageUsage =
      response === 'error'
        ? () => throwError(() => new Error('fail'))
        : () => of(response);

    await TestBed.configureTestingModule({
      imports: [
        StorageUsageComponent,
        TranslocoTestingModule.forRoot({
          preloadLangs: true,
          langs: {
            en: {
              'instanceSettings.storageUsage.videos': 'Videos',
              'instanceSettings.storageUsage.gallery': 'Gallery images',
              'instanceSettings.storageUsage.topo': 'Topo images',
              'instanceSettings.storageUsage.other': 'Other',
              'instanceSettings.storageUsage.summary':
                '{{free}} of {{total}} free',
              'instanceSettings.storageUsage.used': '{{total}} used',
              'instanceSettings.storageUsage.unavailable':
                'Storage usage could not be loaded.',
            },
          },
          translocoConfig: {
            availableLangs: ['en'],
            defaultLang: 'en',
          },
        }),
      ],
      providers: [
        {
          provide: InstanceSettingsService,
          useValue: { getStorageUsage },
        },
      ],
    }).compileComponents();
    await TestBed.inject(ApplicationInitStatus).donePromise;

    const fixture = TestBed.createComponent(StorageUsageComponent);
    fixture.detectChanges();
    return fixture;
  }

  it('shows free space against the disk size when a max is configured', async () => {
    const fixture = await render(usage(10 * 1024 * 1024));

    expect(fixture.nativeElement.textContent).toContain('10 MB free');
    expect(fixture.nativeElement.textContent).not.toContain('used');
  });

  it('shows the total used space when no max is configured', async () => {
    const fixture = await render(usage(null));

    expect(fixture.nativeElement.textContent).toContain('4 KB used');
    expect(fixture.nativeElement.textContent).not.toContain('free');
  });

  it('keeps the failure message when usage cannot be loaded', async () => {
    const fixture = await render('error');

    expect(fixture.nativeElement.textContent).toContain(
      'Storage usage could not be loaded.',
    );
  });
});
