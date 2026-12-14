// Colour grading in encoded sRGB, after contrast/saturation and before grain and the textures.
// Uniforms follow the retro block; their order is colorGradeUniforms' order.
export const COLOR_GRADE_SKSL = `
uniform float3 hslRed;
uniform float3 hslOrange;
uniform float3 hslYellow;
uniform float3 hslGreen;
uniform float3 hslBlue;
uniform float3 hslPurple;
uniform float2 shadowTone;
uniform float2 highlightTone;
uniform float splitBalance;

// Smooth partition of unity on the hue circle: each band fades to 0 at its neighbours' centres.
float bandWeight(float h, float center, float before, float after) {
  float d = mod(h - center + 540.0, 360.0) - 180.0;
  float t = d >= 0.0 ? d / after : -d / before;
  return t >= 1.0 ? 0.0 : 1.0 - smoothstep(0.0, 1.0, t);
}
float3 hueRgb(float turns) {
  return clamp(abs(fract(turns + float3(1.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
}
float3 hslShift(float3 color) {
  float3 total = abs(hslRed) + abs(hslOrange) + abs(hslYellow) + abs(hslGreen) + abs(hslBlue) + abs(hslPurple);
  if (total.x + total.y + total.z == 0.0) return color;
  float hi = max(color.r, max(color.g, color.b));
  float lo = min(color.r, min(color.g, color.b));
  float chroma = hi - lo;
  if (chroma <= 0.0001) return color;
  float h = hi == color.r ? mod((color.g - color.b) / chroma, 6.0) : hi == color.g ? (color.b - color.r) / chroma + 2.0 : (color.r - color.g) / chroma + 4.0;
  h *= 60.0;
  float3 shift = hslRed * bandWeight(h, 0.0, 75.0, 30.0) + hslOrange * bandWeight(h, 30.0, 30.0, 30.0) +
    hslYellow * bandWeight(h, 60.0, 30.0, 60.0) + hslGreen * bandWeight(h, 120.0, 60.0, 105.0) +
    hslBlue * bandWeight(h, 225.0, 105.0, 60.0) + hslPurple * bandWeight(h, 285.0, 60.0, 75.0);
  float s = chroma / hi;
  float hue = (h + 30.0 * shift.x) / 360.0;
  float saturation = clamp(s * (1.0 + shift.y), 0.0, 1.0);
  // Near-grey pixels keep their brightness: a hue band says little about them. Darkening scales
  // the colour (down to x0.57); brightening lifts it along a gamma curve, so nothing clips.
  float lift = shift.z * smoothstep(0.0, 0.25, s);
  float value = lift < 0.0 ? hi * exp2(0.8 * lift) : pow(hi, exp2(-0.8 * lift));
  return value * mix(float3(1.0), hueRgb(hue), saturation);
}
// Luminance-neutral tints: shadows and highlights split around a pivot the balance moves.
float3 splitTone(float3 color) {
  if (shadowTone.y <= 0.0 && highlightTone.y <= 0.0) return color;
  float3 luma = float3(0.2126, 0.7152, 0.0722);
  float y = dot(color, luma);
  float pivot = 0.5 - 0.25 * splitBalance;
  float highlight = smoothstep(pivot - 0.4, pivot + 0.4, y);
  float3 shadowTint = hueRgb(shadowTone.x); shadowTint -= dot(shadowTint, luma);
  float3 highlightTint = hueRgb(highlightTone.x); highlightTint -= dot(highlightTint, luma);
  return clamp(color + 0.16 * (shadowTint * shadowTone.y * (1.0 - highlight) + highlightTint * highlightTone.y * highlight), 0.0, 1.0);
}
`;
