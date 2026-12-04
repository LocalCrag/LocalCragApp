import { Line } from './line';
import { Video } from './video';

describe('Line.playableVideoCount', () => {
  function group(video: Video | null) {
    return {
      ascentId: 'ascent',
      user: { id: 'user', slug: 'user', firstname: 'A', lastname: 'B' },
      video,
    };
  }

  it('counts line videos and ascent videos that have a video', () => {
    const line = new Line();
    const video = new Video();
    line.videos = [video, video];
    line.ascentVideos = [group(video), group(null)];

    expect(line.playableVideoCount()).toBe(3);
  });

  it('is zero when the line has no videos', () => {
    const line = new Line();

    expect(line.playableVideoCount()).toBe(0);
  });
});
