import { File } from './file';

describe('File.deserialize', () => {
  const basePayload = {
    id: 'f1',
    filename: 'https://cdn.example.org/bucket/abc.jpg',
    width: 100,
    height: 50,
  };

  it('keeps the original filename when the API sends it', () => {
    const file = File.deserialize({
      ...basePayload,
      originalFilename: 'IMG_0001.jpg',
    });
    expect(file.originalFilename).toBe('IMG_0001.jpg');
  });

  it('uses null when the API hides the original filename', () => {
    expect(
      File.deserialize({ ...basePayload, originalFilename: null })
        .originalFilename,
    ).toBeNull();
    expect(File.deserialize(basePayload).originalFilename).toBeNull();
  });
});
