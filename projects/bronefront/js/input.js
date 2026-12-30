/*
 * БРОНЕФРОНТ — ввод.
 * Клавиатура + мышь + два экранных стика. Возвращает только намерения в экранных
 * координатах (x вправо, y вверх); перевод в мир — задача активного рендерера.
 */

const MOVE_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'
]);
const GAME_KEYS = new Set([...MOVE_KEYS, 'KeyJ', 'KeyQ', 'KeyE', 'Space']);
const DEADZONE = 0.14;
const MAX_TRAVEL = 34;

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function detectTouch() {
  try {
    return window.matchMedia('(pointer: coarse)').matches ||
      (navigator.maxTouchPoints > 0 && window.matchMedia('(hover: none)').matches);
  } catch {
    return false;
  }
}

export class Input {
  constructor({ stickMove, stickAim, knobMove, knobAim, onTouch } = {}) {
    this.stickMove = stickMove || null;
    this.stickAim = stickAim || null;
    this.knobMove = knobMove || null;
    this.knobAim = knobAim || null;
    this.onTouch = typeof onTouch === 'function' ? onTouch : null;

    this.enabled = false;
    this.keys = new Set();
    this.mouseFire = false;
    this.pointer = { x: window.innerWidth * 0.56, y: window.innerHeight * 0.38, known: false };
    this.smokeQueued = false;
    // Свободная камера 3D: накопленные за кадр смещения мыши (mouse-look / ПКМ-драг).
    this.lookDragEnabled = false;
    this.lookDX = 0;
    this.lookDY = 0;
    this.rightDrag = { active: false, moved: 0, lastX: 0, lastY: 0 };
    this.suppressFire = false;

    this.leftStick = { x: 0, y: 0, active: false, pointerId: null, cx: 0, cy: 0 };
    this.rightStick = { x: 0, y: 0, active: false, pointerId: null, cx: 0, cy: 0 };

    this._onKeyDown = this._onKeyDown.bind(this);
    this._onKeyUp = this._onKeyUp.bind(this);
    this._onPointerMove = this._onPointerMove.bind(this);
    this._onPointerDown = this._onPointerDown.bind(this);
    this._onPointerUp = this._onPointerUp.bind(this);
    this._onContextMenu = this._onContextMenu.bind(this);
    this._onBlur = this._onBlur.bind(this);
    this._onVisibility = this._onVisibility.bind(this);
    this._makeStickHandlers = this._makeStickHandlers.bind(this);

    this._leftHandlers = this._makeStickHandlers('left');
    this._rightHandlers = this._makeStickHandlers('right');
    this._bind();
  }

  _bind() {
    window.addEventListener('keydown', this._onKeyDown, { passive: false });
    window.addEventListener('keyup', this._onKeyUp, { passive: false });
    window.addEventListener('pointermove', this._onPointerMove, { passive: true });
    window.addEventListener('pointerdown', this._onPointerDown, { passive: false });
    window.addEventListener('pointerup', this._onPointerUp, { passive: true });
    window.addEventListener('pointercancel', this._onPointerUp, { passive: true });
    window.addEventListener('contextmenu', this._onContextMenu, { passive: false });
    window.addEventListener('blur', this._onBlur);
    document.addEventListener('visibilitychange', this._onVisibility);

    if (this.stickMove) {
      this.stickMove.addEventListener('pointerdown', this._leftHandlers.down, { passive: false });
      this.stickMove.addEventListener('pointermove', this._leftHandlers.move, { passive: false });
      this.stickMove.addEventListener('pointerup', this._leftHandlers.up, { passive: false });
      this.stickMove.addEventListener('pointercancel', this._leftHandlers.up, { passive: false });
      this.stickMove.addEventListener('lostpointercapture', this._leftHandlers.up, { passive: false });
    }
    if (this.stickAim) {
      this.stickAim.addEventListener('pointerdown', this._rightHandlers.down, { passive: false });
      this.stickAim.addEventListener('pointermove', this._rightHandlers.move, { passive: false });
      this.stickAim.addEventListener('pointerup', this._rightHandlers.up, { passive: false });
      this.stickAim.addEventListener('pointercancel', this._rightHandlers.up, { passive: false });
      this.stickAim.addEventListener('lostpointercapture', this._rightHandlers.up, { passive: false });
    }
  }

