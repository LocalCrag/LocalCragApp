from webargs_schemas.uuid_string import UUIDString

move_line_args = {
    "areaId": UUIDString(required=True),
}

move_area_args = {
    "sectorId": UUIDString(required=True),
}

move_sector_args = {
    "cragId": UUIDString(required=True),
}

move_topo_image_args = {
    "areaId": UUIDString(required=True),
}
