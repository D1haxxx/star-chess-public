import { PIECES } from './pieces.js';
import { glide, land, knock, flinch, shockwave } from './motion.js';

const FILES = 'abcdefgh';

export class Board {
  constructor(el, { canMoveFrom, targets, onMove, onSelect }) {
    Object.assign(this, { el, canMoveFrom, targets, onMove, onSelect });
    this.flipped = false;
    this.pieces = new Map(); // square -> { code, img }
    this.selected = null;
    this.squares = new Map();
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const div = document.createElement('div');
        this.squares.set(FILES[f] + (r + 1), div);
        el.append(div);
      }
    }
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.svg.setAttribute('viewBox', '0 0 8 8');
    this.svg.classList.add('arrow');
    el.append(this.svg);
    el.tabIndex = 0;
    el.addEventListener('pointerdown', (e) => this.down(e));
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('pointermove', (e) => this.drag(e));
    el.addEventListener('pointerup', (e) => this.up(e));
    el.addEventListener('pointercancel', () => this.cancelDrag());
    el.addEventListener('keydown', (e) => this.key(e));
    el.addEventListener('blur', () => { this.cursor = null; this.paint(); });
  }

  xy(square) {
    const f = FILES.indexOf(square[0]);
    const r = Number(square[1]) - 1;
    return this.flipped ? [7 - f, r] : [f, 7 - r];
  }

  squareAt(x, y) {
    if (x < 0 || y < 0 || x > 7 || y > 7) return null;
    return this.flipped ? FILES[7 - x] + (y + 1) : FILES[x] + (8 - y);
  }

  pointer(e) {
    const b = this.el.getBoundingClientRect();
    const px = ((e.clientX - b.left) / b.width) * 8;
    const py = ((e.clientY - b.top) / b.height) * 8;
    return { px, py, square: this.squareAt(Math.floor(px), Math.floor(py)) };
  }

  place(img, square) {
    const [x, y] = this.xy(square);
    img.style.transform = `translate(${x * 100}%, ${y * 100}%)`;
  }

  // position: { square: 'wP', ... }. Elements are reused so that moved pieces slide.
  set(position, { last = null, check = null, arrow = null, animate = true, mate = false } = {}) {
    // How hard the last move hits, and which piece made it.
    const weight = mate ? 2 : last && this.pieces.has(last.to) && this.pieces.get(last.to).code !== position[last.to] ? 1 : 0;
    let hit = false;
    const free = new Map();
    for (const [sq, p] of this.pieces) if (position[sq] !== p.code) free.set(sq, p);
    for (const sq of free.keys()) this.pieces.delete(sq);
    const wanted = Object.entries(position).filter(([sq]) => !this.pieces.has(sq));
    for (const [sq, code] of wanted) {
      // Prefer the piece that the last move actually moved, then any matching one.
      let from = last && sq === last.to && free.get(last.from)?.code === code ? last.from : null;
      from ??= [...free].find(([, p]) => p.code === code)?.[0];
      let p = from && free.get(from);
      if (p) free.delete(from);
      else {
        const img = document.createElement('div');
        img.className = 'piece';
        const art = img.appendChild(document.createElement('img'));
        art.src = PIECES[code];
        art.alt = '';
        art.draggable = false;
        p = { code, img };
        this.el.append(img);
      }
      if (from && animate) glide(p.img, this.xy(from), this.xy(sq), code, last?.to === sq ? weight : 0);
      // A dragged piece is already there: it only lands.
      else if (from && last?.to === sq) land(p.img, 0, weight);
      if (from && last?.to === sq) hit = true;
      if (!animate) p.img.classList.add('drag');
      this.place(p.img, sq);
      if (!animate) requestAnimationFrame(() => p.img.classList.remove('drag'));
      this.pieces.set(sq, p);
    }
    for (const [sq, p] of free) {
      // A captured piece is knocked off the board by the one that took it.
      if (last?.to === sq) {
        const [x1, y1] = this.xy(last.from);
        const [x2, y2] = this.xy(last.to);
        knock(p.img, [x2 - x1, y2 - y1], () => p.img.remove());
        this.onCapture?.(sq, p.code);
      } else p.img.remove();
    }
    for (const [sq, p] of this.pieces) if (p.img !== this.dragging?.img) this.place(p.img, sq);
    if (hit) shockwave(this.pieces, this.xy(last.to), (sq) => this.xy(sq), weight);
    if (animate && last && (last.from !== this.last?.from || last.to !== this.last?.to)) this.trail(last);
    if (check && check !== this.check) flinch(this.pieces.get(check)?.img);
    this.last = last;
    this.check = check;
    if (this.selected && !this.canMoveFrom(this.selected)) this.selected = null;
    this.paint();
    this.drawArrow(arrow);
  }

  // A streak of gold dust follows the piece that just moved.
  trail({ from, to }) {
    const [x1, y1] = this.xy(from);
    const [x2, y2] = this.xy(to);
    const el = document.createElement('u');
    el.className = 'trail';
    el.style.left = `${(x1 + 0.5) * 12.5}%`;
    el.style.top = `${(y1 + 0.5) * 12.5}%`;
    el.style.width = `${Math.hypot(x2 - x1, y2 - y1) * 12.5}%`;
    el.style.rotate = `${Math.atan2(y2 - y1, x2 - x1)}rad`;
    this.el.append(el);
    setTimeout(() => el.remove(), 600);
  }

  // Swaps artwork after the piece set changes.
  restyle() {
    for (const p of this.pieces.values()) p.img.firstChild.src = PIECES[p.code];
  }

  // Pieces drop into place when a game begins.
  deal() {
    for (const [sq, p] of this.pieces) {
      const [x, y] = this.xy(sq);
      p.img.style.setProperty('--delay', `${(7 - y) * 35 + x * 18}ms`);
    }
    this.el.classList.remove('deal');
    void this.el.offsetWidth;
    this.el.classList.add('deal');
    clearTimeout(this.dealTimer);
    this.dealTimer = setTimeout(() => this.el.classList.remove('deal'), 1000);
  }

  // The mated king tips over.
  topple(square) {
    for (const [sq, p] of this.pieces) p.img.classList.toggle('fallen', sq === square);
  }

  squareCentre(square) {
    const box = this.el.getBoundingClientRect();
    const [x, y] = this.xy(square);
    return { x: box.left + ((x + 0.5) * box.width) / 8, y: box.top + ((y + 0.5) * box.height) / 8, size: box.width / 8 };
  }

  flip() {
    this.flipped = !this.flipped;
    for (const [sq, p] of this.pieces) this.place(p.img, sq);
    this.paint();
    this.svg.innerHTML = '';
    this.drawArrow(this.arrow);
  }

  paint() {
    const hints = new Set(this.selected ? this.targets(this.selected) : []);
    for (const [sq, div] of this.squares) {
      const [x, y] = this.xy(sq);
      div.style.left = `${x * 12.5}%`;
      div.style.top = `${y * 12.5}%`;
      const dark = (FILES.indexOf(sq[0]) + Number(sq[1])) % 2 === 1;
      // Only touch what changed, so running animations are not restarted.
      for (const [name, on] of [
        ['sq', true], ['d', dark], ['last', this.last?.from === sq || this.last?.to === sq], ['sel', this.selected === sq],
        ['check', this.check === sq], ['hint', hints.has(sq)], ['capture', hints.has(sq) && this.pieces.has(sq)],
        ['cursor', this.cursor === sq], ['pre', this.premove?.from === sq || this.premove?.to === sq],
      ]) div.classList.toggle(name, Boolean(on));
      const labels = (x === 0 ? `<i class="rank">${sq[1]}</i>` : '') + (y === 7 ? `<i class="file">${sq[0]}</i>` : '');
      if (div.dataset.labels !== labels) div.innerHTML = div.dataset.labels = labels;
    }
  }

  drawArrow(arrow) {
    this.arrow = arrow;
    if (!arrow) return (this.svg.innerHTML = '');
    const [x1, y1] = this.xy(arrow.from).map((v) => v + 0.5);
    const [x2, y2] = this.xy(arrow.to).map((v) => v + 0.5);
    const a = Math.atan2(y2 - y1, x2 - x1);
    const p = (d, s) => `${x2 - d * Math.cos(a) + s * Math.sin(a)},${y2 - d * Math.sin(a) - s * Math.cos(a)}`;
    this.svg.innerHTML = `<g fill="#49d6e9" opacity=".85"><line x1="${x1}" y1="${y1}" x2="${x2 - 0.35 * Math.cos(a)}" y2="${y2 - 0.35 * Math.sin(a)}" stroke="#49d6e9" stroke-width=".16" stroke-linecap="round"/><polygon points="${x2},${y2} ${p(0.42, 0.24)} ${p(0.42, -0.24)}"/></g>`;
  }

  // Selecting and moving, shared by tap, drag and keyboard.
  choose(square) {
    if (this.selected && this.targets(this.selected).includes(square)) {
      const from = this.selected;
      this.selected = null;
      this.paint();
      this.onMove(from, square);
      return 'moved';
    }
    const was = this.selected;
    this.selected = this.canMoveFrom(square) ? square : null;
    this.paint();
    if (this.selected) this.onSelect?.();
    return this.selected && was === square ? 'again' : 'selected';
  }

  down(e) {
    if (e.button > 0) return this.onCancel?.();
    this.onPress?.();
    const { square } = this.pointer(e);
    if (!square) return;
    e.preventDefault();
    const outcome = this.choose(square);
    if (outcome === 'moved' || !this.selected) return;
    this.el.setPointerCapture(e.pointerId);
    this.dragging = { from: square, img: this.pieces.get(square)?.img, x: e.clientX, y: e.clientY, moved: false, again: outcome === 'again' };
  }

  drag(e) {
    const d = this.dragging;
    if (!d?.img) return;
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) return;
    d.moved = true;
    const { px, py } = this.pointer(e);
    d.img.classList.add('drag');
    d.img.style.transform = `translate(${(px - 0.5) * 100}%, ${(py - 0.5) * 100}%) scale(1.12)`;
  }

  up(e) {
    const d = this.dragging;
    if (!d) return;
    this.dragging = null;
    const { square } = this.pointer(e);
    if (d.moved && square && this.targets(d.from).includes(square)) {
      this.selected = null;
      // Keep transitions off so the dropped piece does not fly in again.
      this.onMove(d.from, square, { dropped: true });
      requestAnimationFrame(() => d.img.classList.remove('drag'));
      this.paint();
      return;
    }
    if (!d.moved && d.again) this.selected = null;
    if (d.img) {
      d.img.classList.remove('drag');
      this.place(d.img, d.from);
    }
    this.paint();
  }

  cancelDrag() {
    const d = this.dragging;
    this.dragging = null;
    if (d?.img) {
      d.img.classList.remove('drag');
      this.place(d.img, d.from);
    }
  }

  key(e) {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (step) {
      e.preventDefault();
      const [x, y] = this.xy(this.cursor ?? 'e2');
      this.cursor = this.squareAt(x + step[0], y + step[1]) ?? this.cursor;
      this.paint();
    } else if ((e.key === 'Enter' || e.key === ' ') && this.cursor) {
      e.preventDefault();
      this.choose(this.cursor);
    }
  }
}
