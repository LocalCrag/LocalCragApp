import { Video } from './video';

/** Keys of `VideosArgsSchema` in server/src/webargs_schemas/video_args.py. */
const VIDEO_ARGS = ['fileId', 'id', 'source', 'startSeconds', 'title', 'url'];

describe('Video', () => {
  it('round-trips a link video', () => {
    const json = {
      id: 'v1',
      url: 'https://www.youtube.com/watch?v=abc',
      title: 'Send',
      source: 'youtube',
      fileId: null,
      startSeconds: 42,
    };
    const body = Video.serialize(Video.deserialize(json));
    expect(body).toEqual(json);
    expect(Object.keys(body).sort()).toEqual(VIDEO_ARGS);
  });

  it('defaults missing fields to null', () => {
    const video = Video.deserialize({ url: 'https://x.test', title: 'T' });
    expect(video.id).toBeNull();
    expect(video.source).toBeNull();
    expect(video.fileId).toBeNull();
    expect(video.startSeconds).toBeNull();
  });

  it('falls back to "Video" for an empty title, which the server requires', () => {
    const video = Video.deserialize({ url: 'https://x.test', title: '' });
    expect(Video.serialize(video).title).toBe('Video');
  });

  describe('forLineForm', () => {
    it('creates an empty link video with the default title', () => {
      const video = Video.forLineForm(null, 'Line video');
      expect(video.source).toBe('link');
      expect(video.title).toBe('Line video');
      expect(video.url).toBeNull();
      expect(video.showStart).toBe(false);
      expect(video.legacyUrl).toBeNull();
    });

    it('marks uploads and labels them with the title', () => {
      const video = Video.forLineForm(
        Video.deserialize({
          id: 'v1',
          url: '/media/v.mp4',
          title: 'Clip',
          fileId: 'f1',
          source: 'upload',
          startSeconds: 0,
        }),
        'Default',
      );
      expect(video.source).toBe('upload');
      expect(video.fileId).toBe('f1');
      expect(video.fileLabel).toBe('Clip');
    });

    it('shows the start time for YouTube links', () => {
      const video = Video.forLineForm(
        Video.deserialize({
          url: 'https://www.youtube.com/watch?v=abc',
          title: 'T',
          startSeconds: 30,
        }),
        'Default',
      );
      expect(video.showStart).toBe(true);
      expect(video.startSeconds).toBe(30);
    });

    it('keeps unknown provider URLs as legacy links', () => {
      const video = Video.forLineForm(
        Video.deserialize({ url: 'https://example.com/clip', title: 'T' }),
        'Default',
      );
      expect(video.legacyUrl).toBe('https://example.com/clip');
    });
  });
});
