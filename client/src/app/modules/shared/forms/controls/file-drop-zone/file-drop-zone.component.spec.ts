import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideMockStore } from '@ngrx/store/testing';
import { selectIsMobile } from '../../../../../ngrx/selectors/device.selectors';
import { FileDropZoneComponent } from './file-drop-zone.component';

@Component({
  imports: [FileDropZoneComponent],
  template: `
    <lc-file-drop-zone
      hint="Drop an image here"
      accept="image/png"
      [multiple]="false"
      [disabled]="disabled"
      (filesDropped)="dropped = $event"
    >
      <button type="button" class="browse">Browse</button>
      <input type="file" class="file-input" />
    </lc-file-drop-zone>
  `,
})
class HostComponent {
  disabled = false;
  dropped: File[] = [];
}

function drag(files: File[] = []): DragEvent {
  const dataTransfer = {
    files,
    types: ['Files'],
    dropEffect: 'none',
  };
  return {
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
    dataTransfer,
  } as unknown as DragEvent;
}

describe('FileDropZoneComponent', () => {
  async function setup(isMobile: boolean, disabled = false) {
    await TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [
        provideMockStore({
          selectors: [{ selector: selectIsMobile, value: isMobile }],
        }),
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.disabled = disabled;
    fixture.detectChanges();
    return fixture;
  }

  function zone(
    fixture: ComponentFixture<HostComponent>,
  ): FileDropZoneComponent {
    return fixture.debugElement.children[0].componentInstance;
  }

  it('shows the drop hint and the browse control on desktop', async () => {
    const fixture = await setup(false);

    expect(
      fixture.nativeElement.querySelector('.lc-file-drop__hint').textContent,
    ).toContain('Drop an image here');
    expect(fixture.nativeElement.querySelector('.browse')).not.toBeNull();
  });

  it('opens the file browser when the zone is clicked', async () => {
    const fixture = await setup(false);
    const input = fixture.nativeElement.querySelector(
      '.file-input',
    ) as HTMLInputElement;
    const click = vi.spyOn(input, 'click');

    fixture.nativeElement.querySelector('.lc-file-drop__hit').click();

    expect(click).toHaveBeenCalledOnce();
  });

  it('hides the drop hint on mobile', async () => {
    const fixture = await setup(true);

    expect(
      fixture.nativeElement.querySelector('.lc-file-drop__hint'),
    ).toBeNull();
    expect(fixture.nativeElement.querySelector('.browse')).not.toBeNull();
  });

  it('emits a dropped file that matches the accept list', async () => {
    const fixture = await setup(false);
    const png = new File(['x'], 'photo.png', { type: 'image/png' });
    const text = new File(['x'], 'notes.txt', { type: 'text/plain' });

    zone(fixture).onDrop(drag([text, png]));

    expect(fixture.componentInstance.dropped).toEqual([png]);
  });

  it('ignores a drop while disabled', async () => {
    const fixture = await setup(false, true);
    const png = new File(['x'], 'photo.png', { type: 'image/png' });

    zone(fixture).onDrop(drag([png]));

    expect(fixture.componentInstance.dropped).toEqual([]);
  });
});
