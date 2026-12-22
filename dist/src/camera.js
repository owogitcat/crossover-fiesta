// Camera: follows the midpoint, zooms a little when the fighters are close,
// shakes on impact and can be driven directly by the level 3 cinematic.
// The view is drawn in whole pixels and zooms in fixed steps, so the pixel art
// never swims between two scales.

import { VIEW, STAGE_W, TUNE } from './config.js';
import { clamp, lerp } from './util.js';

// Zoom limits for the fight camera. Cinematics may go anywhere. 1.0 shows the
// whole 480 wide world, so the stage art always fills the frame.
const ZOOM_MIN = 1.0;
const ZOOM_MAX = 1.22;
const ZOOM_BASE = 1.08;

export class Camera {
  constructor() {
    this.x = 480;
    this.zoom = ZOOM_BASE;
    this.targetZoom = ZOOM_BASE;
    this.pulse = 0;
    this.shakeAmp = 0;
    this.shakeTimer = 0;
    this.shakeMax = 1;
    this.shakeX = 0;
    this.shakeY = 0;
    this.yOffset = 0;
    this.free = false;
    this.shakeDisabled = false;
    // The state before the last sim step, and the blended state used to draw.
    this.prevX = this.x;
    this.prevZoom = this.zoom;
    this.prevYOffset = this.yOffset;
    this.viewX = this.x;
    this.viewZoom = this.zoom;
    this.viewYOffset = this.yOffset;
  }

  // Called before one sim step, so a render between steps can blend.
  snapshot() {
    this.prevX = this.x;
    this.prevZoom = this.zoom;
    this.prevYOffset = this.yOffset;
  }

  // t = 0 shows the older step, t = 1 the newer one.
  blend(t) {
    this.viewX = this.prevX + (this.x - this.prevX) * t;
    this.viewZoom = this.prevZoom + (this.zoom - this.prevZoom) * t;
    this.viewYOffset = this.prevYOffset + (this.yOffset - this.prevYOffset) * t;
  }

  shake(power, frames = 8) {
    if (this.shakeDisabled) return;
    // Compare like with like. The stored amplitude is power * 3.2, so a weak
    // tap must not cut a strong shake short while it is still running.
    const amp = Math.min(10, power * 3.2);
    const live = this.shakeMax > 0 ? this.shakeAmp * (this.shakeTimer / this.shakeMax) : 0;
    if (amp > live) {
      this.shakeAmp = amp;
      this.shakeTimer = frames;
      this.shakeMax = frames;
    }
  }

  hitZoom(power) {
    this.pulse = Math.min(0.1, this.pulse + 0.035 * power);
  }

  update(game) {
    if (this.shakeTimer > 0) {
      this.shakeTimer--;
      const k = this.shakeTimer / this.shakeMax;
      const amp = this.shakeAmp * k;
      this.shakeX = (Math.random() * 2 - 1) * amp;
      this.shakeY = (Math.random() * 2 - 1) * amp * 0.7;
      if (this.shakeTimer === 0) {
        this.shakeAmp = 0;
        this.shakeX = 0;
        this.shakeY = 0;
      }
    }

    if (this.free) return;

    const p1 = game.p1;
    const p2 = game.p2;
    if (!p1 || !p2) return;
    const mid = (p1.x + p2.x) / 2;
    const half = VIEW.w / 2;
    const target = clamp(mid, half, STAGE_W - half);
    // One bad number must never reach the picture. A non-finite camera turns
    // the whole world frame blank, and it would never come back.
    if (Number.isFinite(target)) this.x = lerp(this.x, target, 0.13);
    if (!Number.isFinite(this.x)) this.x = STAGE_W / 2;

    // Hold the zoom still while the fight is frozen or a combo is running.
    // A moving scale during a long string is what makes the picture swim.
    const holding = !!game.frozen || !!(game.combo && game.combo.timer > 0);
    if (!holding) {
      const dist = Math.abs(p1.x - p2.x);
      const heights = Math.max(p1.y, p2.y);
      // A live beam pulls the camera out a little so the whole band is visible.
      const beamZ = game.liveSupers && typeof game.liveSupers.beamZoom === 'number' ? game.liveSupers.beamZoom : 1;
      const want = clamp((1.14 - dist / 1100 - heights / 1400) * beamZ, beamZ < 1 ? 0.84 : ZOOM_MIN, 1.16) + this.pulse;
      if (!Number.isFinite(want)) this.pulse = 0;
      // Hysteresis: retarget only when the wanted zoom is a full step away.
      // A fractional zoom on a pixel buffer shimmers, so the camera works in
      // whole steps and waits between them.
      const step = TUNE.cameraZoomStep;
      if (Number.isFinite(want) && Math.abs(want - this.targetZoom) > step) {
        const lo = beamZ < 1 ? 0.84 : ZOOM_MIN;
        this.targetZoom = clamp(Math.round(want / step) * step, lo, ZOOM_MAX);
      }
    }
    // Follow the pair up and down at all times, even during a combo. A launch
    // must not leave the fighters out of frame. The midpoint keeps the ground
    // in view when only one side jumps.
    const midHeight = (p1.y + p2.y) / 2;
    const wantY = clamp(midHeight * TUNE.cameraFollowY, 0, TUNE.cameraMaxY);
    if (Number.isFinite(wantY)) this.yOffset = lerp(this.yOffset, wantY, TUNE.cameraFollowYLerp);
    this.pulse = Number.isFinite(this.pulse) ? this.pulse * 0.86 : 0;
    if (Number.isFinite(this.targetZoom)) this.zoom = lerp(this.zoom, this.targetZoom, TUNE.cameraZoomLerp);
    if (!Number.isFinite(this.zoom)) this.zoom = ZOOM_BASE;
  }

  reset(x) {
    this.x = x;
    this.prevX = x;
    this.viewX = x;
    this.zoom = ZOOM_BASE;
    // Keep the reset inside the zoom the update loop allows (1.0 to 1.22),
    // or the first frame of a round snaps.
    this.targetZoom = ZOOM_BASE;
    this.prevZoom = ZOOM_BASE;
    this.viewZoom = ZOOM_BASE;
    this.pulse = 0;
    this.yOffset = 0;
    this.prevYOffset = 0;
    this.viewYOffset = 0;
    this.free = false;
    // Drop any shake left over from the last round's KO.
    this.shakeAmp = 0;
    this.shakeTimer = 0;
    this.shakeX = 0;
    this.shakeY = 0;
  }
}
