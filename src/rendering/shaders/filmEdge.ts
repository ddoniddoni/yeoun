// A 35mm film border, as on a scanned negative: dark film base around the picture, sprocket holes
// along both long edges lit by the scanner, and an orange frame number printed beside the holes.
// Film runs along the long side (landscape in a square). Paper-like: drawn after the master mix with
// the unbent position. Also holds the date-stamp style uniforms, which follow it.
export const FILM_EDGE_SKSL = `
uniform float filmEdge;
uniform float stampFormat;
uniform float stampColor;

float3 stampColorRgb() {
  return stampColor < 0.5 ? float3(1.0, 0.43, 0.12) : stampColor < 1.5 ? float3(1.0, 0.8, 0.22) : float3(0.95, 0.22, 0.14);
}
// Position along the film (u, long side) and across it (v, short side), and the two lengths.
float4 filmFrame(float2 p) {
  return size.x >= size.y ? float4(p.x, p.y, size.x, size.y) : float4(p.y, p.x, size.y, size.x);
}
// The band holding the holes on each long edge, and the gap between frames at each short end.
float filmBand() { return filmEdge * 0.13 * min(size.x, size.y); }
float filmGap() { return filmEdge * 0.025 * min(size.x, size.y); }
float filmRoundedBox(float2 q, float2 halfSize, float radius) {
  float2 d = abs(q) - (halfSize - radius);
  return length(max(d, float2(0.0))) + min(max(d.x, d.y), 0.0) - radius;
}
float filmEdgeMask(float2 p) {
  if (filmEdge <= 0.0) return 0.0;
  float4 f = filmFrame(p);
  float aa = max(1.0, max(size.x, size.y) / 1600.0);
  float2 halfWindow = float2(f.z * 0.5 - filmGap(), f.w * 0.5 - filmBand());
  float outside = filmRoundedBox(f.xy - f.zw * 0.5, halfWindow, 0.01 * filmEdge * f.w);
  return smoothstep(-aa, aa, outside);
}
float filmTriangle(float2 q, float aa) {
  // A small arrow pointing along the film, in a glyph cell (0..1 high).
  float inside = min(q.x, 0.55 * (1.0 - abs(q.y - 0.5) * 2.0) - q.x * 0.5);
  return q.x > 0.6 ? 0.0 : smoothstep(-aa, aa, inside);
}
// The frame number and the next half frame, like 12 > 12A, from the grain seed so every shot differs.
float filmPrint(float2 q, float aa) {
  float number = mod(floor(seed), 36.0) + 1.0;
  float tens = floor(number / 10.0), ones = mod(number, 10.0);
  float result = 0.0;
  result = max(result, tens > 0.5 ? digitMask(q, tens, aa) : 0.0);
  result = max(result, digitMask(q - float2(0.7, 0.0), ones, aa));
  result = max(result, filmTriangle(q - float2(1.6, 0.0), aa));
  float2 next = q - float2(2.5, 0.0);
  result = max(result, tens > 0.5 ? digitMask(next, tens, aa) : 0.0);
  result = max(result, digitMask(next - float2(0.7, 0.0), ones, aa));
  result = max(result, segmentMask(next - float2(1.4, 0.0), 119.0, aa)); // A
  return result;
}
float3 filmEdgeColor(float2 p) {
  float4 f = filmFrame(p);
  float band = filmBand();
  float aa = max(1.0, max(size.x, size.y) / 1600.0);
  float3 color = float3(0.075, 0.068, 0.06);
  // Sprocket holes: 0.55 x 0.4 of the band, every 1.5 bands, centred on the frame's middle.
  float pitch = 1.5 * band;
  float along = mod(f.x - f.z * 0.5 + 0.5 * pitch, pitch) - 0.5 * pitch;
  float across = min(abs(f.y - band * 0.5), abs(f.y - (f.w - band * 0.5)));
  float hole = filmRoundedBox(float2(along, across), float2(0.275, 0.2) * band, 0.08 * band);
  color = mix(color, float3(0.93, 0.92, 0.88), 1.0 - smoothstep(-aa, aa, hole));
  // Edge print between the picture and the holes of the far long edge.
  float glyph = 0.2 * band;
  float2 q = float2(f.x - f.z * 0.3, f.y - (f.w - band + 0.04 * band)) / max(glyph, 0.0001);
  if (glyph > 0.0 && q.x > -0.2 && q.x < 4.6 && q.y > -0.2 && q.y < 1.2) {
    color = mix(color, float3(0.98, 0.52, 0.14), 0.9 * filmPrint(q, 0.6 / glyph));
  }
  return color;
}
// The date stamp sits inside the picture window.
float2 filmEdgeInset() {
  if (filmEdge <= 0.0) return float2(0.0);
  return size.x >= size.y ? float2(filmGap(), filmBand()) : float2(filmBand(), filmGap());
}
`;
