from enum import Enum


class MenuItemTypeEnum(Enum):
    """
    All possible types of menu items.
    """

    MENU_PAGE = "MENU_PAGE"
    TOPO = "TOPO"
    ASCENTS = "ASCENTS"
    RANKING = "RANKING"
    NEWS = "NEWS"
    GALLERY = "GALLERY"
    HISTORY = "HISTORY"
    ROCK_EXPLORER = "ROCK_EXPLORER"
    TOPO_QUALITY = "TOPO_QUALITY"
    RATING_CONTROVERSIES = "RATING_CONTROVERSIES"
    URL = "URL"
    CONTAINER = "CONTAINER"
