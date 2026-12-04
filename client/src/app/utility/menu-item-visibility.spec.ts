import { MenuItemType } from '../enums/menu-item-type';
import { isModeratorOnlyMenuItem } from './menu-item-visibility';

describe('menu item visibility', () => {
  it('keeps topo tools for moderators only', () => {
    expect(isModeratorOnlyMenuItem(MenuItemType.ROCK_EXPLORER)).toBe(true);
    expect(isModeratorOnlyMenuItem(MenuItemType.TOPO_QUALITY)).toBe(true);
    expect(isModeratorOnlyMenuItem(MenuItemType.RATING_CONTROVERSIES)).toBe(
      true,
    );
  });

  it('leaves public menu types visible to everyone', () => {
    expect(isModeratorOnlyMenuItem(MenuItemType.TOPO)).toBe(false);
    expect(isModeratorOnlyMenuItem(MenuItemType.NEWS)).toBe(false);
    expect(isModeratorOnlyMenuItem(MenuItemType.URL)).toBe(false);
    expect(isModeratorOnlyMenuItem(MenuItemType.HISTORY)).toBe(false);
  });
});
