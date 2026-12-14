import { Euler, MathUtils, Quaternion, Vector3 } from 'three';

// A phone can be nearly vertical, where subtracting two raw gamma readings
// flips at ±90°. Compare the screen normals in the calibrated device frame.
export function createTiltTracker() {
  const angles = new Euler(0, 0, 0, 'ZXY');
  const pose = new Quaternion();
  const zero = new Quaternion();
  const normal = new Vector3();
  let calibrated = false, lastAngle, hasHeading;
  const axis = value => {
    const degrees = MathUtils.radToDeg(Math.asin(MathUtils.clamp(value, -1, 1)));
    return Math.sign(degrees) * MathUtils.clamp((Math.abs(degrees) - 1.1) / 22, 0, 1);
  };
  return {
    reset() { calibrated = false; },
    read({alpha, beta, gamma}, angle) {
      if (!Number.isFinite(beta) || !Number.isFinite(gamma)) return null;
      const heading = Number.isFinite(alpha);
      const rad = MathUtils.degToRad;
      pose.setFromEuler(angles.set(rad(beta), rad(gamma), heading ? rad(alpha) : 0));
      if (!calibrated || angle !== lastAngle || heading !== hasHeading) {
        zero.copy(pose).invert();
        calibrated = true;
        lastAngle = angle;
        hasHeading = heading;
      }
      normal.set(0, 0, 1).applyQuaternion(pose).applyQuaternion(zero);
      const cos = Math.cos(rad(angle)), sin = Math.sin(rad(angle));
      return { x: axis(normal.x * cos - normal.y * sin),
               y: axis(normal.x * sin + normal.y * cos) };
    },
  };
}

