import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { Crag } from '../../models/crag';
import { MenuItem } from '../../models/menu-item';
import { ApiService } from '../core/api.service';
import { MenuItemsService } from './menu-items.service';

const itemJson = {
  id: 'm1',
  type: 'URL',
  position: 'TOP',
  icon: 'pi-home',
  menuPage: null,
  parent: 'p1',
  url: 'https://example.com',
  title: 'Example',
};

describe('MenuItemsService', () => {
  let service: MenuItemsService;
  let httpMock: HttpTestingController;
  let api: ApiService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(MenuItemsService);
    httpMock = TestBed.inject(HttpTestingController);
    api = TestBed.inject(ApiService);
  });

  afterEach(() => httpMock.verify());

  it('creates with the serialized item', () => {
    const item = MenuItem.deserialize(itemJson);
    let result: MenuItem | undefined;
    service.createMenuItem(item).subscribe((r) => (result = r));
    const req = httpMock.expectOne(api.menuItems.create());
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(MenuItem.serialize(item));
    expect(req.request.body.parent).toBe('p1');
    req.flush(itemJson);
    expect(result).toBeInstanceOf(MenuItem);
    expect(result!.parentId).toBe('p1');
  });

  it('lists, loads, updates and deletes', () => {
    let list: MenuItem[] = [];
    service.getMenuItems().subscribe((r) => (list = r));
    httpMock.expectOne(api.menuItems.getList()).flush([itemJson]);
    expect(list[0]).toBeInstanceOf(MenuItem);

    let detail: MenuItem | undefined;
    service.getMenuItem('m1').subscribe((r) => (detail = r));
    httpMock.expectOne(api.menuItems.getDetail('m1')).flush(itemJson);
    expect(detail!.title).toBe('Example');

    service.updateMenuItem(detail!).subscribe();
    const put = httpMock.expectOne(api.menuItems.update('m1'));
    expect(put.request.method).toBe('PUT');
    put.flush(itemJson);

    let deleted: null | undefined;
    service.deleteMenuItem(detail!).subscribe((r) => (deleted = r));
    const del = httpMock.expectOne(api.menuItems.delete('m1'));
    expect(del.request.method).toBe('DELETE');
    del.flush(null);
    expect(deleted).toBeNull();
  });

  it('puts the top and bottom orders to separate endpoints', () => {
    const order = { m1: 0, m2: 1 };
    service.updateMenuItemOrderTop(order).subscribe();
    const top = httpMock.expectOne(api.menuItems.updateOrderTop());
    expect(top.request.method).toBe('PUT');
    expect(top.request.body).toEqual(order);
    top.flush(null);
    service.updateMenuItemOrderBottom(order).subscribe();
    httpMock.expectOne(api.menuItems.updateOrderBottom()).flush(null);
    expect(api.menuItems.updateOrderTop()).not.toBe(
      api.menuItems.updateOrderBottom(),
    );
  });

  it('loads the crag menu and only sends exclude_closed when asked', () => {
    let crags: Crag[] = [];
    service.getCragMenuStructure().subscribe((r) => (crags = r));
    const plain = httpMock.expectOne(api.menuItems.getCragMenuStructure());
    expect(plain.request.params.keys()).toEqual([]);
    plain.flush([{ id: 'c1', name: 'Crag', slug: 'crag', sectors: [] }]);
    expect(crags[0]).toBeInstanceOf(Crag);

    service.getCragMenuStructure(true).subscribe();
    const filtered = httpMock.expectOne(
      (r) => r.url === api.menuItems.getCragMenuStructure(),
    );
    expect(filtered.request.params.get('exclude_closed')).toBe('1');
    filtered.flush([]);
  });
});
