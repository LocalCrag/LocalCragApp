import { AbstractModel } from './abstract-model';
import { ThumbnailWidths } from '../enums/thumbnail-widths';
import { normalizeImageFocusY } from '../utility/image-focus';
import { environment } from '../../environments/environment';

/**
 * Files of secret spots are served by the API. The server sends them as a path on the API
 * ("/api/files/private/<name>"), which needs the API host in front. Every other file comes as a
 * full URL of the object storage.
 */
export const resolveFileUrl = (
  filename: string,
  apiHost: string = environment.apiHost,
): string =>
  filename?.startsWith('/api/') ? `${apiHost}${filename}` : filename;

/**
 * Model of a file object.
 */
export class File extends AbstractModel {
  filename: string;
  /** Name of the file on the uploader's device. Only sent to the uploader and moderators, null otherwise. */
  originalFilename: string | null;
  width: number;
  height: number;
  thumbnailXS: string;
  thumbnailS: string;
  thumbnailM: string;
  thumbnailL: string;
  thumbnailXL: string;
  path: string;
  srcSet: string;
  focusY: number | null;
  /** Stored bytes of the original object plus its thumbnails. */
  fileSize: number;
  /** User id of the account that uploaded this file. Null on older rows. */
  createdById: string | null;
  /** Camera GPS from the upload response. Absent on public file payloads. */
  exifLat: number | null;
  exifLng: number | null;
  /** Client-only snapshot used to detect focus edits before save. */
  focusYAtLoad: number | null;

  /**
   * Parses a file object.
   *
   * @param payload File json payload.
   * @return Parsed file.
   */
  public static deserialize(payload: any): File {
    const media = new File();
    AbstractModel.deserializeAbstractAttributes(media, payload);
    media.filename = resolveFileUrl(payload.filename);
    media.originalFilename = payload.originalFilename ?? null;
    media.width = payload.width;
    media.height = payload.height;
    media.path = media.filename;
    media.thumbnailXS = payload.thumbnailXS
      ? media.path.replace(/.([^.]*)$/, '_xs.' + '$1')
      : null;
    media.thumbnailS = payload.thumbnailS
      ? media.path.replace(/.([^.]*)$/, '_s.' + '$1')
      : null;
    media.thumbnailM = payload.thumbnailM
      ? media.path.replace(/.([^.]*)$/, '_m.' + '$1')
      : null;
    media.thumbnailL = payload.thumbnailL
      ? media.path.replace(/.([^.]*)$/, '_l.' + '$1')
      : null;
    media.thumbnailXL = payload.thumbnailXL
      ? media.path.replace(/.([^.]*)$/, '_xl.' + '$1')
      : null;
    media.focusY = payload.focusY ?? null;
    media.fileSize = payload.fileSize ?? 0;
    media.createdById = payload.createdById ?? null;
    media.exifLat = payload.exifLat ?? null;
    media.exifLng = payload.exifLng ?? null;
    media.snapshotFocusYAtLoad();

    // Build srcSet
    const srcSetEntries = [
      { url: media.thumbnailXS, width: ThumbnailWidths.XS },
      { url: media.thumbnailS, width: ThumbnailWidths.S },
      { url: media.thumbnailM, width: ThumbnailWidths.M },
      { url: media.thumbnailL, width: ThumbnailWidths.L },
      { url: media.thumbnailXL, width: ThumbnailWidths.XL },
    ];
    media.srcSet = srcSetEntries
      .filter((entry) => entry.url !== null)
      .map((entry) => `${entry.url} ${entry.width}w`)
      .join(', ');

    // When sizes are missing, set the next available size
    if (!media.thumbnailXS) {
      media.thumbnailXS = media.path;
    }
    if (!media.thumbnailS) {
      media.thumbnailS =
        media.width > ThumbnailWidths.XS ? media.path : media.thumbnailXS;
    }
    if (!media.thumbnailM) {
      media.thumbnailM =
        media.width > ThumbnailWidths.S ? media.path : media.thumbnailS;
    }
    if (!media.thumbnailL) {
      media.thumbnailL =
        media.width > ThumbnailWidths.M ? media.path : media.thumbnailM;
    }
    if (!media.thumbnailXL) {
      media.thumbnailXL =
        media.width > ThumbnailWidths.L ? media.path : media.thumbnailL;
    }
    return media;
  }

  applyFocusY(focusY: number | null): void {
    this.focusY = focusY;
  }

  snapshotFocusYAtLoad(): void {
    this.focusYAtLoad = normalizeImageFocusY(this.focusY);
  }

  /**
   * Marshals a media.
   *
   * @param media Media object to marshall.
   * @return Marshalled media object.
   */
  public static serialize(media: File): any {
    return media.id;
  }
}
