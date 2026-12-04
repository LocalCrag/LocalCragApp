import { filesMatchingAccept } from './file-drop';

function file(name: string, type: string): File {
  return new File(['x'], name, { type });
}

describe('filesMatchingAccept', () => {
  it('keeps every file when accept is empty', () => {
    const files = [file('a.png', 'image/png'), file('b.txt', 'text/plain')];

    expect(filesMatchingAccept(files, '', true)).toEqual(files);
  });

  it('filters by mime type and keeps the first match for a single file', () => {
    const png = file('a.png', 'image/png');
    const jpeg = file('b.jpg', 'image/jpeg');

    expect(
      filesMatchingAccept(
        [file('notes.txt', 'text/plain'), png, jpeg],
        'image/png, image/jpeg',
        false,
      ),
    ).toEqual([png]);
  });

  it('matches a wildcard and an extension when the dropped file has no type', () => {
    const photo = file('cliff.JPG', '');
    const clip = file('send.mov', '');

    expect(filesMatchingAccept([photo], 'image/*', true)).toEqual([photo]);
    expect(filesMatchingAccept([clip, photo], 'video/quicktime', true)).toEqual(
      [clip],
    );
  });
});
