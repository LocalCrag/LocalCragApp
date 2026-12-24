import { File, resolveFileUrl } from './file';
import { environment } from '../../environments/environment';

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

  it('keeps storage URLs as they are', () => {
    const file = File.deserialize({ ...basePayload, thumbnailM: true });
    expect(file.path).toBe('https://cdn.example.org/bucket/abc.jpg');
    expect(file.thumbnailM).toBe('https://cdn.example.org/bucket/abc_m.jpg');
  });

  it('loads files of secret spots and their thumbnails from the API', () => {
    const file = File.deserialize({
      ...basePayload,
      filename: '/api/files/private/abc.jpg',
      thumbnailM: true,
    });
    const base = `${environment.apiHost}/api/files/private/`;
    expect(file.filename).toBe(`${base}abc.jpg`);
    expect(file.path).toBe(`${base}abc.jpg`);
    expect(file.thumbnailM).toBe(`${base}abc_m.jpg`);
    expect(file.srcSet).toContain(`${base}abc_m.jpg`);
  });
});

describe('resolveFileUrl', () => {
  it('puts the API host in front of API paths only', () => {
    expect(
      resolveFileUrl('/api/files/private/abc.jpg', 'https://api.example.org'),
    ).toBe('https://api.example.org/api/files/private/abc.jpg');
    expect(resolveFileUrl('/api/files/private/abc.jpg', '')).toBe(
      '/api/files/private/abc.jpg',
    );
    expect(
      resolveFileUrl('https://cdn.example.org/b/abc.jpg', 'https://api'),
    ).toBe('https://cdn.example.org/b/abc.jpg');
  });
});
