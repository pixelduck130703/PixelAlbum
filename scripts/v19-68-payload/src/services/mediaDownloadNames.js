// Export names use the original uploaded file, never a generated crop or blob URL.
export function sourceFileName(value, fallback = 'image') {
  if (typeof value !== 'string') return fallback;
  const leaf = value.split(/[\\/]/).pop();
  return leaf && leaf.trim() && leaf !== '.' && leaf !== '..' ? leaf : fallback;
}

function stem(value, fallback) {
  const name = sourceFileName(value, fallback);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

// The output extension describes the actual encoded format, not the source codec.
export function videoDownloadName(sourceName, mimeType = 'video/mp4') {
  const extension = String(mimeType).split(';')[0].trim().toLowerCase() === 'video/webm' ? '.webm' : '.mp4';
  const name = sourceFileName(sourceName, 'video');
  // Preserve the entire original name, including uppercase extension, if compatible.
  if (name.toLowerCase().endsWith(extension)) return name;
  return stem(name, 'video') + extension;
}

// All generated media from a divided image retain the same ORIGINAL file name
// for export provenance, even after cropping, deleting, or reordering frames.
export function dividedMedia(originalUrl, originalName, pieces, includeOriginal) {
  const name = sourceFileName(originalName, 'image');
  const files = includeOriginal && originalUrl ? [originalUrl, ...pieces] : [...pieces];
  return { files, names: files.map(() => name) };
}

// The ZIP preserves the original optional file's bytes and name. If its name
// collides with a numbered crop on Windows, isolate only that original file.
export function addDividedImagesToZip(zip, sourceName, pieces, originalData = null) {
  const input = sourceFileName(sourceName, 'image.png');
  const pieceNames = pieces.map((_, index) => `${index + 1}.jpg`);
  if (originalData !== null) {
    const collision = pieceNames.some(name => name.toLowerCase() === input.toLowerCase());
    zip.file(collision ? 'original/' + input : input, originalData);
  }
  pieces.forEach((dataUrl, index) => {
    // Canvas crops are JPEG bytes regardless of the original extension.
    const comma = dataUrl.indexOf(',');
    if (comma < 0 || !dataUrl.startsWith('data:image/jpeg;base64,')) throw new Error('Ảnh cắt không đúng định dạng JPEG.');
    zip.file(pieceNames[index], dataUrl.slice(comma + 1), { base64: true });
  });
  return stem(input, 'image') + '.zip';
}
