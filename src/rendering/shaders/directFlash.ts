// Direct on-camera flash, the compact-digicam look: the middle of the frame is lit flat and hard, light
// falls off fast towards the edges, the background sinks, the colour turns flash-cool and highlights blow out.
// Scene light, so it reads the lens position like the photo does. Uniform follows the mount.
export const FLASH_SKSL = `
uniform float directFlash;

// 1 in the middle, inverse-square-like towards the edges; the short side's half is the unit reach.
float flashFalloff(float2 p) {
  float2 q = (p - size * 0.5) / (0.5 * min(size.x, size.y));
  return 1.0 / (1.0 + 1.2 * dot(q, q));
}
float3 flashLook(float3 color, float2 p) {
  if (directFlash <= 0.0) return color;
  float fall = flashFalloff(p);
  float y = dot(color, float3(0.2126, 0.7152, 0.0722));
  // Exposed for the flash, the ambient light drops; the flash adds frontal light that fills shadows
  // (reflectance estimated as color^0.75, flattening the scene's own shading) and falls off fast.
  // Without depth, near-black (the unreached background) and already bright areas (sunlit sky) take
  // little of it, so a dark backdrop sinks and the sky gets no hot spot.
  float reach = smoothstep(0.002, 0.03, y) * (1.0 - 0.7 * smoothstep(0.4, 0.9, y));
  float3 albedo = pow(max(color, float3(0.0)), float3(0.75));
  color = color * (1.0 - 0.6 * directFlash) + albedo * (1.3 * directFlash * fall * fall * reach);
  color *= mix(float3(1.0), float3(0.95, 1.0, 1.07), directFlash);
  // Lit highlights go flat: less colour where the flash blows them out.
  float lit = dot(color, float3(0.2126, 0.7152, 0.0722));
  color = mix(color, float3(lit), 0.5 * directFlash * smoothstep(0.6, 1.0, lit));
  return clamp(color, 0.0, 1.0);
}
`;
