import { providerForUrl } from '../utility/video-source';

export type VideoSource =
  'youtube' | 'vimeo' | 'instagram' | 'upload' | 'link' | null;

/**
 * A playable video on a line or an ascent.
 */
export class Video {
  id: string | null;
  url: string;
  title: string;
  source: VideoSource;
  fileId: string | null;
  startSeconds: number | null;

  // UI specific attributes for the line video form, not sent to the server.
  showStart = false;
  legacyUrl: string | null = null;
  fileLabel = '';

  /**
   * A video the line form can edit. `source` is the link/upload choice, and
   * the UI fields remember the start-time toggle, a legacy URL, and the file name.
   */
  public static forLineForm(video: Video | null, defaultTitle: string): Video {
    const source =
      video?.fileId || video?.source === 'upload' ? 'upload' : 'link';
    const instagram =
      source !== 'upload' && providerForUrl(video?.url) === 'instagram';
    const formVideo = new Video();
    formVideo.id = video?.id ?? null;
    formVideo.source = source;
    formVideo.url = video?.url ?? null;
    formVideo.title = video?.title ?? defaultTitle;
    formVideo.fileId = video?.fileId ?? null;
    formVideo.startSeconds = instagram ? null : (video?.startSeconds ?? null);
    formVideo.showStart = !instagram && (video?.startSeconds ?? 0) > 0;
    formVideo.legacyUrl =
      source === 'link' && video?.url && !providerForUrl(video.url)
        ? video.url
        : null;
    formVideo.fileLabel =
      source === 'upload' ? video?.title || video?.url || '' : '';
    return formVideo;
  }

  public static deserialize(payload: any): Video {
    const video = new Video();
    video.id = payload.id ?? null;
    video.url = payload.url;
    video.title = payload.title;
    video.source = payload.source ?? null;
    video.fileId = payload.fileId ?? null;
    video.startSeconds = payload.startSeconds ?? null;
    return video;
  }

  public static serialize(video: Video): any {
    return {
      id: video.id ?? null,
      url: video.url,
      title: video.title || 'Video',
      source: video.source ?? null,
      fileId: video.fileId ?? null,
      startSeconds: video.startSeconds ?? null,
    };
  }
}
