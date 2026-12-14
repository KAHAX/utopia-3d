export const hemNoise = `float armorNoise(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float armorSmoothNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = armorNoise(i);
          float b = armorNoise(i + vec2(1.0, 0.0));
          float c = armorNoise(i + vec2(0.0, 1.0));
          float d = armorNoise(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }
        vec4 studioHem(vec3 pos, float time, out float pattern, out vec3 tint) {
          float n1 = armorSmoothNoise(pos.xz * 14.0 + vec2(0.0, time * 0.45));
          float n2 = armorSmoothNoise(pos.xy * 26.0 - vec2(time * 0.25, time * 0.7));
          pattern = n1 * 0.65 + n2 * 0.35;
          float scanWave = 0.5 + 0.5 * sin(pos.y * 120.0 - time * 4.0);
          float grad = smoothstep(-0.91, -0.58, pos.y + (pattern - 0.5) * 0.18);
          float edge = smoothstep(0.04, 0.34, grad) * (1.0 - smoothstep(0.34, 0.74, grad));
          tint = mix(vec3(1.85, 1.18, 0.46), vec3(0.88, 0.96, 1.38), scanWave * 0.45);
          return vec4(tint * edge * (0.70 + 0.35 * pattern), smoothstep(0.02, 0.56, grad));
        }`;

export const hemEffect = `float dissolvePattern;
        vec3 holoCol;
        vec4 hem = studioHem(vArmorWorldPos, uTime, dissolvePattern, holoCol);
        totalEmissiveRadiance += hem.rgb;
        float armorAlpha = hem.a;`;

export const longHairHem = `${hemNoise}
        vec4 hairHem(vec3 pos, float time) {
          // Above the highest possible noise-displaced hem, every strand is intact.
          if (pos.y > -0.49) return vec4(0.0, 0.0, 0.0, 1.0);
          float pattern;
          vec3 tint;
          return studioHem(pos, time, pattern, tint);
        }`;

export const accessoryNoise = `float accHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float accSmoothNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(accHash(i), accHash(i + vec2(1.0, 0.0)), f.x),
            mix(accHash(i + vec2(0.0, 1.0)), accHash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }`;

export const accessorySweep = `float an1 = accSmoothNoise(vAccWorldPos.xz * 13.0 + vec2(0.0, uTime * 0.55));
        float an2 = accSmoothNoise(vAccWorldPos.xy * 24.0 - vec2(uTime * 0.30, uTime * 0.75));
        float accPat = an1 * 0.62 + an2 * 0.38;
        float accScan = 0.5 + 0.5 * sin(vAccWorldPos.y * 125.0 - uTime * 4.8);
        vec3 accHoloCol = mix(vec3(2.2, 1.32, 0.44), vec3(0.92, 1.05, 1.55), accScan * 0.45);

        float hNorm = clamp((vAccWorldPos.y - uYRange.x) / max(0.05, uYRange.y - uYRange.x), 0.0, 1.0);
        #ifdef OUTGOING_HAIR
          // Both coiffures sweep upward. Mirror the old hair's mask and noise,
          // with a small overlap so the forehead is never uncovered mid-swap.
          hNorm = 0.95 - hNorm;
          accPat = 1.0 - accPat;
        #endif
        float sweepFront = uDissolve * 1.44 - 0.22;
        float revealGrad = smoothstep(hNorm - 0.16, hNorm + 0.16, sweepFront + (accPat - 0.5) * 0.22);
        // Luminous champagne-gold / ice-white holographic scanline rim during appear & disappear!
        float transActive = smoothstep(0.0, 0.06, uDissolve) * (1.0 - smoothstep(0.94, 1.0, uDissolve));
        float transEdge = smoothstep(0.02, 0.36, revealGrad) * (1.0 - smoothstep(0.36, 0.82, revealGrad));
        totalEmissiveRadiance += accHoloCol * transEdge * (0.90 + 0.45 * accPat) * transActive * 1.45;

        float accAlpha = smoothstep(0.03, 0.52, revealGrad);`;
