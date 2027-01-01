import { DIALOG_DATA } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { provideMockStore } from '@ngrx/store/testing';
import { BrnDialogRef } from '@spartan-ng/brain/dialog';
import { Observable, of, throwError } from 'rxjs';
import { LoadingState } from '../../../../enums/loading-state';
import { ScalesService } from '../../../../services/crud/scales.service';
import { OrderItemsComponent } from './order-items.component';

describe('OrderItemsComponent', () => {
  let close: ReturnType<typeof vi.fn>;

  function create(callback: () => Observable<unknown>) {
    close = vi.fn();
    TestBed.configureTestingModule({
      imports: [OrderItemsComponent],
      providers: [
        provideMockStore(),
        {
          provide: DIALOG_DATA,
          useValue: {
            items: [{ id: 'a' }, { id: 'b' }],
            itemsName: 'items',
            callback,
          },
        },
        { provide: BrnDialogRef, useValue: { close } },
        { provide: ScalesService, useValue: {} },
      ],
    }).overrideComponent(OrderItemsComponent, {
      set: { template: '', imports: [] },
    });
    return TestBed.createComponent(OrderItemsComponent).componentInstance;
  }

  it('saves the new order and closes the dialog', () => {
    const callback = vi.fn(() => of(null));
    const component = create(callback);
    component.moveItem(0, 1);

    component.saveItems();

    expect(callback).toHaveBeenCalledWith({ b: 0, a: 1 });
    expect(component.loadingState()).toBe(LoadingState.DEFAULT);
    expect(close).toHaveBeenCalled();
  });

  it('unlocks the buttons and stays open when saving fails', () => {
    const component = create(() => throwError(() => new Error('failed')));

    component.saveItems();

    expect(component.loadingState()).toBe(LoadingState.DEFAULT);
    expect(close).not.toHaveBeenCalled();
  });
});
