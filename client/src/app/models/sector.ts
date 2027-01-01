import { AbstractModel } from './abstract-model';
import { File } from './file';
import { Area } from './area';
import { Crag } from './crag';
import { MapMarker } from './map-marker';
import {
  deserializeClosableAttributes,
  IsClosable,
  serializeClosableAttributes,
} from './mixins/is-closable';
import {
  deserializeOrderIndexAttributes,
  HasOrderIndex,
} from './mixins/has-order-index';
import { deserializeSlugAttributes, HasSlug } from './mixins/has-slug';
import { GradeDistribution } from './scale';
import { topoSectorRouterLink } from './topo-router-link';
import { parseServerUtcDate } from '../utility/parse-server-utc-date';

/**
 * Model of a climbing crag's sector.
 */
export class Sector extends IsClosable(HasOrderIndex(HasSlug(AbstractModel))) {
  name: string;
  description: string;
  shortDescription: string;
  portraitImage: File;
  rules: string;
  rulesTitle: string | null;
  rulesUpdatedAt: Date | null;
  areas: Area[];
  crag: Crag | null;
  lineCount: number;
  /** Only set by the list endpoints. */
  gradeDistribution: GradeDistribution | null = null;
  ascentCount: number;
  imageCount: number;
  commentCount: number;
  areaCount: number;
  taskCount?: number;
  routerLink: string | null;
  secret: boolean;
  publicationStatus: string;
  mapMarkers: MapMarker[];
  condicasterCragId: number | null = null;
  condicasterCragName: string | null = null;
  hasCondicaster = false;
  condiscore: number | null = null;

  /**
   * Parses a sector.
   *
   * @param payload Sector json payload.
   * @return Parsed Sector.
   */
  public static deserialize(payload: any): Sector {
    const sector = new Sector();
    AbstractModel.deserializeAbstractAttributes(sector, payload);
    deserializeClosableAttributes(sector, payload);
    deserializeSlugAttributes(sector, payload);
    deserializeOrderIndexAttributes(sector, payload);
    sector.name = payload.name;
    sector.description = payload.description;
    sector.secret = payload.secret;
    sector.publicationStatus = payload.publicationStatus ?? 'published';
    sector.shortDescription = payload.shortDescription;
    sector.rules = payload.rules;
    sector.rulesTitle = payload.rulesTitle ?? null;
    sector.rulesUpdatedAt = parseServerUtcDate(payload.rulesUpdatedAt);
    sector.portraitImage = payload.portraitImage
      ? File.deserialize(payload.portraitImage)
      : null;
    sector.areas = payload.areas ? payload.areas.map(Area.deserialize) : null;
    sector.crag = payload.crag ? Crag.deserialize(payload.crag) : null;
    sector.lineCount = payload.lineCount;
    sector.gradeDistribution = payload.gradeDistribution ?? null;
    sector.ascentCount = payload.ascentCount;
    sector.imageCount = payload.imageCount;
    sector.commentCount = payload.commentCount;
    sector.areaCount = payload.areaCount;
    sector.taskCount = payload.taskCount;
    sector.mapMarkers = payload.mapMarkers
      ? payload.mapMarkers.map(MapMarker.deserialize)
      : null;
    sector.routerLink = topoSectorRouterLink(sector);
    sector.condicasterCragId = payload.condicasterCragId ?? null;
    sector.condicasterCragName = payload.condicasterCragName ?? null;
    sector.hasCondicaster = !!payload.hasCondicaster;
    sector.condiscore = payload.condiscore ?? null;
    return sector;
  }

  /**
   * Marshals a Sector.
   *
   * @param sector Sector to marshall.
   * @return Marshalled Sector.
   */
  public static serialize(sector: Sector): any {
    return {
      ...serializeClosableAttributes(sector),
      ...{
        name: sector.name,
        description: sector.description,
        shortDescription: sector.shortDescription,
        secret: sector.secret,
        portraitImage: sector.portraitImage ? sector.portraitImage.id : null,
        rules: sector.rules,
        rulesTitle: sector.rulesTitle,
        mapMarkers: sector.mapMarkers
          ? sector.mapMarkers.map(MapMarker.serialize)
          : null,
        condicasterCragId: sector.condicasterCragId,
        condicasterCragName: sector.condicasterCragName,
      },
    };
  }
}
