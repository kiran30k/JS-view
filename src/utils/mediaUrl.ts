export function toMediaUrl(src: string): string {
  if (!src) return '';
  if (
    src.startsWith('blob:') ||
    src.startsWith('data:') ||
    src.startsWith('http://') ||
    src.startsWith('https://') ||
    src.startsWith('jsview-media://')
  ) {
    return src;
  }
  const normalized = src.replace(/\\/g, '/');
  const encoded = normalized
    .split('/')
    .map((seg, idx) => (idx === 0 && /^[A-Za-z]:$/.test(seg) ? seg : encodeURIComponent(seg)))
    .join('/');
  return `jsview-media://local/${encoded.replace(/^\/+/, '')}`;
}
