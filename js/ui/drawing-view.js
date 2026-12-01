// Reads a chosen picture into its screen-size copy, and shows a stored one.
import { makeDrawing, isDrawing } from '../lib/drawing.js';
import { h } from './dom.js';

export async function readDrawing(file) {
  let picture;
  try {
    picture = await createImageBitmap(file);
  } catch {
    throw new Error(`${file.name} is not a picture this browser can read.`);
  }
  const encode = ({ width, height }, type) => {
    const canvas = h('canvas', { width, height });
    const pen = canvas.getContext('2d');
    // White behind it, so dark lines on a clear background stay visible.
    pen.fillStyle = '#fff';
    pen.fillRect(0, 0, width, height);
    pen.imageSmoothingQuality = 'high';
    pen.drawImage(picture, 0, 0, width, height);
    return canvas.toDataURL(type, 0.85);
  };
  try {
    return makeDrawing(picture, encode);
  } finally {
    picture.close();
  }
}

/** The image element, or null for anything that is not a stored drawing. */
export const drawingImage = (drawing, alt) =>
  (isDrawing(drawing) ? h('img', { src: drawing.image, alt, width: drawing.width, height: drawing.height }) : null);
