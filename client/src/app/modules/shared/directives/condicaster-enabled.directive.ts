import {
  ChangeDetectorRef,
  Directive,
  Input,
  TemplateRef,
  ViewContainerRef,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Store } from '@ngrx/store';
import { combineLatest, distinctUntilChanged, map, ReplaySubject } from 'rxjs';
import { selectCondicasterEnabled } from '../../../ngrx/selectors/instance-settings.selectors';

@Directive({
  selector:
    // eslint-disable-next-line  @angular-eslint/directive-selector
    '[isCondicasterEnabled]',
})
export class CondicasterEnabledDirective {
  private templateRef = inject<TemplateRef<any>>(TemplateRef);
  private viewContainerRef = inject(ViewContainerRef);
  private store = inject(Store);
  private cdr = inject(ChangeDetectorRef);

  private readonly expected$ = new ReplaySubject<boolean>(1);
  private hasView = false;

  constructor() {
    combineLatest([this.expected$, this.store.select(selectCondicasterEnabled)])
      .pipe(
        map(([value, enabled]) => enabled === value),
        distinctUntilChanged(),
        takeUntilDestroyed(),
      )
      .subscribe((show) => this.decideView(show));
  }

  @Input()
  set isCondicasterEnabled(value: boolean) {
    this.expected$.next(value);
  }

  decideView(show: boolean) {
    if (show) {
      this.showComponent();
    } else {
      this.removeComponent();
    }
    this.cdr.markForCheck();
  }

  removeComponent(): void {
    this.viewContainerRef.clear();
    this.hasView = false;
  }

  showComponent(): void {
    if (this.hasView) {
      return;
    }
    this.viewContainerRef.createEmbeddedView(this.templateRef);
    this.hasView = true;
  }
}
