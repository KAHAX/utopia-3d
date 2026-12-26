// Pixel budgets apply to the 3D framebuffer only. Keep the top tier at the
// original DPR on displays up to 4K, and avoid unbounded HDR allocations.
export const profiles = [
  { name: '流畅', scale: .66, maxDpr: 1,    pixels: 1100000, shadow: 768,  bloom: .48, particles: .50, fur: 4 },
  { name: '均衡', scale: .80, maxDpr: 1.35, pixels: 2000000, shadow: 1024, bloom: .64, particles: .72, fur: 8 },
  { name: '高清', scale: .92, maxDpr: 1.65, pixels: 3850000, shadow: 1536, bloom: .80, particles: .88, fur: 12 },
  { name: '极致', scale: 1,   maxDpr: 2,    pixels: 8400000, shadow: 2048, bloom: 1,   particles: 1,   fur: 16 },
];

// Fewer translucent layers and smaller HDR targets on battery-powered devices.
export const mobileProfiles = [
  { name: '省电', eco: true, scale: .54, maxDpr: .62, pixels: 126000,
    shadow: 0, bloom: 0, particles: .12, fur: 0, singleLayer: true },
  ...profiles.map((profile, i) => ({
    ...profile,
    singleLayer: i === 0,
    maxDpr: [.85, 1.12, 1.38, 1.65][i],
    pixels: [310000, 485000, 720000, 1050000][i],
    shadow: [384, 512, 768, 1024][i],
    bloom: [0, .20, .23, .25][i],
    particles: profile.particles * .62,
    fur: [0, 1, 2, 4][i],
  })),
];

export function pixelRatioFor(profile, width, height, dpr, maxSize) {
  return Math.min(dpr * profile.scale, profile.maxDpr,
    Math.sqrt(profile.pixels / (width * height)), maxSize / Math.max(width, height));
}

export function initialLevel(device, pixels) {
  if (device.deviceMemory <= 4 || device.hardwareConcurrency <= 4) return 1;
  return pixels > 3000000 ? 2 : 3;
}

// Measure presentation intervals, independent of the physics timestep. A
// slow window can lower detail quickly, but recovery needs sustained headroom.
export class AdaptiveQuality {
  constructor(level, tiers = profiles) {
    this.tiers = tiers;
    this.reducedBuffer = false;
    this.level = level;
    this.auto = true;
    this.retryAfter = 0;
    this.lastUpgrade = -Infinity;
    this.penalty = 0;
    this.reset();
  }

  reset() {
    this.last = null;
    this.slow = this.fast = 0;
    this.bufferRecovery = 0;
    this.frames = this.elapsed = this.longest = 0;
    this.fps = null;
  }

  select(value) {
    this.auto = value === 'auto';
    if (!this.auto) this.level = Number(value);
    if (!this.tiers[this.level].eco) this.reducedBuffer = false;
    this.retryAfter = this.penalty = 0;
    this.lastUpgrade = -Infinity;
    this.reset();
  }

  // Returns true once per completed sampling window, including manual mode.
  sample(now) {
    if (this.last === null) {
      this.readyAt = now + 800;
      this.last = now;
      return false;
    }
    const delta = now - this.last;
    this.last = now;
    if (now < this.readyAt || delta <= 0) return false;
    this.frames++;
    this.elapsed += delta;
    this.longest = Math.max(this.longest, delta);
    if (this.elapsed < 1000 || this.frames < 4) return false;
    // Report all frames but exclude one isolated stall from downgrade decisions.
    const fps = 1000 * (this.frames - 1) / (this.elapsed - this.longest);
    const actual = 1000 * this.frames / this.elapsed;
    this.frames = this.elapsed = this.longest = 0;
    this.fps = Math.round(actual);
    // Also protect a manually selected saver. Retain native text and touch
    // coordinates, reducing just the scene until there is sustained headroom.
    if (this.tiers[this.level].eco) {
      if (fps < 20) this.reducedBuffer = true;
      if (this.reducedBuffer) {
        this.bufferRecovery = actual >= 36 ? this.bufferRecovery + 1 : 0;
        if (this.bufferRecovery >= 5) {
          this.reducedBuffer = false;
          this.bufferRecovery = 0;
        }
        this.fast = 0;
        return true;
      }
    }
    if (!this.auto) return true;

    // Integrated graphics can run out of fill rate even at the bottom
    // desktop tier. Keep the DOM, pointer and camera in CSS pixels, and
    // restore the normal buffer before attempting the next quality tier.
    if (this.level === 0 && !this.tiers[0].eco) {
      if (fps < 27) this.reducedBuffer = true;
      if (this.reducedBuffer) {
        this.bufferRecovery = actual >= 52 ? this.bufferRecovery + 1 : 0;
        if (this.bufferRecovery < 4) {
          this.fast = actual >= 56 ? this.fast + 1 : 0;
          return true;
        }
        this.reducedBuffer = false;
        this.bufferRecovery = 0;
      }
    }
    // Keep a stable 30 fps on the existing mobile low tier. Only enter
    // battery saver under sustained pressure, or immediately at 5–15 fps.
    const hasEco = this.tiers[0].eco;
    this.slow = fps < (hasEco && this.level === 1 ? 29 : 46) ? this.slow + 1 : 0;
    this.fast = actual >= 56 ? this.fast + 1 : 0;
    if (this.level > 0 && (this.slow >= 2 || fps < 26)) {
      // If the next tier was too expensive, back off before trying it again.
      this.penalty = now - this.lastUpgrade < 6000 ? Math.min(60000, this.penalty * 2 + 12000) : 0;
      this.retryAfter = now + this.penalty;
      this.lastUpgrade = -Infinity;
      // At slideshow speeds avoid spending several more seconds walking
      // through every tier. The regular downgrade still moves one at a time.
      this.level = fps < 18 ? 0 : this.level - 1;
    } else if (this.level < this.tiers.length - 1 && this.fast >= 7 && now >= this.retryAfter) {
      this.lastUpgrade = now;
      this.level++;
    } else {
      return true;
    }
    this.slow = this.fast = 0;
    this.readyAt = now + 850;
    return true;
  }
}
