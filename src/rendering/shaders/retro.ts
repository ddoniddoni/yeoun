// Procedural effects in oriented crop coordinates. No bitmap overlays, fonts,
// temporal random state, extra full-size surface, or source pixel readback.
export const RETRO_SKSL = `
uniform float vignette;
uniform float halation;
uniform float sharpness;
uniform float softness;
uniform float digitalNoise;
uniform float lightLeak;
uniform float dust;
uniform float aberration;
uniform float frame;
uniform float instant;
uniform float brightness;
uniform float contrast;
uniform float saturation;
uniform float warmth;
uniform float dateStamp;
uniform float stampDate;

float retroHash(float2 cell, float salt) {
  cell = mod(floor(cell), 1600.0);
  float h = mod(cell.x + cell.y * 131.0 + seed * 17.0 + salt * 43.0, 4093.0);
  float h2 = mod(h * h, 4093.0);
  float h4 = mod(h2 * h2, 4093.0);
  return mod(mod(h4 * h, 4093.0) * 109.0 + 1021.0, 4093.0) / 4092.0;
}
float3 sharpenLook(float2 xy, float3 center) {
  if (sharpness <= 0.0) return center;
  float radius = max(size.x, size.y) / 1600.0;
  float3 neighbors = (linearColor(looked.eval(xy + float2(radius, 0.0))) +
    linearColor(looked.eval(xy - float2(radius, 0.0))) +
    linearColor(looked.eval(xy + float2(0.0, radius))) +
    linearColor(looked.eval(xy - float2(0.0, radius)))) * 0.25;
  return clamp(center + (center - neighbors) * sharpness * 1.5, 0.0, 1.0);
}
float3 detailLook(float2 xy, float3 center) {
  float3 detailed = sharpenLook(xy, center);
  if (softness <= 0.0) return detailed;
  // Normalized to the oriented crop: preview/export use the same relative radius.
  // Symmetric 3x3 binomial kernel; no new surface or frame pixel readback.
  float radius = max(size.x, size.y) * 0.0025;
  float3 axes = linearColor(looked.eval(xy + float2(radius, 0.0))) +
    linearColor(looked.eval(xy - float2(radius, 0.0))) +
    linearColor(looked.eval(xy + float2(0.0, radius))) +
    linearColor(looked.eval(xy - float2(0.0, radius)));
  float3 diagonals = linearColor(looked.eval(xy + float2(radius, radius))) +
    linearColor(looked.eval(xy + float2(radius, -radius))) +
    linearColor(looked.eval(xy + float2(-radius, radius))) +
    linearColor(looked.eval(xy - float2(radius, radius)));
  float3 softened = (center * 4.0 + axes * 2.0 + diagonals) / 16.0;
  return mix(detailed, softened, softness);
}
// Lateral colour fringing in linear light: red is read slightly outward and blue inward,
// growing from the centre. Flat areas and the neutral axis are unchanged; only edges split.
float3 fringeLook(float2 xy, float2 p, float3 color) {
  if (aberration <= 0.0) return color;
  // The crop map is affine, so one-pixel differences give its exact inverse for the offset.
  float2 ex = mapped(xy + float2(1.0, 0.0)) - p;
  float2 ey = mapped(xy + float2(0.0, 1.0)) - p;
  float det = ex.x * ey.y - ey.x * ex.y;
  if (abs(det) < 0.000001) return color;
  float2 d = (p - size * 0.5) * aberration * 0.008;
  float2 offset = float2(ey.y * d.x - ey.x * d.y, ex.x * d.y - ex.y * d.x) / det;
  float3 base = linearColor(looked.eval(xy));
  color.r += linearColor(looked.eval(xy + offset)).r - base.r;
  color.b += linearColor(looked.eval(xy - offset)).b - base.b;
  return clamp(color, 0.0, 1.0);
}
// Signed corrections, 0 = untouched. Brightness is up to +-0.7 EV and warmth a luminance-neutral
// red/blue balance, both in linear light; contrast pivots on mid grey and saturation on luma, encoded.
float3 toneLinear(float3 color) {
  if (brightness == 0.0 && warmth == 0.0) return color;
  float3 gain = float3(1.0 + 0.1 * warmth, 1.0, 1.0 - 0.1 * warmth);
  gain /= dot(gain, float3(0.2126, 0.7152, 0.0722));
  return clamp(color * gain * pow(2.0, 0.7 * brightness), 0.0, 1.0);
}
float3 toneEncoded(float3 color) {
  if (contrast != 0.0) color = clamp((color - 0.5) * (1.0 + 0.5 * contrast) + 0.5, 0.0, 1.0);
  if (saturation != 0.0) {
    float y = dot(color, float3(0.2126, 0.7152, 0.0722));
    color = clamp(mix(float3(y), color, 1.0 + saturation), 0.0, 1.0);
  }
  return color;
}
// Paper border width in oriented crop pixels: up to 6% of the short side.
float frameBorder() { return frame * 0.06 * min(size.x, size.y); }
float frameMask(float2 p) {
  if (frame <= 0.0) return 0.0;
  float2 inset = min(p, size - p);
  float aa = max(1.0, max(size.x, size.y) / 1600.0);
  return 1.0 - smoothstep(frameBorder() - aa, frameBorder() + aa, min(inset.x, inset.y));
}
// Instant-print paper in oriented crop pixels: thin sides and top, a deep bottom margin.
// At full strength 5%, 6.5% and 24% of the short side, which leaves a near-square window on 3:4.
float3 instantMargins() { return instant * min(size.x, size.y) * float3(0.05, 0.065, 0.24); }
float instantMask(float2 p) {
  if (instant <= 0.0) return 0.0;
  float3 margin = instantMargins();
  float aa = max(1.0, max(size.x, size.y) / 1600.0);
  float inside = min(min(p.x, size.x - p.x) - margin.x, min(p.y - margin.y, size.y - p.y - margin.z));
  return 1.0 - smoothstep(-aa, aa, inside);
}
// The date stamp moves inward past whichever paper border is wider, so no border covers it.
float2 stampInset() {
  float3 margin = instantMargins();
  return float2(max(frameBorder(), margin.x), max(frameBorder(), margin.z));
}
float3 applyRetro(float3 color, float2 p) {
  float longest = max(size.x, size.y);
  float2 uv = p / size;
  if (digitalNoise > 0.0) {
    float2 cell = floor(p * (1600.0 / longest));
    float3 n = float3(retroHash(cell, 1.0), retroHash(cell, 2.0), retroHash(cell, 3.0)) * 2.0 - 1.0;
    float shadow = 0.25 + 0.75 * (1.0 - dot(color, float3(0.2126, 0.7152, 0.0722)));
    color += n * 0.055 * digitalNoise * shadow * min(1.0, longest / 1600.0);
  }
  if (vignette > 0.0) {
    float2 centered = uv * 2.0 - 1.0;
    color *= 1.0 - 0.55 * vignette * smoothstep(0.2, 1.6, dot(centered, centered));
  }
  if (lightLeak > 0.0) {
    float side = mod(seed, 2.0) < 1.0 ? uv.x : 1.0 - uv.x;
    float center = 0.2 + 0.6 * mod(seed, 17.0) / 16.0;
    float dy = (uv.y - center) * 1.7;
    float leak = exp(-side * 9.0) * exp(-dy * dy) * lightLeak * 0.7;
    color = 1.0 - (1.0 - clamp(color, 0.0, 1.0)) * (1.0 - float3(1.0, 0.27, 0.055) * leak);
  }
  if (dust > 0.0) {
    float2 grid = p / longest * 64.0;
    float2 cell = floor(grid);
    float2 center = float2(retroHash(cell, 5.0), retroHash(cell, 6.0)) * 0.6 + 0.2;
    float radius = mix(0.035, 0.09, retroHash(cell, 7.0));
    float aa = max(0.003, 64.0 / longest);
    float fleck = (1.0 - smoothstep(radius, radius + aa, length(fract(grid) - center))) *
      step(0.965, retroHash(cell, 4.0)) * dust * 0.65;
    color = mix(color, float3(step(0.5, retroHash(cell, 8.0))), fleck);
  }
  return clamp(color, 0.0, 1.0);
}
float stampBox(float2 p, float2 center, float2 extent, float aa) {
  float2 d = abs(p - center) - extent;
  return 1.0 - smoothstep(-aa, aa, max(d.x, d.y));
}
float segmentMask(float2 p, float mask, float aa) {
  float result = 0.0;
  result = max(result, mod(floor(mask), 2.0) * stampBox(p, float2(0.28, 0.08), float2(0.18, 0.035), aa));
  result = max(result, mod(floor(mask/2.0), 2.0) * stampBox(p, float2(0.49, 0.29), float2(0.035, 0.16), aa));
  result = max(result, mod(floor(mask/4.0), 2.0) * stampBox(p, float2(0.49, 0.71), float2(0.035, 0.16), aa));
  result = max(result, mod(floor(mask/8.0), 2.0) * stampBox(p, float2(0.28, 0.92), float2(0.18, 0.035), aa));
  result = max(result, mod(floor(mask/16.0), 2.0) * stampBox(p, float2(0.07, 0.71), float2(0.035, 0.16), aa));
  result = max(result, mod(floor(mask/32.0), 2.0) * stampBox(p, float2(0.07, 0.29), float2(0.035, 0.16), aa));
  result = max(result, mod(floor(mask/64.0), 2.0) * stampBox(p, float2(0.28, 0.5), float2(0.18, 0.035), aa));
  return result;
}
float digitMask(float2 p, float digit, float aa) {
  // Seven-segment a,b,c,d,e,f,g masks for 0..9. Arithmetic avoids backend bitwise differences.
  float mask = 63.0;
  if (digit < 0.5) mask = 63.0;
  else if (digit < 1.5) mask = 6.0;
  else if (digit < 2.5) mask = 91.0;
  else if (digit < 3.5) mask = 79.0;
  else if (digit < 4.5) mask = 102.0;
  else if (digit < 5.5) mask = 109.0;
  else if (digit < 6.5) mask = 125.0;
  else if (digit < 7.5) mask = 7.0;
  else if (digit < 8.5) mask = 127.0;
  else mask = 111.0;
  return segmentMask(p, mask, aa);
}
// What each of the nine stamp cells shows: 0..5 a digit of yymmdd, 6 a dot, 7 a space, 8 an apostrophe,
// 9 nothing. Format 0 is the original yy.mm.dd in eight cells; 1 is 'yy mm dd; 2 is mm dd 'yy.
int stampCell(float format, int i) {
  if (format < 0.5) return i == 2 || i == 5 ? 6 : i == 8 ? 9 : i - (i > 2 ? 1 : 0) - (i > 5 ? 1 : 0);
  if (format < 1.5) return i == 0 ? 8 : i == 3 || i == 6 ? 7 : i - 1 - (i > 3 ? 1 : 0) - (i > 6 ? 1 : 0);
  return i == 2 || i == 5 ? 7 : i == 6 ? 8 : i < 2 ? i + 2 : i < 5 ? i + 1 : i - 7;
}
float stampMask(float2 p, float format) {
  float height = min(size.x, size.y) * 0.032;
  float width = format < 0.5 ? 5.6 : 6.3;
  float2 local = (p - float2(size.x * 0.96 - height * width, size.y * 0.95 - height)) / height;
  if (local.x < -0.1 || local.x > width || local.y < -0.1 || local.y > 1.1) return 0.0;
  float result = 0.0;
  float aa = 0.6 / height;
  for (int i = 0; i < 9; ++i) {
    float2 q = local - float2(float(i) * 0.7, 0.0);
    int cell = stampCell(format, i);
    if (cell == 6) {
      result = max(result, stampBox(q, float2(0.28, 0.9), float2(0.045), aa));
    } else if (cell == 8) {
      result = max(result, stampBox(q, float2(0.3, 0.14), float2(0.035, 0.11), aa));
    } else if (cell < 6) {
      int index = cell;
      // pow is approximate in shader backends: pow(10, 1) can turn
      // 261030 / 10 into a quotient above 26104 on the software raster path.
      // Exact decimal divisors keep integer date extraction independent of pow.
      float divisor = index == 0 ? 100000.0 : index == 1 ? 10000.0 :
        index == 2 ? 1000.0 : index == 3 ? 100.0 : index == 4 ? 10.0 : 1.0;
      float digit = mod(floor(stampDate / divisor), 10.0);
      result = max(result, digitMask(q, digit, aa));
    }
  }
  return result;
}
`;
