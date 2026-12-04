import { MenuItemType } from '../enums/menu-item-type';

/** Tools that stay in the account menu and are omitted from the public header and footer. */
const MODERATOR_MENU_ITEM_TYPES = new Set<MenuItemType>([
  MenuItemType.ROCK_EXPLORER,
  MenuItemType.TOPO_QUALITY,
  MenuItemType.RATING_CONTROVERSIES,
]);

export function isModeratorOnlyMenuItem(type: MenuItemType): boolean {
  return MODERATOR_MENU_ITEM_TYPES.has(type);
}
