import { MenuItemPosition } from '../enums/menu-item-position';
import { MenuItemType } from '../enums/menu-item-type';
import { MenuItem } from './menu-item';

/** Keys of `menu_item_args` in server/src/webargs_schemas/menu_item_args.py. */
const MENU_ITEM_ARGS = [
  'icon',
  'menuPage',
  'parent',
  'position',
  'title',
  'type',
  'url',
];

describe('MenuItem', () => {
  const payload = {
    id: 'm1',
    timeCreated: '2026-01-01T00:00:00',
    orderIndex: 3,
    type: MenuItemType.TOPO,
    position: MenuItemPosition.TOP,
    icon: 'pi-home',
    url: null,
    title: 'Home',
    menuPage: { id: 'p1', title: 'Page', text: '<p>Hi</p>' },
    parent: 'm0',
  };

  it('deserializes the parent id and order index', () => {
    const item = MenuItem.deserialize(payload);
    expect(item.id).toBe('m1');
    expect(item.orderIndex).toBe(3);
    expect(item.parentId).toBe('m0');
    expect(item.menuPage.id).toBe('p1');
    expect(item.depth).toBe(0);
  });

  it('defaults a missing parent and page to null', () => {
    const item = MenuItem.deserialize({
      ...payload,
      parent: undefined,
      menuPage: null,
    });
    expect(item.parentId).toBeNull();
    expect(item.menuPage).toBeNull();
  });

  it('serializes the page id and parent under the server keys', () => {
    const body = MenuItem.serialize(MenuItem.deserialize(payload));
    expect(Object.keys(body).sort()).toEqual(MENU_ITEM_ARGS);
    expect(body).toEqual({
      type: payload.type,
      position: payload.position,
      icon: 'pi-home',
      menuPage: 'p1',
      parent: 'm0',
      url: null,
      title: 'Home',
    });
  });
});
