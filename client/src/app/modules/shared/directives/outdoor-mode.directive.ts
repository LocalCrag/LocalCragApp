import {
  ChangeDetectorRef,
  Directive,
  Input,
  TemplateRef,
  ViewContainerRef,
  inject,
} from '@angular/core';
import { Store } from '@ngrx/store';
import { selectGymMode } from '../../../ngrx/selectors/instance-settings.selectors';

@Directive({
  selector:
    // eslint-disable-next-line  @angular-eslint/directive-selector
    '[isOutdoorMode]',
})
export class OutdoorModeDirective {
  private templateRef = inject<TemplateRef<any>>(TemplateRef);
  private viewContainerRef = inject(ViewContainerRef);
  private store = inject(Store);
  private cdr = inject(ChangeDetectorRef);

  @Input()
  set isOutdoorMode(value: boolean) {
    this.store.select(selectGymMode).subscribe((gymMode) => {
      this.decideView(gymMode != value);
    });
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
  }

  showComponent(): void {
    this.viewContainerRef.clear();
    this.viewContainerRef.createEmbeddedView(this.templateRef);
  }
}