  _markTouch() {
    document.body.classList.add('is-touch');
    if (this.onTouch) {
      try { this.onTouch(); } catch { /* UI не должен ломать ввод */ }
    }
  }

  _onTouchStart() {
    this._markTouch();
  }

  setEnabled(enabled) {
    const next = !!enabled;
    if (this.enabled === next) return;
    this.enabled = next;
    if (!next) this.reset();
  }

  reset() {
    this.keys.clear();
    this.mouseFire = false;
    this.smokeQueued = false;
    this.lookDX = 0;
    this.lookDY = 0;
    this.rightDrag.active = false;
    this.suppressFire = false;
    this._releaseStick('left');
    this._releaseStick('right');
  }

  /**
   * Включает режим свободной камеры: при захваченной мыши (pointer lock) любой mousemove
   * копит обзор, без захвата — обзор работает при удержании ПКМ (перетаскивание).
   * Короткий клик ПКМ без движения по-прежнему ставит дым.
   */
  setLookDragEnabled(enabled) {
    const next = !!enabled;
    if (this.lookDragEnabled === next) return;
    this.lookDragEnabled = next;
    if (!next) this.rightDrag.active = false;
    this.lookDX = 0;
    this.lookDY = 0;
  }

  /** Забрать накопленное смещение обзора (в пикселях мыши) и обнулить его. */
  consumeLookDelta() {
    const out = { x: this.lookDX, y: this.lookDY };
    this.lookDX = 0;
    this.lookDY = 0;
    return out;
  }

  /** Не стрелять от клика, которым игрок захватывает мышь. */
  suppressNextFire() {
    this.suppressFire = true;
  }

