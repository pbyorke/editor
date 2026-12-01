// Chapter drawings: how big the screen-size copy is. Encoding is the browser's job, passed in.
export const MAX_WIDTH = 1200;
/** Of the stored picture, as text. A database record holds 1 MB; firestore.rules has the same figure. */
export const MAX_CHARS = 700 * 1024;
const MIN_WIDTH = 300;

/** Narrowed to at most max, keeping the shape; never enlarged. */
export function sizeFor(width, height, max) {
  const scale = Math.min(1, max / width);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** A PNG if it fits, otherwise a JPEG, otherwise narrower JPEGs. */
export function makeDrawing({ width, height }, encode) {
  let size = sizeFor(width, height, MAX_WIDTH);
  const fitted = type => {
    const image = encode(size, type);
    return image.length <= MAX_CHARS ? { image, ...size } : null;
  };
  let drawing = fitted('image/png') ?? fitted('image/jpeg');
  while (!drawing && size.width > MIN_WIDTH) {
    size = sizeFor(width, height, Math.max(MIN_WIDTH, Math.floor(size.width * 0.8)));
    drawing = fitted('image/jpeg');
  }
  if (!drawing) throw new Error('That picture is too large, even after shrinking.');
  return drawing;
}

export const isDrawing = value => typeof value?.image === 'string' && /^data:image\/(png|jpeg);base64,/.test(value.image);

export const drawingAlt = number => `Drawing for Chapter ${number}`;