export function setupMobileInput({ canvas, aim, zoom, setZoom, cycle, toggleUI }) {
  const tracker = createTiltTracker();
  const tiltButton = document.getElementById('tiltButton');
  const tiltLabel = tiltButton.querySelector('span');
  const toggle = document.getElementById('tiltToggle');
  const center = document.getElementById('tiltCenter');
  const feedback = document.getElementById('tiltFeedback');
  const hint = document.getElementById('tiltHint');
  const pointers = new Map();
  let lastTilt = {x:0, y:0};
  const sensor = window.DeviceOrientationEvent;
  let mode = 'touch', timer, messageTimer;
  let lastTap = null, stroke = null, pinch = null;
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  function message(text, detail = '') {
    clearTimeout(messageTimer);
    feedback.textContent = document.body.classList.contains('hud-open') ? '' : text;
    hint.textContent = detail;
    messageTimer = setTimeout(() => { feedback.textContent = hint.textContent = ''; }, 3300);
  }
  function setMode(next) {
    mode = next;
    const on = mode === 'tilt', waiting = mode === 'pending';
    document.body.dataset.tracking = next;
    tiltLabel.textContent = on ? 'Recenter' : waiting ? 'Hold still' : 'Enable tilt';
    toggle.textContent = on ? '关闭体感' : waiting ? '正在连接' : '开启体感';
    center.disabled = !on;
    toggle.disabled = tiltButton.disabled = waiting;
  }
  function recenter() {
    tracker.reset();
    lastTilt = {x:0, y:0};
    aim(0, 0);
    message('View centered', '已重新居中');
  }
  function stop(reason, detail = '体感不可用，已切换为触摸控制') {
    clearTimeout(timer);
    window.removeEventListener('deviceorientation', orientation);
    tracker.reset();
    aim(0, 0);
    setMode('touch');
    message(reason, detail);
  }
  function orientation(event) {
    if (document.hidden) return;
    const angle = window.screen.orientation?.angle ?? window.orientation ?? 0;
    const point = tracker.read(event, angle);
    if (!point) return;
    if (mode === 'pending') {
      clearTimeout(timer);
      setMode('tilt');
      message('Tilt to look around', '已开启体感');
    }
    lastTilt = point;
    if (!pointers.size) aim(point.x, point.y);
  }
  async function start() {
    if (!window.isSecureContext) return stop('Tilt needs HTTPS · Drag to look', '体感需要 HTTPS 连接');
    if (!sensor) return stop('Tilt unavailable · Drag to look');
    setMode('pending');
    try {
      // Safari must receive this call directly from the user's tap.
      if (typeof sensor.requestPermission === 'function' &&
          await sensor.requestPermission() !== 'granted') {
        return stop('Motion access denied · Drag to look', '未获得体感权限，可在浏览器设置中允许');
      }
      tracker.reset();
      window.addEventListener('deviceorientation', orientation);
      timer = setTimeout(() => stop('No motion signal · Drag to look'), 4000);
    } catch {
      stop('Motion unavailable · Drag to look');
    }
  }
  tiltButton.addEventListener('click', () => mode === 'tilt' ? recenter() : start());
  toggle.addEventListener('click', () => mode === 'tilt' ? stop('Touch control','已切换为触摸控制') : start());
  center.addEventListener('click', recenter);
  setMode('touch');

  // Only capture touches on the 3D surface. HUD sliders, scrolling and
  // corner buttons retain native interactions.
  const point = e => ({x:e.clientX, y:e.clientY, time:e.timeStamp});
  const look = p => aim(2*p.x/innerWidth - 1, 1 - 2*p.y/innerHeight);
  const swipeDistance = () => Math.max(62, innerWidth * .22);
  const swipeTime = 420;
  canvas.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse') return;
    canvas.setPointerCapture(e.pointerId);
    const p = point(e);
    pointers.set(e.pointerId, p);
    if (pointers.size === 1) {
      stroke = p;
    } else {
      lastTap = stroke = null;
      pinch = { start: Math.max(1, distance(...pointers.values())), zoom: zoom() };
    }
  });
  canvas.addEventListener('pointermove', e => {
    if (!pointers.has(e.pointerId)) return;
    const p = point(e);
    pointers.set(e.pointerId, p);
    if (pinch && pointers.size === 2) {
      setZoom(pinch.zoom * distance(...pointers.values()) / pinch.start);
    } else if (stroke && distance(stroke, p) > 6) {
      // A quick horizontal swipe navigates without dragging the gaze and
      // camera with it. Once a look drag starts, keep that gesture locked.
      const dx = Math.abs(p.x - stroke.x);
      const elapsed = p.time - stroke.time;
      if (!stroke.looking && elapsed < swipeTime &&
          dx > 2.3 * Math.abs(p.y - stroke.y) &&
          (elapsed < 100 || dx >= swipeDistance() * elapsed / swipeTime)) return;
      stroke.looking = true;
      look(p);
    }
  });
  function release(e) {
    if (!pointers.delete(e.pointerId)) return;
    if (stroke && e.type === 'pointerup') {
      const p = point(e);
      const dx = p.x - stroke.x, dy = p.y - stroke.y;
      const elapsed = p.time - stroke.time;
      if (!stroke.looking && elapsed < swipeTime && Math.abs(dx) > swipeDistance() &&
          Math.abs(dx) > 2.3*Math.abs(dy)) {
        cycle(dx < 0 ? 1 : -1);
        lastTap = null;
      } else if (elapsed < 275 && distance(stroke, p) < 10) {
        if (lastTap && p.time - lastTap.time < 330 && distance(lastTap, p) < 36) {
          toggleUI();
          lastTap = null;
        } else {
          lastTap = p;
          if (mode !== 'tilt') look(p);
        }
      } else if (distance(stroke, p) >= 10 && mode !== 'tilt') {
        look(p);
      }
    }
    stroke = null;
    if (pointers.size < 2) pinch = null;
    if (!pointers.size && mode === 'tilt') aim(lastTilt.x, lastTilt.y);
  }
  for (const type of ['pointerup','pointercancel','lostpointercapture']) {
    canvas.addEventListener(type, release);
  }
  function resetInput() {
    pointers.clear();
    lastTap = stroke = pinch = null;
    lastTilt = {x:0, y:0};
    tracker.reset();
    aim(0, 0);
  }
  document.addEventListener('visibilitychange', resetInput);
  window.screen.orientation?.addEventListener('change', resetInput);
  window.addEventListener('orientationchange', resetInput);
}
