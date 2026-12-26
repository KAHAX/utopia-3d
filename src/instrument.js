// A small engraved eye, following the portrait's gaze and blink morph.
export function createInstrument(eye) {
  const iris = eye.querySelector('.iris');
  const aperture = eye.querySelector('clipPath path');
  const lids = Array.from(eye.querySelectorAll('.lid'));
  const angle = document.getElementById('teleGazeDeg');
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let last = -1;
  let lastX = NaN, lastY = NaN, lastClosure = NaN;
  return function draw(time, x, y, deg, blink) {
    if (document.body.classList.contains('ui-hidden')) return;
    if (Math.floor(time * 10) !== Math.floor(last * 10)) {
      const value = deg.toFixed(1).padStart(4, '0');
      if (angle.textContent !== value) angle.textContent = value;
    }
    last = time;
    const dx = x * 19, dy = -y * 8;
    const closed = reduceMotion.matches ? 0 : Math.min(1, blink / .62);
    // Do not invalidate the six SVG paths for subpixel sensor noise.
    if (Math.abs(dx-lastX)<.03 && Math.abs(dy-lastY)<.03 && Math.abs(closed-lastClosure)<.001) return;
    lastX = dx;
    lastY = dy;
    lastClosure = closed;
    const high = 4 + dy * .68 + 30 * closed;
    const low = 47 + dy * .68 - 13 * closed;
    const left = 33 + dx * .85, right = 67 + dx * .85;
    const top = `M4 26 C${left} ${high} ${right} ${high} 96 26`;
    aperture.setAttribute('d', top + ` C${right} ${low} ${left} ${low} 4 26Z`);
    iris.setAttribute('transform', `translate(${50 + dx} ${26 + dy})`);
    lids[0].setAttribute('d', top);
    lids[1].setAttribute('d', `M4 26 C${left} ${low} ${right} ${low} 96 26`);
    lids[2].setAttribute('d', `M14 26 C${left} ${high-8} ${right} ${high-8} 86 26`);
    lids[3].setAttribute('d', `M14 26 C${left} ${low+7} ${right} ${low+7} 86 26`);
  };
}

