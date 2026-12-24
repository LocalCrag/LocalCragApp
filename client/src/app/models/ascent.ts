import { AbstractModel } from './abstract-model';
import { Line } from './line';
import { Video } from './video';
import {
  formatLocalCalendarDate,
  parseLocalCalendarDate,
} from '../utility/local-calendar-date';
import { User } from './user';
import { Area } from './area';
import { Sector } from './sector';
import { Crag } from './crag';
import { Reaction, Reactions } from './reactions';

export class Ascent extends AbstractModel {
  flash: boolean;
  fa: boolean;
  soft: boolean;
  hard: boolean;
  withKneepad: boolean;
  gradeValue: number;
  rating: number;
  comment: string;
  video: Video | null;
  faRemovedByModerator = false;
  videoRemovedByModerator = false;
  year: number;
  date: Date;
  line: Line;
  area: Area;
  sector: Sector;
  crag: Crag;
  createdBy: User;
  reactions: Reactions;
  commentCount: number;

  // Helpers for easier template usage
  routerLinkCrag: string;
  routerLinkSector: string;
  routerLinkArea: string;
  routerLinkLine: string;
  routerLinkCreatedBy: string;

  public static deserialize(payload: any): Ascent {
    const ascent = new Ascent();
    AbstractModel.deserializeAbstractAttributes(ascent, payload);
    ascent.gradeValue = payload.gradeValue;
    ascent.flash = payload.flash;
    ascent.fa = payload.fa;
    ascent.soft = payload.soft;
    ascent.hard = payload.hard;
    ascent.withKneepad = payload.withKneepad;
    ascent.rating = payload.rating;
    ascent.comment = payload.comment;
    ascent.video = payload.video ? Video.deserialize(payload.video) : null;
    ascent.faRemovedByModerator = !!payload.faRemovedByModerator;
    ascent.videoRemovedByModerator = !!payload.videoRemovedByModerator;
    ascent.year = payload.year;
    ascent.date = payload.date ? parseLocalCalendarDate(payload.date) : null;
    ascent.line = payload.line ? Line.deserialize(payload.line) : null;
    ascent.crag = payload.crag ? Crag.deserialize(payload.crag) : null;
    ascent.sector = payload.sector ? Sector.deserialize(payload.sector) : null;
    ascent.area = payload.area ? Area.deserialize(payload.area) : null;
    ascent.createdBy = User.deserialize(payload.createdBy);
    ascent.reactions = payload.reactions
      ? payload.reactions.map(Reaction.deserialize)
      : [];
    ascent.commentCount = payload.commentCount ?? 0;

    ascent.routerLinkCrag = `/topo/${ascent.crag.slug}`;
    ascent.routerLinkSector = `${ascent.routerLinkCrag}/${ascent.sector.slug}`;
    ascent.routerLinkArea = `${ascent.routerLinkSector}/${ascent.area.slug}`;
    ascent.routerLinkLine = `${ascent.routerLinkArea}/${ascent.line.slug}`;
    ascent.routerLinkCreatedBy = `/users/${ascent.createdBy.slug}`;

    return ascent;
  }

  public static serialize(ascent: Ascent): any {
    return {
      flash: ascent.flash,
      fa: ascent.fa,
      soft: ascent.soft,
      hard: ascent.hard,
      withKneepad: ascent.withKneepad,
      rating: ascent.rating,
      comment: ascent.comment,
      video: ascent.video ? Video.serialize(ascent.video) : null,
      year: ascent.year,
      gradeValue: ascent.gradeValue,
      line: ascent.line.id,
      date: ascent.date ? formatLocalCalendarDate(ascent.date) : null,
    };
  }
}
