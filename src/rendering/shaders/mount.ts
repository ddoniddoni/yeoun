// A 35mm slide mount: cream plastic around a 3:2 window with rounded corners, after the master mix
// like the other paper borders. Uniform follows the lens block.
export const MOUNT_SKSL = `
uniform float slide;

// Centre and half size of the window. At full strength a 3:2 window along the frame's long side
// (landscape in a square), at least 8% of the short side from the mount's edge; it grows from the
// whole frame as the amount rises.
float4 slideWindow() {
  float shortSide = min(size.x, size.y);
  float windowLong = min(1.2 * shortSide, max(size.x, size.y) - 0.16 * shortSide);
  float2 target = size.x >= size.y ? float2(windowLong, windowLong / 1.5) : float2(windowLong / 1.5, windowLong);
  return float4(size * 0.5, mix(size, target, slide) * 0.5);
}
float slideDistance(float2 p) {
  float4 window = slideWindow();
  float radius = slide * 0.03 * min(size.x, size.y);
  float2 q = abs(p - window.xy) - (window.zw - radius);
  return length(max(q, float2(0.0))) + min(max(q.x, q.y), 0.0) - radius;
}
float slideMask(float2 p) {
  if (slide <= 0.0) return 0.0;
  float aa = max(1.0, max(size.x, size.y) / 1600.0);
  return smoothstep(-aa, aa, slideDistance(p));
}
// A darker lip where the plastic meets the film, and light falling softly from the top left.
float3 slideColor(float2 p) {
  float lip = mix(0.74, 1.0, smoothstep(0.0, 0.014 * min(size.x, size.y), slideDistance(p)));
  float light = 1.0 - 0.05 * (p.x / size.x + p.y / size.y) * 0.5;
  return float3(0.93, 0.915, 0.88) * lip * light;
}
// The date stamp sits inside the window, past the mount.
float2 slideInset() {
  if (slide <= 0.0) return float2(0.0);
  return size * 0.5 - slideWindow().zw;
}
`;
