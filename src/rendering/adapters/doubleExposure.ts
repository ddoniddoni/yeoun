import { File } from 'expo-file-system';
import { BlendMode, ClipOp, FilterMode, ImageFormat, MipmapMode, Skia, type SkCanvas, type SkImage, type SkPaint, type SkSurface } from '@shopify/react-native-skia';
import type { Draft, Snapshot } from '../../domain/capture/controller';
import { draftFile, removeFile } from '../../platform/files/drafts';
import { neutralizeOrientation, orientationTransform, type ExifOrientation } from './jpegOrientation';
import { releaseNativeResources, type NativeResource } from './lutResources';
import { coverPlacement } from '../reference/exposureBlend';
import { halfFrameLayout } from '../reference/halfFrame';
import { PHOTO_STRIP_PAPER_COLOR, PHOTO_STRIP_SHOTS, photoStripLayout, stripPlacement } from '../reference/photoStrip';

type Layer = { image: SkImage; orientation: ExifOrientation; width: number; height: number };

function drawOriented(canvas: SkCanvas, layer: Layer, paint?: SkPaint) {
  const [a, b, c, d, tx, ty] = orientationTransform(layer.orientation, layer.image.width(), layer.image.height());
  canvas.concat([a!, c!, tx!, b!, d!, ty!, 0, 0, 1]);
  canvas.drawImageOptions(layer.image, 0, 0, FilterMode.Linear, MipmapMode.None, paint ?? null);
}

/**
 * Two raw camera JPEGs become one upright, uncropped source the size of the first shot.
 * The second covers the first (centred) and is Screen-blended in encoded sRGB. No look is applied
 * here: the usual export filters the blend, so preview contract, editing and recovery are unchanged.
 * Runs on the RN JS runtime's own Skia context; no camera texture or frame crosses here.
 */
function decodeLayer(input: Uint8Array, owned: NativeResource[]): Layer {
  const normalized = neutralizeOrientation(input);
  const data = Skia.Data.fromBytes(normalized.bytes); owned.push(data);
  const image = Skia.Image.MakeImageFromEncoded(data);
  if (!image) throw new Error('Camera JPEG decode failed');
  owned.push(image);
  if (image.width() * image.height() > 16_000_000) throw new Error('JPEG exceeds M0 16MP processing limit');
  const rotated = normalized.orientation >= 5;
  return { image, orientation: normalized.orientation,
    width: rotated ? image.height() : image.width(), height: rotated ? image.width() : image.height() };
}

export function blendExposureJpegs(first: Uint8Array, second: Uint8Array): { bytes: Uint8Array; width: number; height: number } {
  const owned: NativeResource[] = [];
  try {
    const decode = (input: Uint8Array) => decodeLayer(input, owned);
    const base = decode(first), over = decode(second);
    const surface = Skia.Surface.MakeOffscreen(base.width, base.height);
    if (!surface) throw new Error('Double exposure GPU surface unavailable; no downscale applied');
    owned.push(surface);
    const canvas = surface.getCanvas();
    canvas.clear(Skia.Color('black'));
    canvas.save(); drawOriented(canvas, base); canvas.restore();
    const place = coverPlacement(base.width, base.height, over.width, over.height);
    const paint = Skia.Paint(); owned.push(paint);
    paint.setBlendMode(BlendMode.Screen);
    canvas.save();
    canvas.translate(place.x, place.y);
    canvas.scale(place.scale, place.scale);
    drawOriented(canvas, over, paint);
    canvas.restore();
    surface.flush();
    const blended = surface.makeImageSnapshot(); owned.push(blended);
    const bytes = blended.encodeToBytes(ImageFormat.JPEG, 95);
    if (!bytes.length) throw new Error('JPEG encode failed');
    return { bytes, width: base.width, height: base.height };
  } finally { releaseNativeResources(owned); }
}

type Placement = { cell: { x: number; y: number; width: number; height: number }; factor: number; source: { x: number; y: number } };
function drawFrame(canvas: SkCanvas, layer: Layer, frame: Placement) {
  canvas.save();
  canvas.clipRect({ x: frame.cell.x, y: frame.cell.y, width: frame.cell.width, height: frame.cell.height }, ClipOp.Intersect, true);
  canvas.translate(frame.cell.x, frame.cell.y);
  canvas.scale(frame.factor, frame.factor);
  canvas.translate(-frame.source.x, -frame.source.y);
  drawOriented(canvas, layer);
  canvas.restore();
}

