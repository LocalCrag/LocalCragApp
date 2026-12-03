import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { InfiniteScrollDirective } from 'ngx-infinite-scroll';
import { LcInfiniteScrollDirective } from './infinite-scroll.directive';

@Component({
  imports: [LcInfiniteScrollDirective],
  template: `
    <button lcInfiniteScroll [disabled]="busy()" (loadMore)="onLoad()">
      More
    </button>
  `,
})
class HostComponent {
  readonly busy = signal(false);
  loads = 0;
  blockWhileLoading = true;

  onLoad(): void {
    this.loads += 1;
    if (this.blockWhileLoading) {
      this.busy.set(true);
    }
  }
}

describe('LcInfiniteScrollDirective', () => {
  let fixture: ComponentFixture<HostComponent>;
  let rectTop: number;

  beforeEach(() => {
    TestBed.resetTestingModule();
    rectTop = 0;
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
      () =>
        ({
          top: rectTop,
          bottom: rectTop + 40,
          left: 0,
          right: 100,
          width: 100,
          height: 40,
          x: 0,
          y: rectTop,
          toJSON: () => ({}),
        }) as DOMRect,
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function setup(): Promise<void> {
    await TestBed.configureTestingModule({
      imports: [HostComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
  }

  function button(): HTMLButtonElement {
    return fixture.nativeElement.querySelector('button');
  }

  function scroller(): InfiniteScrollDirective {
    return fixture.debugElement
      .query(By.directive(LcInfiniteScrollDirective))
      .injector.get(InfiniteScrollDirective);
  }

  it('uses the shared scroll distance and throttle', async () => {
    rectTop = window.innerHeight + 100;
    await setup();
    fixture.detectChanges();

    expect(scroller().infiniteScrollDistance).toBe(2);
    expect(scroller().infiniteScrollThrottle).toBe(50);
    expect(fixture.componentInstance.loads).toBe(0);
  });

  it('loads the next page on click and when the scroll directive fires', async () => {
    rectTop = window.innerHeight + 100;
    await setup();
    fixture.detectChanges();

    button().click();
    expect(fixture.componentInstance.loads).toBe(1);

    fixture.componentInstance.busy.set(false);
    fixture.detectChanges();
    scroller().scrolled.emit();
    expect(fixture.componentInstance.loads).toBe(2);
  });

  it('keeps loading while the button is on screen', async () => {
    await setup();
    fixture.detectChanges();
    expect(fixture.componentInstance.loads).toBe(1);
    expect(button().disabled).toBe(true);

    fixture.componentInstance.busy.set(false);
    fixture.detectChanges();

    expect(fixture.componentInstance.loads).toBe(2);
  });

  it('ignores scroll events while the button is disabled', async () => {
    rectTop = window.innerHeight + 100;
    await setup();
    fixture.detectChanges();
    expect(fixture.componentInstance.loads).toBe(0);

    fixture.componentInstance.busy.set(true);
    fixture.detectChanges();
    expect(button().disabled).toBe(true);
    scroller().scrolled.emit();

    expect(fixture.componentInstance.loads).toBe(0);
  });
});
