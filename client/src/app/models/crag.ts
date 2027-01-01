import { AbstractModel } from './abstract-model';
import { File } from './file';
import { Sector } from './sector';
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
import { topoCragRouterLink } from './topo-router-link';
import { parseServerUtcDate } from '../utility/parse-server-utc-date';

/**
 * Model of a climbing crag.
 */
export class Crag extends IsClosable(HasOrderIndex(HasSlug(AbstractModel))) {
  name: string;
  description: string;
  shortDescription: string;
  rules: string;
  rulesTitle: string | null;
  rulesUpdatedAt: Date | null;
  portraitImage: File;
  sectors: Sector[];
  lineCount: number;
  /** Only set by the list endpoints. */
  gradeDistribution: GradeDistribution | null = null;
  ascentCount: number;
  imageCount: number;
  commentCount: number;
  sectorCount: number;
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
   * Parses a crag.
   *
   * @param payload Crag json payload.
   * @return Parsed Crag.
   */
  public static deserialize(payload: any): Crag {
    const crag = new Crag();
    AbstractModel.deserializeAbstractAttributes(crag, payload);
    deserializeClosableAttributes(crag, payload);
    deserializeSlugAttributes(crag, payload);
    deserializeOrderIndexAttributes(crag, payload);
    crag.name = payload.name;
    crag.description = payload.description;
    crag.shortDescription = payload.shortDescription;
    crag.rules = payload.rules;
    crag.rulesTitle = payload.rulesTitle ?? null;
    crag.rulesUpdatedAt = parseServerUtcDate(payload.rulesUpdatedAt);
    crag.secret = payload.secret;
    crag.publicationStatus = payload.publicationStatus ?? 'published';
    crag.portraitImage = payload.portraitImage
      ? File.deserialize(payload.portraitImage)
      : null;
    crag.sectors = payload.sectors
      ? payload.sectors.map(Sector.deserialize)
      : null;
    crag.lineCount = payload.lineCount;
    crag.gradeDistribution = payload.gradeDistribution ?? null;
    crag.ascentCount = payload.ascentCount;
    crag.imageCount = payload.imageCount;
    crag.commentCount = payload.commentCount;
    crag.sectorCount = payload.sectorCount;
    crag.taskCount = payload.taskCount;
    crag.mapMarkers = payload.mapMarkers
      ? payload.mapMarkers.map(MapMarker.deserialize)
      : null;
    crag.routerLink = topoCragRouterLink(crag);
    crag.condicasterCragId = payload.condicasterCragId ?? null;
    crag.condicasterCragName = payload.condicasterCragName ?? null;
    crag.hasCondicaster = !!payload.hasCondicaster;
    crag.condiscore = payload.condiscore ?? null;
    return crag;
  }

  /**
   * Marshals a Crag.
   *
   * @param crag Crag to marshall.
   * @return Marshalled Crag.
   */
  public static serialize(crag: Crag): any {
    return {
      ...serializeClosableAttributes(crag),
      ...{
        name: crag.name,
        description: crag.description,
        shortDescription: crag.shortDescription,
        rules: crag.rules,
        rulesTitle: crag.rulesTitle,
        secret: crag.secret,
        portraitImage: crag.portraitImage ? crag.portraitImage.id : null,
        mapMarkers: crag.mapMarkers
          ? crag.mapMarkers.map(MapMarker.serialize)
          : null,
        condicasterCragId: crag.condicasterCragId,
        condicasterCragName: crag.condicasterCragName,
      },
    };
  }
}