/**
 * Photo strip: four raw camera JPEGs become one upright source, each its centred square, one above
 * another on booth paper. Shots are read, decoded and drawn one at a time and released before the
 * next, so at most one full-size camera image is alive beside the strip surface. Unfiltered, like the
 * other joins; the usual export filters the strip as one photo.
 */
export async function joinPhotoStripJpegs(read: (index: number) => Promise<Uint8Array>): Promise<{ bytes: Uint8Array; width: number; height: number }> {
  const owned: NativeResource[] = [];
  try {
    let layout: ReturnType<typeof photoStripLayout> | undefined;
    let surface: SkSurface | null = null;
    for (let index = 0; index < PHOTO_STRIP_SHOTS; index++) {
      const shot: NativeResource[] = [];
      try {
        const layer = decodeLayer(await read(index), shot);
        if (!layout || !surface) {
          layout = photoStripLayout(layer);
          surface = Skia.Surface.MakeOffscreen(layout.width, layout.height);
          if (!surface) throw new Error('Photo strip GPU surface unavailable');
          owned.push(surface);
          surface.getCanvas().clear(Skia.Color(PHOTO_STRIP_PAPER_COLOR));
        }
        drawFrame(surface.getCanvas(), layer, stripPlacement(layer, layout.cells[index]!));
      } finally { releaseNativeResources(shot); }
    }
    if (!surface || !layout) throw new Error('Photo strip has no frames');
    surface.flush();
    const joined = surface.makeImageSnapshot(); owned.push(joined);
    const bytes = joined.encodeToBytes(ImageFormat.JPEG, 95);
    if (!bytes.length) throw new Error('JPEG encode failed');
    return { bytes, width: layout.width, height: layout.height };
  } finally { releaseNativeResources(owned); }
}

/**
 * Half frame: two raw camera JPEGs become one upright source, each its 3:4 camera crop, side by side
 * (stacked for landscape shots) with a thin dark strip between, like a half-frame film strip.
 * Unfiltered, like the double-exposure blend; the usual export filters the pair as one photo.
 */
export function joinHalfFrameJpegs(first: Uint8Array, second: Uint8Array): { bytes: Uint8Array; width: number; height: number } {
  const owned: NativeResource[] = [];
  try {
    const layers = [decodeLayer(first, owned), decodeLayer(second, owned)] as const;
    const layout = halfFrameLayout(layers[0], layers[1]);
    const surface = Skia.Surface.MakeOffscreen(layout.width, layout.height);
    if (!surface) throw new Error('Half-frame GPU surface unavailable');
    owned.push(surface);
    const canvas = surface.getCanvas();
    canvas.clear(Skia.Color('#14120F')); // the unexposed film between the frames
    layout.frames.forEach((frame, index) => drawFrame(canvas, layers[index]!, frame));
    surface.flush();
    const joined = surface.makeImageSnapshot(); owned.push(joined);
    const bytes = joined.encodeToBytes(ImageFormat.JPEG, 95);
    if (!bytes.length) throw new Error('JPEG encode failed');
    return { bytes, width: layout.width, height: layout.height };
  } finally { releaseNativeResources(owned); }
}

/**
 * The combined source is owned by the last shot's snapshot; the caller removes the raw sources.
 * A half-frame snapshot joins a pair, a strip joins four; any other blends a pair as a double exposure.
 */
export async function combineExposures(drafts: readonly Draft[], snapshot: Snapshot): Promise<Draft> {
  const kind = snapshot.aspect === 'half' ? 'half' : snapshot.aspect === 'strip' ? 'strip' : 'double';
  const expected = kind === 'strip' ? PHOTO_STRIP_SHOTS : 2;
  if (drafts.length !== expected) throw new Error(`Expected ${expected} shots, got ${drafts.length}`);
  const file = draftFile(snapshot.id, kind === 'half' ? 'half-frame.jpg' : kind === 'strip' ? 'photo-strip.jpg' : 'double-exposure.jpg');
  const read = (index: number) => new File(drafts[index]!.sourceUri).bytes();
  try {
    const result = kind === 'strip' ? await joinPhotoStripJpegs(read)
      : kind === 'half' ? joinHalfFrameJpegs(await read(0), await read(1)) : blendExposureJpegs(await read(0), await read(1));
    file.write(result.bytes);
    if (!file.exists || file.size === 0) throw new Error('Combined exposure write failed');
    return { sourceUri: file.uri, width: result.width, height: result.height, orientation: 'up', mirrored: false };
  } catch (error) { await removeFile(file.uri); throw error; }
}
