// Lens effects in oriented crop coordinates. They move or spread where the photo is read from,
// so they run before every other look step; paper, stamp, grain and vignette stay on the film plane.
// Uniforms follow the colour-grade block, in this order.
export const LENS_SKSL = `
uniform float fisheye;
uniform float edgeBlur;
uniform float prism;

// The crop map is affine: its 2x2 part converts a crop-space offset back to source pixels.
float2 cropToSource(float2 v) {
  float det = a * d - b * c;
  return abs(det) < 0.000001 ? float2(0.0) : float2(d * v.x - c * v.y, a * v.y - b * v.x) / det;
}
// Barrel distortion that keeps the corners: radius r (1 at the corner) reads from r * (1 - k + k r^2).
// The centre is magnified up to 2x at full strength and nothing is read from outside the frame.
float2 fisheyePoint(float2 p) {
  if (fisheye <= 0.0) return p;
  float2 centre = size * 0.5;
  float reach = length(centre);
  float2 q = (p - centre) / reach;
  float k = 0.5 * fisheye;
  return centre + q * (1.0 - k + k * dot(q, q)) * reach;
}
// A soft lens: sharp in the middle, spreading towards the edges. Three rings of six taps, turned by a
// per-pixel angle from the photo's grain seed, so a wide spread reads as soft grain instead of copies.
float3 lensBase(float2 xy, float2 p) {
  float3 centre = linearColor(looked.eval(xy));
  if (edgeBlur <= 0.0) return centre;
  float2 q = (p - size * 0.5) / length(size * 0.5);
  float radius = edgeBlur * 0.009 * max(size.x, size.y) * smoothstep(0.25, 1.0, length(q));
  if (radius < 0.5) return centre;
  float turn = retroHash(p, 11.0) * 1.0471976;
  float3 sum = centre * 1.5;
  for (int i = 0; i < 6; ++i) {
    float angle = float(i) * 1.0471976 + turn;
    float2 inner = float2(cos(angle), sin(angle)) * radius * 0.33;
    float2 middle = float2(cos(angle + 0.3490659), sin(angle + 0.3490659)) * radius * 0.66;
    float2 outer = float2(cos(angle + 0.6981317), sin(angle + 0.6981317)) * radius;
    sum += linearColor(looked.eval(xy + cropToSource(inner))) * 1.5 + linearColor(looked.eval(xy + cropToSource(middle))) * 1.2 +
      linearColor(looked.eval(xy + cropToSource(outer)));
  }
  return sum / 23.7;
}
// A prism ghost: bright parts repeat once, shifted up-right, through a rainbow that runs across the frame.
float3 prismLook(float2 xy, float2 p, float3 color) {
  if (prism <= 0.0) return color;
  float2 shift = float2(0.8, -0.6) * prism * 0.04 * min(size.x, size.y);
  float3 ghost = linearColor(looked.eval(xy + cropToSource(shift)));
  float glow = smoothstep(0.3, 0.85, dot(ghost, float3(0.2126, 0.7152, 0.0722)));
  float3 tint = hueRgb(fract(dot(p / size, float2(0.55, 0.35)) * 1.5));
  return clamp(color + ghost * tint * glow * prism * 0.85, 0.0, 1.0);
}
`;
