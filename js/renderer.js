/**
 * renderer.js — Renderização 2D no Canvas.
 * Cenário do Rio Iapó (água corrente, margens com araucárias), plataformas,
 * itens e personagens. Usa sprites .webp quando existem; senão, desenho vetorial.
 */

import { WORLD_WIDTH, PLAYER_W, PLAYER_H } from './physics.js';

const BANK_W = 20;

/** Hash determinístico (0..1) para posicionar elementos do cenário. */
function hash(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export class Renderer {
  constructor(canvas, data) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.data = data;
    this.sprites = new Map();
    this.particles = [];
    this.time = 0;
    this.dpr = 1;
    this.scale = 1;
    this.viewH = 700;
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    this.resize = this.resize.bind(this);
    this.resize();
    window.addEventListener('resize', this.resize);
    if ('ResizeObserver' in window) new ResizeObserver(this.resize).observe(canvas);
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.scale = w / WORLD_WIDTH;
    this.viewH = h / this.scale;
    this.onResize?.(this.viewH);
  }

  setSprite(key, img) {
    if (img) this.sprites.set(key, img);
  }

  /* ---------- Efeitos ---------- */

  burst(x, y, color, count = 10, power = 160) {
    if (this.reducedMotion) count = Math.ceil(count / 3);
    for (let i = 0; i < count; i++) {
      const a = Math.PI + Math.random() * Math.PI; // para cima
      const v = power * (0.4 + Math.random() * 0.6);
      this.particles.push({
        x, y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        life: 0.5 + Math.random() * 0.3,
        t: 0,
        color,
        r: 2 + Math.random() * 2.5,
      });
    }
  }

  handleEvent(e) {
    switch (e.type) {
      case 'jump': this.burst(e.x, e.y, 'rgba(210,240,255,0.9)', 6, 110); break;
      case 'spring': this.burst(e.x, e.y, '#ffe08a', 12, 220); break;
      case 'break': this.burst(e.x, e.y, '#a3d977', 12, 140); break;
      case 'collect': this.burst(e.x, e.y, '#f2b632', 16, 200); break;
      default: break;
    }
  }

  updateParticles(dt) {
    for (const p of this.particles) {
      p.t += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 500 * dt;
    }
    this.particles = this.particles.filter((p) => p.t < p.life);
  }

  /* ---------- Quadro ---------- */

  render(world, dt) {
    this.time += dt;
    this.updateParticles(dt);
    const ctx = this.ctx;
    const k = this.dpr * this.scale;
    ctx.setTransform(k, 0, 0, k, 0, 0);

    const camY = world ? world.cameraY : -this.viewH * 0.82 - this.time * 12;
    const zone = this.zoneFor(world);

    this.drawRiver(camY, zone);
    this.drawBanks(camY, zone);

    if (world) {
      ctx.save();
      ctx.translate(0, -camY);
      if (camY > -this.viewH) this.drawStartBridge();
      for (const p of world.platforms) this.drawPlatform(p);
      for (const it of world.items) if (it.alive) this.drawItemInWorld(it);
      this.drawParticles();
      this.drawPlayer(world.player, world.character);
      ctx.restore();
    }

    this.drawCurrentFoam();
  }

  zoneFor(world) {
    const zones = this.data.zones || [];
    if (!zones.length) return { water: ['#1d7a82', '#0f5a60'], bank: '#3f7d3a' };
    return zones[world ? world.zoneIndex : 0];
  }

  /* ---------- Cenário ---------- */

  drawRiver(camY, zone) {
    const ctx = this.ctx;
    const H = this.viewH;
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, zone.water[1]);
    g.addColorStop(1, zone.water[0]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, WORLD_WIDTH, H);

    // Tile .webp opcional (assets/sprites/bg/*), rolando com a câmera
    const tile = zone.background && this.sprites.get(`bg:${zone.background}`);
    if (tile) {
      const tw = WORLD_WIDTH;
      const th = (tile.height / tile.width) * tw;
      const flowT = this.reducedMotion ? 0 : this.time * 28;
      const offset = ((-(camY * 0.5) + flowT) % th + th) % th;
      for (let y = offset - th; y < H; y += th) ctx.drawImage(tile, 0, y, tw, th);
      return;
    }

    // Ondulações que descem com a correnteza
    const cell = 70;
    const flow = this.reducedMotion ? 0 : this.time * 28;
    const first = Math.floor((camY - flow) / cell) - 1;
    const last = Math.ceil((camY - flow + H) / cell) + 1;
    ctx.strokeStyle = 'rgba(220, 245, 255, 0.16)';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    for (let i = first; i <= last; i++) {
      for (let j = 0; j < 2; j++) {
        const seed = i * 7 + j * 131;
        const x = BANK_W + 10 + hash(seed) * (WORLD_WIDTH - BANK_W * 2 - 40);
        const y = i * cell + hash(seed + 3) * cell + flow - camY;
        const len = 14 + hash(seed + 5) * 22;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + len / 2, y + 5, x + len, y);
        ctx.stroke();
      }
    }
  }

  drawBanks(camY, zone) {
    const ctx = this.ctx;
    const H = this.viewH;
    // Faixas de margem
    ctx.fillStyle = zone.bank;
    ctx.fillRect(0, 0, BANK_W, H);
    ctx.fillRect(WORLD_WIDTH - BANK_W, 0, BANK_W, H);
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fillRect(BANK_W - 3, 0, 3, H);
    ctx.fillRect(WORLD_WIDTH - BANK_W, 0, 3, H);

    // Araucárias (parallax leve nas margens)
    const par = camY * 0.85;
    const step = 150;
    const first = Math.floor(par / step) - 1;
    const last = Math.ceil((par + H) / step) + 1;
    for (let i = first; i <= last; i++) {
      for (const side of [0, 1]) {
        const s = i * 2 + side;
        const y = i * step + hash(s) * 80 - par;
        const size = 34 + hash(s + 9) * 20;
        const x = side === 0 ? 6 + hash(s + 2) * 8 : WORLD_WIDTH - 6 - hash(s + 2) * 8;
        this.drawAraucaria(x, y, size, side === 0 ? 1 : -1);
      }
    }
  }

  drawAraucaria(x, y, size, lean) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(x, y);
    // tronco
    ctx.strokeStyle = '#4a3020';
    ctx.lineWidth = size * 0.08;
    ctx.beginPath();
    ctx.moveTo(0, size * 0.9);
    ctx.lineTo(lean * size * 0.05, -size * 0.2);
    ctx.stroke();
    // copa em "candelabro": camadas achatadas e curvas para cima
    ctx.fillStyle = '#163f27';
    const layers = [
      { y: -size * 0.25, w: size * 0.95 },
      { y: -size * 0.05, w: size * 0.8 },
      { y: size * 0.15, w: size * 0.55 },
    ];
    for (const l of layers) {
      ctx.beginPath();
      ctx.moveTo(-l.w / 2, l.y);
      ctx.quadraticCurveTo(0, l.y + size * 0.14, l.w / 2, l.y);
      ctx.quadraticCurveTo(l.w * 0.3, l.y - size * 0.12, 0, l.y - size * 0.06);
      ctx.quadraticCurveTo(-l.w * 0.3, l.y - size * 0.12, -l.w / 2, l.y);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(120, 180, 110, 0.25)';
    ctx.beginPath();
    ctx.ellipse(0, -size * 0.3, size * 0.3, size * 0.05, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /** Ponte de madeira no ponto de partida (início em Castro). */
  drawStartBridge() {
    const ctx = this.ctx;
    const y = 60;
    ctx.fillStyle = '#6b4423';
    ctx.fillRect(0, y, WORLD_WIDTH, 26);
    ctx.fillStyle = '#8a5a30';
    for (let x = 0; x < WORLD_WIDTH; x += 22) ctx.fillRect(x + 1, y + 2, 19, 22);
    ctx.fillStyle = '#4a2d14';
    ctx.fillRect(0, y - 6, WORLD_WIDTH, 6);
    for (let x = 10; x < WORLD_WIDTH; x += 64) ctx.fillRect(x, y - 22, 6, 22);
  }

  drawCurrentFoam() {
    // Faixa de espuma na base: lembra que cair = ser levado pela correnteza
    const ctx = this.ctx;
    const H = this.viewH;
    const g = ctx.createLinearGradient(0, H - 40, 0, H);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(1, 'rgba(230,248,255,0.35)');
    ctx.fillStyle = g;
    ctx.fillRect(0, H - 40, WORLD_WIDTH, 40);
  }

  drawParticles() {
    const ctx = this.ctx;
    for (const p of this.particles) {
      ctx.globalAlpha = Math.max(0, 1 - p.t / p.life);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /* ---------- Plataformas ---------- */

  drawPlatform(p) {
    const ctx = this.ctx;
    const def = this.data.platforms[p.type];
    const c = def.colors;
    const bob = p.bounceT * 4;
    ctx.save();
    ctx.translate(p.x, p.y + bob + p.h * 0.5);
    if (p.sinking) ctx.globalAlpha = Math.max(0, 1 - p.sinkT / 0.9);

    const sprite = this.sprites.get(`platform:${p.type}`);
    if (sprite) {
      // Mantém a proporção da imagem, centrada na superfície de pouso
      const sh = (sprite.height / sprite.width) * p.w;
      ctx.drawImage(sprite, -p.w / 2, -p.h * 0.5 - sh / 2, p.w, sh);
      ctx.restore();
      return;
    }

    const rx = p.w / 2;
    const ry = p.h * 0.9;

    // sombra na água
    ctx.fillStyle = 'rgba(0, 30, 40, 0.28)';
    ctx.beginPath();
    ctx.ellipse(3, 5, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();

    switch (p.behavior) {
      case 'stable': this.drawLily(rx, ry, c); break;
      case 'fragile': this.drawAguape(rx, ry, c, p.sinking); break;
      case 'spring': this.drawJunco(p.w, p.h, c, p.bounceT); break;
      case 'moving': this.drawTronco(p.w, p.h, c); break;
      default: this.drawLily(rx, ry, c);
    }
    ctx.restore();
  }

  drawLily(rx, ry, c) {
    const ctx = this.ctx;
    // borda levantada típica da vitória-régia
    ctx.fillStyle = c.edge;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = c.main;
    ctx.beginPath();
    ctx.ellipse(0, -1.5, rx - 4, ry - 3, 0, 0, Math.PI * 2);
    ctx.fill();
    // fenda
    ctx.fillStyle = c.edge;
    ctx.beginPath();
    ctx.moveTo(0, -1);
    ctx.lineTo(rx * 0.28, ry);
    ctx.lineTo(rx * 0.12, ry);
    ctx.closePath();
    ctx.fill();
    // nervuras
    ctx.strokeStyle = c.vein;
    ctx.lineWidth = 1;
    for (let i = 0; i < 6; i++) {
      const a = Math.PI + (i / 5) * Math.PI;
      ctx.beginPath();
      ctx.moveTo(0, -1);
      ctx.lineTo(Math.cos(a) * (rx - 6), Math.sin(a) * (ry - 4));
      ctx.stroke();
    }
  }

  drawAguape(rx, ry, c, sinking) {
    const ctx = this.ctx;
    ctx.fillStyle = c.edge;
    for (const off of [-rx * 0.45, 0, rx * 0.45]) {
      ctx.beginPath();
      ctx.ellipse(off, 0, rx * 0.5, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = c.main;
    for (const off of [-rx * 0.45, 0, rx * 0.45]) {
      ctx.beginPath();
      ctx.ellipse(off, -1.5, rx * 0.44, ry - 2.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // florzinha lilás
    ctx.fillStyle = c.flower;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 4, -4 + Math.sin(a) * 3, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#ffe066';
    ctx.beginPath();
    ctx.arc(0, -4, 1.8, 0, Math.PI * 2);
    ctx.fill();
    // rachaduras (sinal de fragilidade)
    ctx.strokeStyle = sinking ? '#2d4a1c' : 'rgba(45, 74, 28, 0.7)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(-rx * 0.7, 0);
    ctx.lineTo(-rx * 0.5, 3);
    ctx.lineTo(-rx * 0.35, -1);
    ctx.moveTo(rx * 0.4, -2);
    ctx.lineTo(rx * 0.55, 2);
    ctx.lineTo(rx * 0.72, 0);
    ctx.stroke();
  }

  drawJunco(w, h, c, bounceT) {
    const ctx = this.ctx;
    // base: tufo de juncos
    ctx.fillStyle = 'rgba(40, 90, 40, 0.9)';
    ctx.beginPath();
    ctx.ellipse(0, 2, w / 2, h * 0.6, 0, 0, Math.PI * 2);
    ctx.fill();
    const stretch = 1 + bounceT * 0.5;
    ctx.strokeStyle = c.edge;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 7, 2);
      ctx.quadraticCurveTo(i * 9, -h * 0.8 * stretch, i * 5, -h * 1.3 * stretch);
      ctx.stroke();
    }
    // pontas marrons (taboa)
    ctx.fillStyle = c.tip;
    for (const i of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(i * 5, -h * 1.3 * stretch, 3, 6, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // mola de fibra dourada indicando impulso
    ctx.strokeStyle = c.main;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let i = 0; i <= 12; i++) {
      const x = -w / 2 + 6 + (i / 12) * (w - 12);
      const y = -2 + (i % 2 === 0 ? -3 : 3) * (1 - bounceT * 0.5);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    // seta
    ctx.fillStyle = '#ffe066';
    ctx.beginPath();
    ctx.moveTo(0, -h * 0.6);
    ctx.lineTo(5, -h * 0.25);
    ctx.lineTo(-5, -h * 0.25);
    ctx.closePath();
    ctx.fill();
  }

  drawTronco(w, h, c) {
    const ctx = this.ctx;
    const r = h / 2;
    ctx.fillStyle = c.edge;
    this.roundRect(-w / 2, -r, w, h, r);
    ctx.fill();
    ctx.fillStyle = c.main;
    this.roundRect(-w / 2 + 2, -r + 1, w - 6, h - 5, r - 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(60, 35, 15, 0.6)';
    ctx.lineWidth = 1.2;
    for (const yy of [-r * 0.35, r * 0.2]) {
      ctx.beginPath();
      ctx.moveTo(-w / 2 + 10, yy);
      ctx.lineTo(w / 2 - 14, yy);
      ctx.stroke();
    }
    // anéis na ponta
    ctx.fillStyle = c.ring;
    ctx.beginPath();
    ctx.ellipse(w / 2 - 4, 0, 4, r - 1, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = c.edge;
    ctx.beginPath();
    ctx.ellipse(w / 2 - 4, 0, 2, r - 4, 0, 0, Math.PI * 2);
    ctx.stroke();
    // galhinho com folha
    ctx.strokeStyle = c.edge;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-w * 0.2, -r);
    ctx.lineTo(-w * 0.26, -r - 7);
    ctx.stroke();
    ctx.fillStyle = '#3fa34d';
    ctx.beginPath();
    ctx.ellipse(-w * 0.28, -r - 9, 4, 2.5, -0.5, 0, Math.PI * 2);
    ctx.fill();
  }

  roundRect(x, y, w, h, r) {
    const ctx = this.ctx;
    const rr = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  /* ---------- Itens ---------- */

  drawItemInWorld(it) {
    const ctx = this.ctx;
    const bob = this.reducedMotion ? 0 : Math.sin(it.t * 3) * 4;
    ctx.save();
    ctx.translate(it.x, it.y + bob);
    // halo
    const pulse = 1 + (this.reducedMotion ? 0 : Math.sin(it.t * 5) * 0.08);
    ctx.fillStyle = 'rgba(255, 224, 102, 0.28)';
    ctx.beginPath();
    ctx.arc(0, 0, it.r * 1.35 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff8e7';
    ctx.strokeStyle = '#c98a00';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, it.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    this.drawItemIcon(ctx, it.item, it.r * 0.8);
    ctx.restore();
  }

  /** Desenha o ícone de um item centrado em (0,0) com "raio" s. */
  drawItemIcon(ctx, item, s) {
    const sprite = this.sprites.get(`item:${item.id}`);
    if (sprite) {
      ctx.drawImage(sprite, -s, -s, s * 2, s * 2);
      return;
    }
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    switch (item.icon) {
      case 'chapeu': {
        ctx.fillStyle = '#7b4a21';
        ctx.beginPath();
        ctx.ellipse(0, s * 0.25, s, s * 0.28, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#5b3416';
        this.roundRectOn(ctx, -s * 0.5, -s * 0.55, s, s * 0.8, s * 0.2);
        ctx.fill();
        ctx.fillStyle = '#d62839';
        ctx.fillRect(-s * 0.5, s * 0.02, s, s * 0.14);
        break;
      }
      case 'viola': {
        ctx.fillStyle = '#b86b2e';
        ctx.beginPath();
        ctx.ellipse(-s * 0.1, s * 0.35, s * 0.45, s * 0.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(-s * 0.1, -s * 0.1, s * 0.32, s * 0.35, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#3b2412';
        ctx.fillRect(-s * 0.18, -s * 0.95, s * 0.16, s * 0.8);
        ctx.beginPath();
        ctx.arc(-s * 0.1, s * 0.2, s * 0.12, 0, Math.PI * 2);
        ctx.fill();
        // arco
        ctx.strokeStyle = '#3b2412';
        ctx.lineWidth = s * 0.08;
        ctx.beginPath();
        ctx.moveTo(s * 0.9, -s * 0.8);
        ctx.lineTo(-s * 0.6, s * 0.75);
        ctx.stroke();
        break;
      }
      case 'apito': {
        ctx.fillStyle = '#9aa5ad';
        this.roundRectOn(ctx, -s * 0.85, -s * 0.25, s * 1.3, s * 0.5, s * 0.15);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(s * 0.35, s * 0.1, s * 0.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#2c3338';
        ctx.beginPath();
        ctx.arc(s * 0.35, s * 0.1, s * 0.18, 0, Math.PI * 2);
        ctx.fill();
        // vapor
        ctx.strokeStyle = '#5f6b73';
        ctx.lineWidth = s * 0.1;
        ctx.beginPath();
        ctx.arc(-s * 0.5, -s * 0.6, s * 0.18, Math.PI, Math.PI * 2);
        ctx.arc(-s * 0.15, -s * 0.6, s * 0.18, Math.PI, Math.PI * 2);
        ctx.stroke();
        break;
      }
      case 'livro': {
        ctx.fillStyle = '#1f5d8a';
        this.roundRectOn(ctx, -s * 0.75, -s * 0.85, s * 1.5, s * 1.7, s * 0.12);
        ctx.fill();
        ctx.fillStyle = '#fff8e7';
        ctx.fillRect(-s * 0.55, -s * 0.85, s * 1.25, s * 0.18);
        ctx.fillStyle = '#f2b632';
        ctx.fillRect(-s * 0.45, -s * 0.35, s * 0.9, s * 0.14);
        ctx.fillRect(-s * 0.45, -s * 0.1, s * 0.6, s * 0.12);
        ctx.fillStyle = '#123a57';
        ctx.fillRect(-s * 0.75, -s * 0.85, s * 0.16, s * 1.7);
        break;
      }
      case 'pinhao': {
        ctx.fillStyle = '#8b3a1f';
        ctx.beginPath();
        ctx.moveTo(0, -s);
        ctx.quadraticCurveTo(s * 0.7, -s * 0.2, s * 0.35, s * 0.8);
        ctx.quadraticCurveTo(0, s * 1.0, -s * 0.35, s * 0.8);
        ctx.quadraticCurveTo(-s * 0.7, -s * 0.2, 0, -s);
        ctx.fill();
        ctx.fillStyle = '#f1d9a6';
        ctx.beginPath();
        ctx.ellipse(0, s * 0.6, s * 0.25, s * 0.2, 0, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'leite': {
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = '#7aa7c7';
        ctx.lineWidth = s * 0.08;
        ctx.beginPath();
        ctx.moveTo(-s * 0.2, -s * 0.9);
        ctx.lineTo(s * 0.2, -s * 0.9);
        ctx.lineTo(s * 0.2, -s * 0.5);
        ctx.quadraticCurveTo(s * 0.55, -s * 0.3, s * 0.55, s * 0.1);
        ctx.lineTo(s * 0.55, s * 0.9);
        ctx.lineTo(-s * 0.55, s * 0.9);
        ctx.lineTo(-s * 0.55, s * 0.1);
        ctx.quadraticCurveTo(-s * 0.55, -s * 0.3, -s * 0.2, -s * 0.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#1f5d8a';
        ctx.fillRect(-s * 0.55, s * 0.15, s * 1.1, s * 0.35);
        ctx.fillStyle = '#d62839';
        ctx.fillRect(-s * 0.22, -s * 1.0, s * 0.44, s * 0.18);
        break;
      }
      case 'moinho': {
        ctx.fillStyle = '#8a5a30';
        ctx.beginPath();
        ctx.moveTo(-s * 0.4, s * 0.95);
        ctx.lineTo(-s * 0.22, -s * 0.2);
        ctx.lineTo(s * 0.22, -s * 0.2);
        ctx.lineTo(s * 0.4, s * 0.95);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#4a2d14';
        ctx.beginPath();
        ctx.moveTo(-s * 0.3, -s * 0.2);
        ctx.lineTo(0, -s * 0.45);
        ctx.lineTo(s * 0.3, -s * 0.2);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#2c3338';
        ctx.lineWidth = s * 0.12;
        const rot = this.time * 1.5;
        for (let i = 0; i < 4; i++) {
          const a = rot + (i * Math.PI) / 2;
          ctx.beginPath();
          ctx.moveTo(0, -s * 0.25);
          ctx.lineTo(Math.cos(a) * s * 0.85, -s * 0.25 + Math.sin(a) * s * 0.85);
          ctx.stroke();
        }
        break;
      }
      case 'pena': {
        ctx.fillStyle = '#1e56c8';
        ctx.beginPath();
        ctx.moveTo(-s * 0.6, s * 0.9);
        ctx.quadraticCurveTo(-s * 0.6, -s * 0.4, s * 0.6, -s * 0.95);
        ctx.quadraticCurveTo(s * 0.5, s * 0.2, -s * 0.6, s * 0.9);
        ctx.fill();
        ctx.strokeStyle = '#0b1d4a';
        ctx.lineWidth = s * 0.07;
        ctx.beginPath();
        ctx.moveTo(-s * 0.7, s * 1.0);
        ctx.quadraticCurveTo(-s * 0.1, s * 0.1, s * 0.55, -s * 0.9);
        ctx.stroke();
        break;
      }
      case 'mapa': {
        ctx.fillStyle = '#efe3c2';
        ctx.beginPath();
        ctx.moveTo(-s * 0.9, -s * 0.6);
        ctx.lineTo(-s * 0.3, -s * 0.8);
        ctx.lineTo(s * 0.3, -s * 0.6);
        ctx.lineTo(s * 0.9, -s * 0.8);
        ctx.lineTo(s * 0.9, s * 0.6);
        ctx.lineTo(s * 0.3, s * 0.8);
        ctx.lineTo(-s * 0.3, s * 0.6);
        ctx.lineTo(-s * 0.9, s * 0.8);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#1d7a82';
        ctx.lineWidth = s * 0.14;
        ctx.beginPath();
        ctx.moveTo(-s * 0.7, s * 0.5);
        ctx.quadraticCurveTo(-s * 0.1, -s * 0.1, s * 0.1, s * 0.2);
        ctx.quadraticCurveTo(s * 0.4, s * 0.4, s * 0.7, -s * 0.5);
        ctx.stroke();
        ctx.fillStyle = '#d62839';
        ctx.beginPath();
        ctx.arc(s * 0.6, -s * 0.45, s * 0.14, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      default: {
        ctx.fillStyle = '#f2b632';
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const r = i % 2 === 0 ? s : s * 0.45;
          const a = -Math.PI / 2 + (i * Math.PI) / 5;
          ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
  }

  roundRectOn(ctx, x, y, w, h, r) {
    const prev = this.ctx;
    this.ctx = ctx;
    this.roundRect(x, y, w, h, r);
    this.ctx = prev;
  }

  /* ---------- Personagens ---------- */

  drawPlayer(pl, character) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(pl.x, pl.y);
    this.drawCharacterBody(ctx, character, {
      facing: pl.facing,
      squash: pl.squash,
      rising: pl.vy < 0,
      lookX: Math.max(-1, Math.min(1, pl.vx / 300)),
      time: this.time,
    });
    ctx.restore();

    // "Fantasma" do outro lado quando atravessa a borda
    if (pl.x < PLAYER_W / 2 || pl.x > WORLD_WIDTH - PLAYER_W / 2) {
      ctx.save();
      ctx.translate(pl.x < WORLD_WIDTH / 2 ? pl.x + WORLD_WIDTH : pl.x - WORLD_WIDTH, pl.y);
      this.drawCharacterBody(ctx, character, { facing: pl.facing, squash: pl.squash, rising: pl.vy < 0, lookX: 0, time: this.time });
      ctx.restore();
    }
  }

  /**
   * Desenha o personagem com os pés em (0,0). Usa sprite .webp se disponível.
   */
  drawCharacterBody(ctx, character, { facing = 1, squash = 0, rising = false, lookX = 0, time = 0 } = {}) {
    const sx = 1 + squash * 0.22;
    const sy = 1 - squash * 0.25;
    ctx.save();
    ctx.scale(sx * (facing < 0 ? -1 : 1), sy);

    const sprite = this.sprites.get(`char:${character.id}`);
    if (sprite) {
      const size = this.data.spriteSize || 56;
      ctx.drawImage(sprite, -size / 2, -size, size, size);
      ctx.restore();
      return;
    }

    const v = character.visual || {};
    if (v.shape === 'capivara') this.drawCapy(ctx, v, rising, lookX * facing);
    else this.drawFrog(ctx, v, rising, lookX * facing, time);
    ctx.restore();
  }

  drawFrog(ctx, v, rising, look, time) {
    const body = v.body || '#3fae5a';
    const belly = v.belly || '#d9f2b4';
    const accent = v.accent || '#d62839';
    const H = PLAYER_H;

    // capa (atrás do corpo)
    if (v.accessory === 'capa') {
      const flap = Math.sin(time * 10) * 3;
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.moveTo(-12, -H * 0.62);
      ctx.lineTo(12, -H * 0.62);
      ctx.lineTo(20 + flap, -4);
      ctx.lineTo(-20 - flap, -4);
      ctx.closePath();
      ctx.fill();
    }

    // pernas
    ctx.fillStyle = body;
    if (rising) {
      ctx.beginPath();
      ctx.ellipse(-9, -2, 5, 9, 0.2, 0, Math.PI * 2);
      ctx.ellipse(9, -2, 5, 9, -0.2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.ellipse(-14, -6, 9, 6, 0.4, 0, Math.PI * 2);
      ctx.ellipse(14, -6, 9, 6, -0.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = belly;
    ctx.beginPath();
    ctx.ellipse(-12, -1, 6, 2.5, 0, 0, Math.PI * 2);
    ctx.ellipse(12, -1, 6, 2.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // corpo
    ctx.fillStyle = body;
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(0, -H * 0.42, 17, 15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = belly;
    ctx.beginPath();
    ctx.ellipse(0, -H * 0.34, 11, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    if (v.accessory === 'capa') {
      // emblema de estrela
      ctx.fillStyle = accent;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? 5 : 2.2;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        ctx.lineTo(Math.cos(a) * r, -H * 0.34 + Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
    }

    // olhos
    const eyeY = -H * 0.72;
    for (const ex of [-8, 8]) {
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.arc(ex, eyeY, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(ex, eyeY, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#111';
      ctx.beginPath();
      ctx.arc(ex + 1.5 + look * 1.5, eyeY + (rising ? -1 : 1), 2.4, 0, Math.PI * 2);
      ctx.fill();
    }

    // boca
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(0, -H * 0.5, 6, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();

    this.drawAccessory(ctx, v, eyeY, accent);
  }

  drawAccessory(ctx, v, eyeY, accent) {
    switch (v.accessory) {
      case 'bandana': {
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.moveTo(-16, eyeY + 4);
        ctx.quadraticCurveTo(0, eyeY - 2, 16, eyeY + 4);
        ctx.lineTo(16, eyeY + 8);
        ctx.quadraticCurveTo(0, eyeY + 3, -16, eyeY + 8);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-16, eyeY + 5);
        ctx.lineTo(-24, eyeY + 2);
        ctx.lineTo(-22, eyeY + 10);
        ctx.closePath();
        ctx.fill();
        break;
      }
      case 'chapeu-palha': {
        ctx.fillStyle = accent;
        ctx.strokeStyle = '#9c7a2e';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(0, eyeY - 6, 24, 5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(0, eyeY - 11, 12, 8, 0, Math.PI, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#7b4a21';
        ctx.fillRect(-12, eyeY - 9, 24, 3);
        // bigode
        ctx.fillStyle = '#e8e2d0';
        ctx.beginPath();
        ctx.ellipse(-5, -PLAYER_H * 0.55, 6, 2.5, 0.3, 0, Math.PI * 2);
        ctx.ellipse(5, -PLAYER_H * 0.55, 6, 2.5, -0.3, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'oculos': {
        ctx.strokeStyle = '#1b1b1b';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(-8, eyeY, 6, 0, Math.PI * 2);
        ctx.moveTo(14, eyeY);
        ctx.arc(8, eyeY, 6, 0, Math.PI * 2);
        ctx.moveTo(-2, eyeY);
        ctx.lineTo(2, eyeY);
        ctx.stroke();
        // barba branca
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.moveTo(-9, -PLAYER_H * 0.5);
        ctx.quadraticCurveTo(0, -PLAYER_H * 0.18, 9, -PLAYER_H * 0.5);
        ctx.quadraticCurveTo(0, -PLAYER_H * 0.42, -9, -PLAYER_H * 0.5);
        ctx.fill();
        break;
      }
      case 'fedora': {
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.ellipse(0, eyeY - 6, 20, 4.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-11, eyeY - 6);
        ctx.lineTo(-9, eyeY - 17);
        ctx.quadraticCurveTo(0, eyeY - 13, 9, eyeY - 17);
        ctx.lineTo(11, eyeY - 6);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#2b1a0c';
        ctx.fillRect(-11, eyeY - 9, 22, 3);
        // alça da bolsa
        ctx.strokeStyle = '#5b3416';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(-13, -PLAYER_H * 0.6);
        ctx.lineTo(12, -PLAYER_H * 0.2);
        ctx.stroke();
        break;
      }
      default: break;
    }
  }

  drawCapy(ctx, v, rising, look) {
    const body = v.body || '#9c6b3f';
    const belly = v.belly || '#c89a6a';
    const dark = v.accent || '#4a2f1a';
    const H = PLAYER_H;
    // patas
    ctx.fillStyle = dark;
    const legY = rising ? -2 : -5;
    for (const lx of [-12, -4, 6, 13]) ctx.fillRect(lx - 2.5, legY - 4, 5, 9);
    // corpo (barril)
    ctx.fillStyle = body;
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 1.5;
    this.roundRectOn(ctx, -19, -H * 0.62, 34, H * 0.5, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = belly;
    this.roundRectOn(ctx, -14, -H * 0.3, 24, H * 0.14, 5);
    ctx.fill();
    // cabeça (focinho quadrado típico)
    ctx.fillStyle = body;
    this.roundRectOn(ctx, 6, -H * 0.92, 18, 20, 7);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = dark;
    this.roundRectOn(ctx, 18, -H * 0.84, 7, 9, 3);
    ctx.fill();
    // orelha
    ctx.beginPath();
    ctx.ellipse(9, -H * 0.93, 3, 2.5, 0, 0, Math.PI * 2);
    ctx.fill();
    // olho
    ctx.fillStyle = '#111';
    ctx.beginPath();
    ctx.arc(15 + look, -H * 0.8, 2, 0, Math.PI * 2);
    ctx.fill();
    // laranjinha na cabeça (meme carinhoso das capivaras)
    ctx.fillStyle = '#f28c28';
    ctx.beginPath();
    ctx.arc(13, -H * 0.98 - 3, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2f7d32';
    ctx.fillRect(12.5, -H * 0.98 - 9, 2, 3);
  }

  /** Desenha uma prévia do personagem num canvas avulso (tela de seleção). */
  drawCharacterPreview(canvas, character) {
    const ctx = canvas.getContext('2d');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const size = canvas.clientWidth || 72;
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = 'rgba(29, 122, 130, 0.5)';
    ctx.beginPath();
    ctx.ellipse(size / 2, size * 0.84, size * 0.38, size * 0.09, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.translate(size / 2, size * 0.86);
    const k = size / 64;
    ctx.scale(k, k);
    this.drawCharacterBody(ctx, character, { time: 0 });
  }

  /** Desenha o ícone de um item num canvas avulso (Álbum). */
  drawItemPreview(canvas, item) {
    const ctx = canvas.getContext('2d');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const size = canvas.clientWidth || 56;
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    ctx.translate(size / 2, size / 2);
    ctx.fillStyle = '#fff8e7';
    ctx.strokeStyle = '#c98a00';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, size / 2 - 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    this.drawItemIcon(ctx, item, size * 0.3);
  }
}
