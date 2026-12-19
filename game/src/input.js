// Keyboard and mouse controls. Keys bank, pitch and throttle; holding the
// mouse button steers toward the pointer; the wheel works the throttle.
// One-shot actions (start, camera, pause, restart, mute) queue as events.
export class Controls {
  constructor(canvas, onAction) {
    this.keys = new Set();
    this.mouseSteer = null;
    this.wheelThrottle = 0;
    this.onAction = onAction;

    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      if (e.code === 'Enter') onAction('start');
      if (e.code === 'KeyC') onAction('camera');
      if (e.code === 'KeyP' || e.code === 'Escape') onAction('pause');
      if (e.code === 'KeyR') onAction('restart');
      if (e.code === 'KeyM') onAction('mute');
      if (e.code === 'Digit1') onAction('camera-chase');
      if (e.code === 'Digit2') onAction('camera-cockpit');
      if (e.code === 'Digit3') onAction('camera-tower');
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); this.mouseSteer = null; });

    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      this.mouseSteer = { x: e.clientX, y: e.clientY };
      onAction('pointer');
    });
    canvas.addEventListener('pointermove', (e) => {
      if (this.mouseSteer) this.mouseSteer = { x: e.clientX, y: e.clientY };
    });
    const release = () => { this.mouseSteer = null; };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.wheelThrottle += e.deltaY < 0 ? 0.09 : -0.09;
    }, { passive: false });
  }

  // The flight model's input for this frame, mouse and keys combined.
  sample(width, height) {
    const k = this.keys;
    let pitch = 0, roll = 0, throttleDelta = 0;
    if (k.has('ArrowUp')) pitch += 1;
    if (k.has('ArrowDown')) pitch -= 1;
    if (k.has('ArrowLeft') || k.has('KeyA')) roll -= 1;
    if (k.has('ArrowRight') || k.has('KeyD')) roll += 1;
    if (k.has('KeyW') || k.has('ShiftLeft') || k.has('ShiftRight')) throttleDelta += 1;
    if (k.has('KeyS') || k.has('ControlLeft') || k.has('ControlRight')) throttleDelta -= 1;
    if (this.mouseSteer) {
      const mx = (this.mouseSteer.x / width - 0.5) * 2;
      const my = (this.mouseSteer.y / height - 0.5) * 2;
      if (Math.abs(mx) > 0.08) roll += Math.max(-1, Math.min(1, mx * 1.5));
      if (Math.abs(my) > 0.08) pitch += Math.max(-1, Math.min(1, -my * 1.3));
    }
    const wheel = this.wheelThrottle;
    this.wheelThrottle = 0;
    return {
      pitch: Math.max(-1, Math.min(1, pitch)),
      roll: Math.max(-1, Math.min(1, roll)),
      steer: Math.max(-1, Math.min(1, roll)),
      throttleDelta: throttleDelta + wheel * 6,
      brake: k.has('Space') || k.has('KeyB'),
    };
  }
}