  destroy() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerdown', this._onPointerDown);
    window.removeEventListener('pointerup', this._onPointerUp);
    window.removeEventListener('pointercancel', this._onPointerUp);
    window.removeEventListener('contextmenu', this._onContextMenu);
    window.removeEventListener('blur', this._onBlur);
    document.removeEventListener('visibilitychange', this._onVisibility);
    if (this.stickMove) {
      this.stickMove.removeEventListener('pointerdown', this._leftHandlers.down);
      this.stickMove.removeEventListener('pointermove', this._leftHandlers.move);
      this.stickMove.removeEventListener('pointerup', this._leftHandlers.up);
      this.stickMove.removeEventListener('pointercancel', this._leftHandlers.up);
      this.stickMove.removeEventListener('lostpointercapture', this._leftHandlers.up);
    }
    if (this.stickAim) {
      this.stickAim.removeEventListener('pointerdown', this._rightHandlers.down);
      this.stickAim.removeEventListener('pointermove', this._rightHandlers.move);
      this.stickAim.removeEventListener('pointerup', this._rightHandlers.up);
      this.stickAim.removeEventListener('pointercancel', this._rightHandlers.up);
      this.stickAim.removeEventListener('lostpointercapture', this._rightHandlers.up);
    }
    this.reset();
  }

  _isInteractiveTarget(target) {
    return !!(target && target.closest && target.closest(
      'button, a, input, select, textarea, dialog, .modal, .ability, .hud-icon-btn, .stick-zone'
    ));
  }

  _onKeyDown(e) {
    if (!this.enabled) return;
    if (!GAME_KEYS.has(e.code)) return;
    e.preventDefault();
    if (e.repeat) return;
    this.keys.add(e.code);
    if (e.code === 'Space') this.smokeQueued = true;
  }

  _onKeyUp(e) {
    if (GAME_KEYS.has(e.code)) {
      this.keys.delete(e.code);
      if (this.enabled) e.preventDefault();
    }
  }

  _onPointerMove(e) {
    if (e.pointerType === 'touch') {
      this._onTouchStart();
      return;
    }
    if (!this.enabled) return;
    const locked = !!document.pointerLockElement;
    if (this.lookDragEnabled) {
      if (locked) {
        // В захвате курсор не двигается — камеру вращает именно movementX/Y.
        this.lookDX += Number.isFinite(e.movementX) ? e.movementX : 0;
        this.lookDY += Number.isFinite(e.movementY) ? e.movementY : 0;
        return;
      }
      if (this.rightDrag.active) {
        const rd = this.rightDrag;
        const mx = Number.isFinite(e.movementX) ? e.movementX : (e.clientX - rd.lastX);
        const my = Number.isFinite(e.movementY) ? e.movementY : (e.clientY - rd.lastY);
        rd.lastX = e.clientX;
        rd.lastY = e.clientY;
        rd.moved += Math.abs(mx) + Math.abs(my);
        if (rd.moved > 5) {
          this.lookDX += mx;
          this.lookDY += my;
        }
      }
    }
    this.pointer.x = e.clientX;
    this.pointer.y = e.clientY;
    this.pointer.known = true;
  }

  _onPointerDown(e) {
    if (e.pointerType === 'touch') {
      this._onTouchStart();
      return;
    }
    if (!this.enabled) return;
    const locked = !!document.pointerLockElement;
    if (e.button === 2) {
      e.preventDefault();
      this.pointer.x = e.clientX;
      this.pointer.y = e.clientY;
      this.pointer.known = true;
      if (this.lookDragEnabled && !locked && !this._isInteractiveTarget(e.target)) {
        // ПКМ + движение = обзор на 360°; короткий клик без движения станет дымом на pointerup.
        this.rightDrag.active = true;
        this.rightDrag.moved = 0;
        this.rightDrag.lastX = e.clientX;
        this.rightDrag.lastY = e.clientY;
      } else {
        this.smokeQueued = true;
      }
      return;
    }
    if (e.button !== 0) return;
    if (this._isInteractiveTarget(e.target)) return;
    this.pointer.x = e.clientX;
    this.pointer.y = e.clientY;
    this.pointer.known = true;
    if (locked) {
      this.mouseFire = true;
    } else if (this.suppressFire) {
      this.suppressFire = false;
    } else {
      this.mouseFire = true;
    }
  }

  _onPointerUp(e) {
    if (e.pointerType === 'touch') return;
    if (e.type === 'pointercancel') {
      this.rightDrag.active = false;
      this.suppressFire = false;
    }
    if (e.button === 0 || e.button === undefined) {
      this.mouseFire = false;
      this.suppressFire = false;
    }
    if (e.button === 2 && this.rightDrag.active) {
      // Клик без перетаскивания — это дым; движение — обзор.
      if (this.rightDrag.moved < 6) this.smokeQueued = true;
      this.rightDrag.active = false;
    }
  }

  _onContextMenu(e) {
    if (this.enabled && !e.target.closest('dialog, .modal')) e.preventDefault();
  }

  _onBlur() {
    this.keys.clear();
    this.mouseFire = false;
    this.lookDX = 0;
    this.lookDY = 0;
    this.rightDrag.active = false;
    this.suppressFire = false;
    this._releaseStick('left');
    this._releaseStick('right');
  }

  _onVisibility() {
    if (document.hidden) this._onBlur();
  }

  // ------------------------------------------------------------------ Стики
  _makeStickHandlers(which) {
    const state = which === 'left' ? this.leftStick : this.rightStick;
    const zone = which === 'left' ? this.stickMove : this.stickAim;
    const knob = which === 'left' ? this.knobMove : this.knobAim;

    const place = (dx, dy) => {
      if (knob) knob.style.transform = `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0)`;
    };

    const update = (e) => {
      const rawDx = e.clientX - state.cx;
      const rawDy = e.clientY - state.cy;
      const len = Math.hypot(rawDx, rawDy);
      const clampedLen = Math.min(len, MAX_TRAVEL);
      const nx = len > 0.0001 ? rawDx / len : 0;
      const ny = len > 0.0001 ? rawDy / len : 0;
      const dx = nx * clampedLen;
      const dy = ny * clampedLen;
      const sx = dx / MAX_TRAVEL;
      const sy = -dy / MAX_TRAVEL; // экранный y вверх
      const mag = Math.hypot(sx, sy);
      const active = mag > DEADZONE;
      let outX = 0;
      let outY = 0;
      if (active) {
        const scaled = Math.min(1, (mag - DEADZONE) / (1 - DEADZONE) + 0.001);
        // Сохраняем направление и плавно убираем мёртвую зону.
        outX = (sx / mag) * scaled;
        outY = (sy / mag) * scaled;
      }
      state.x = outX;
      state.y = outY;
      state.active = active;
      place(dx, dy);
    };

    return {
      down: (e) => {
        if (!this.enabled) return;
        if (e.pointerType === 'mouse') return;
        if (state.pointerId !== null) return;
        e.preventDefault();
        this._onTouchStart();
        const base = zone.querySelector('.stick-zone__base') || zone;
        const rect = base.getBoundingClientRect();
        state.cx = rect.left + rect.width / 2;
        state.cy = rect.top + rect.height / 2;
        state.pointerId = e.pointerId;
        state.x = 0;
        state.y = 0;
        state.active = false;
        if (zone.setPointerCapture) {
          try { zone.setPointerCapture(e.pointerId); } catch { /* ignore */ }
        }
        zone.classList.add('is-active');
        update(e);
      },
      move: (e) => {
        if (e.pointerId !== state.pointerId) return;
        e.preventDefault();
        update(e);
      },
      up: (e) => {
        if (state.pointerId === null) return;
        if (e && e.pointerId !== undefined && e.pointerId !== state.pointerId) return;
        e.preventDefault && e.preventDefault();
        this._releaseStick(which);
      },
      place
    };
  }

  _releaseStick(which) {
    const state = which === 'left' ? this.leftStick : this.rightStick;
    const zone = which === 'left' ? this.stickMove : this.stickAim;
    const knob = which === 'left' ? this.knobMove : this.knobAim;
    state.x = 0;
    state.y = 0;
    state.active = false;
    state.pointerId = null;
    if (zone) zone.classList.remove('is-active');
    if (knob) knob.style.transform = 'translate3d(0, 0, 0)';
  }

  // ---------------------------------------------------------------- Геттеры
  /** Экранный вектор хода: x вправо, y вверх. Длина 0..1. */
  getMove() {
    if (!this.enabled) return { x: 0, y: 0 };
    let kx = 0;
    let ky = 0;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) kx += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) kx -= 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) ky += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) ky -= 1;
    const kmag = Math.hypot(kx, ky);
    if (kmag > 0) return { x: kx / kmag, y: ky / kmag };

    const stick = this.leftStick;
    if (stick.active && (Math.abs(stick.x) > 0.001 || Math.abs(stick.y) > 0.001)) {
      return { x: stick.x, y: stick.y };
    }
    return { x: 0, y: 0 };
  }

  /**
   * Танковое управление: throttle — газ (вперёд +1 / назад −1),
   * steer — поворот корпуса (вправо +1 / влево −1).
   * Клавиатура: W/S (или ↑/↓) — газ, A/D (или ←/→) — поворот.
   * Левый стик: вверх/вниз — газ, влево/вправо — поворот.
   */
  getDrive() {
    if (!this.enabled) return { throttle: 0, steer: 0 };
    let throttle = 0;
    let steer = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) throttle += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) throttle -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) steer += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) steer -= 1;

    const stick = this.leftStick;
    if (stick.active) {
      if (Math.abs(stick.y) > 0.01) throttle = stick.y;
      if (Math.abs(stick.x) > 0.01) steer = stick.x;
    }
    return { throttle: clamp(throttle, -1, 1), steer: clamp(steer, -1, 1) };
  }

  /** Правый стик: направление прицела (экранные координаты, y вверх). */
  getAimStick() {
    if (!this.enabled) return { x: 0, y: 0, active: false };
    const stick = this.rightStick;
    return { x: stick.x, y: stick.y, active: stick.active };
  }

  getPointer() {
    return { x: this.pointer.x, y: this.pointer.y, known: this.pointer.known };
  }

  isFiring() {
    if (!this.enabled) return false;
    if (this.mouseFire) return true;
    if (this.keys.has('KeyJ')) return true;
    const a = this.rightStick;
    return !!(a.active && Math.hypot(a.x, a.y) > 0.18);
  }

  /** Ось ручного доворота камеры: A/D-подобные Q/E, только для 3D. */
  getOrbitAxis() {
    if (!this.enabled) return 0;
    let axis = 0;
    if (this.keys.has('KeyE')) axis += 1;
    if (this.keys.has('KeyQ')) axis -= 1;
    return axis;
  }

  consumeSmoke() {
    if (!this.smokeQueued) return false;
    this.smokeQueued = false;
    return this.enabled;
  }

  triggerSmoke() {
    if (this.enabled) this.smokeQueued = true;
  }

  clearPointerKnown() {
    this.pointer.known = false;
  }

  resetPointerToCenter() {
    this.pointer.x = window.innerWidth * 0.56;
    this.pointer.y = window.innerHeight * 0.38;
    this.pointer.known = false;
  }
}
