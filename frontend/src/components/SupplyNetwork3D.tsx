import React, { useEffect, useRef, useState } from 'react';

/**
 * Interactive 3D view of the channel: manufacturers → distributor hub → retailers.
 * Pure canvas (no 3D library). Goods flow outward as gold/green packets, payments
 * flow back as small slate packets. Drag to rotate; hover a node to see its name.
 * Pauses when off-screen or when the tab is hidden; static for reduced motion.
 */

type Kind = 'mfg' | 'hub' | 'ret';
interface Node3 { x: number; y: number; z: number; kind: Kind; name: string }
interface Edge { a: number; b: number }
interface Packet { edge: number; t: number; speed: number; dir: 1 | -1; kind: 'goods' | 'payment' }

const MANUFACTURERS = ['Godrej Consumer', 'Cipla Health', 'Dabur India'];
const RETAILERS = [
  'Sri Krishna Stores', 'New Milan Traders', 'Raghav Agencies', 'Venkatesh Ent.', 'Annapurna Bazaar',
  'Om Sai Mart', 'Balaji Traders', 'Ferozepur General', 'Lakshmi Kirana', 'Ganesh Medicals',
  'City Fresh', 'Mahalaxmi Stores', 'Kaveri Provisions', 'Sai Pharma', 'Nandini Mart', 'Royal Super',
];

function buildScene(): { nodes: Node3[]; edges: Edge[] } {
  const nodes: Node3[] = [{ x: 0, y: 0, z: 0, kind: 'hub', name: 'Your distribution hub' }];
  MANUFACTURERS.forEach((name, i) => {
    const a = (i / MANUFACTURERS.length) * Math.PI * 2 + 0.4;
    nodes.push({ x: Math.cos(a) * 1.05, y: -0.95, z: Math.sin(a) * 1.05, kind: 'mfg', name });
  });
  RETAILERS.forEach((name, i) => {
    const a = (i / RETAILERS.length) * Math.PI * 2;
    const r = 2.05 + (i % 3) * 0.12;
    nodes.push({ x: Math.cos(a) * r, y: 0.55 + ((i * 37) % 5) * 0.04, z: Math.sin(a) * r, kind: 'ret', name });
  });
  const edges: Edge[] = [];
  nodes.forEach((n, i) => {
    if (n.kind !== 'hub') edges.push({ a: n.kind === 'mfg' ? i : 0, b: n.kind === 'mfg' ? 0 : i });
  });
  return { nodes, edges };
}

function readColors() {
  const cs = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => cs.getPropertyValue(name).trim() || fallback;
  const dark = document.documentElement.classList.contains('dark');
  return {
    ink: v('--ink', '#1C2624'),
    soft: v('--ink-faint', 'rgba(28,38,36,0.32)'),
    line: dark ? 'rgba(227,234,230,' : 'rgba(28,38,36,',
    gold: '#C9A15C',
    green: v('--green', '#2F7D5B'),
    slate: v('--slate', '#46637A'),
    panel: v('--panel', '#FFFFFF'),
    dark,
  };
}

export const SupplyNetwork3D: React.FC<{ className?: string }> = ({ className = '' }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<{ name: string; kind: Kind; x: number; y: number } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduced = (() => {
      try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
    })();

    const { nodes, edges } = buildScene();
    let colors = readColors();
    const onTheme = () => { colors = readColors(); if (!running) draw(); };
    window.addEventListener('channelpro-theme', onTheme);

    const packets: Packet[] = [];
    for (let i = 0; i < 26; i++) {
      const edge = Math.floor(Math.random() * edges.length);
      const isPay = i % 4 === 0;
      packets.push({ edge, t: Math.random(), speed: 0.12 + Math.random() * 0.14, dir: isPay ? -1 : 1, kind: isPay ? 'payment' : 'goods' });
    }

    let width = 0, height = 0, dpr = 1;
    const resize = () => {
      const r = wrap.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = r.width; height = r.height;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(() => { resize(); if (!running) draw(); });
    ro.observe(wrap);

    // Camera state
    let yaw = 0.6, pitch = 0.42;
    let targetYawOffset = 0, targetPitchOffset = 0, yawOffset = 0, pitchOffset = 0;
    let dragging = false, lastX = 0, lastY = 0, dragYaw = 0;
    const projected: { sx: number; sy: number; depth: number; scale: number }[] = nodes.map(() => ({ sx: 0, sy: 0, depth: 0, scale: 1 }));

    const project = (x: number, y: number, z: number) => {
      const cy = Math.cos(yaw + yawOffset), sy = Math.sin(yaw + yawOffset);
      const p = pitch + pitchOffset;
      const cp = Math.cos(p), sp = Math.sin(p);
      const x1 = x * cy - z * sy;
      const z1 = x * sy + z * cy;
      const y2 = y * cp - z1 * sp;
      const z2 = y * sp + z1 * cp;
      const camDist = 6.2;
      const f = Math.min(width * 0.19, height * 0.27);
      const s = camDist / (camDist + z2);
      return { sx: width / 2 + x1 * f * s, sy: height / 2 + y2 * f * s - height * 0.05, depth: z2, scale: s };
    };

    const ring = (radius: number, y: number, alpha: number) => {
      ctx.beginPath();
      for (let i = 0; i <= 64; i++) {
        const a = (i / 64) * Math.PI * 2;
        const p = project(Math.cos(a) * radius, y, Math.sin(a) * radius);
        if (i === 0) ctx.moveTo(p.sx, p.sy); else ctx.lineTo(p.sx, p.sy);
      }
      ctx.strokeStyle = `${colors.line}${alpha})`;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 5]);
      ctx.stroke();
      ctx.setLineDash([]);
    };

    let hoverIdx = -1;

    function draw() {
      ctx!.clearRect(0, 0, width, height);
      nodes.forEach((n, i) => { projected[i] = project(n.x, n.y, n.z); });

      ring(2.15, 0.6, 0.16);
      ring(1.05, -0.95, 0.12);

      // Edges
      edges.forEach((e) => {
        const a = projected[e.a], b = projected[e.b];
        const depth = (a.depth + b.depth) / 2;
        const alpha = 0.10 + 0.16 * (1 - (depth + 2.5) / 5);
        const highlight = hoverIdx === e.a || hoverIdx === e.b;
        ctx!.beginPath();
        ctx!.moveTo(a.sx, a.sy);
        ctx!.lineTo(b.sx, b.sy);
        ctx!.strokeStyle = highlight ? colors.gold : `${colors.line}${Math.max(0.06, alpha).toFixed(3)})`;
        ctx!.lineWidth = highlight ? 1.6 : 1;
        ctx!.stroke();
      });

      // Packets
      packets.forEach((p) => {
        const e = edges[p.edge];
        const a = projected[e.a], b = projected[e.b];
        const t = p.dir === 1 ? p.t : 1 - p.t;
        const x = a.sx + (b.sx - a.sx) * t;
        const y = a.sy + (b.sy - a.sy) * t;
        const sc = a.scale + (b.scale - a.scale) * t;
        ctx!.beginPath();
        ctx!.arc(x, y, (p.kind === 'payment' ? 1.6 : 2.3) * sc, 0, Math.PI * 2);
        const isInbound = nodes[e.a].kind === 'mfg';
        ctx!.fillStyle = p.kind === 'payment' ? colors.slate : isInbound ? colors.gold : colors.green;
        ctx!.globalAlpha = 0.9;
        ctx!.fill();
        ctx!.globalAlpha = 1;
      });

      // Nodes, far to near
      const order = nodes.map((_, i) => i).sort((i, j) => projected[j].depth - projected[i].depth);
      order.forEach((i) => {
        const n = nodes[i];
        const p = projected[i];
        const base = n.kind === 'hub' ? 11 : n.kind === 'mfg' ? 6.5 : 4.2;
        const r = base * p.scale * (hoverIdx === i ? 1.35 : 1);
        const fade = 0.55 + 0.45 * (1 - (p.depth + 2.5) / 5);
        if (n.kind === 'hub') {
          const glow = ctx!.createRadialGradient(p.sx, p.sy, r * 0.5, p.sx, p.sy, r * 3.2);
          glow.addColorStop(0, colors.dark ? 'rgba(201,161,92,0.35)' : 'rgba(201,161,92,0.28)');
          glow.addColorStop(1, 'rgba(201,161,92,0)');
          ctx!.fillStyle = glow;
          ctx!.beginPath(); ctx!.arc(p.sx, p.sy, r * 3.2, 0, Math.PI * 2); ctx!.fill();
        }
        ctx!.globalAlpha = Math.min(1, Math.max(0.35, fade));
        ctx!.beginPath();
        ctx!.arc(p.sx, p.sy, r, 0, Math.PI * 2);
        if (n.kind === 'hub') {
          ctx!.fillStyle = colors.ink;
          ctx!.fill();
          ctx!.lineWidth = 2;
          ctx!.strokeStyle = colors.gold;
          ctx!.stroke();
        } else if (n.kind === 'mfg') {
          ctx!.fillStyle = colors.panel;
          ctx!.fill();
          ctx!.lineWidth = 2;
          ctx!.strokeStyle = colors.gold;
          ctx!.stroke();
        } else {
          ctx!.fillStyle = hoverIdx === i ? colors.green : colors.ink;
          ctx!.fill();
        }
        ctx!.globalAlpha = 1;
      });

      // Hub label (tiers are explained by the legend and hover tooltips)
      ctx!.font = '500 10px "IBM Plex Mono", monospace';
      ctx!.fillStyle = colors.soft;
      ctx!.textAlign = 'center';
      const hub = projected[0];
      ctx!.fillText('DISTRIBUTOR', hub.sx, hub.sy + 28 * hub.scale);
    }

    let running = false;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!dragging) yaw += dt * 0.09;
      yawOffset += (targetYawOffset + dragYaw - yawOffset) * Math.min(1, dt * 4);
      pitchOffset += (targetPitchOffset - pitchOffset) * Math.min(1, dt * 4);
      packets.forEach((p) => {
        p.t += p.speed * dt;
        if (p.t > 1) {
          p.t = 0;
          p.edge = Math.floor(Math.random() * edges.length);
        }
      });
      draw();
      raf = requestAnimationFrame(tick);
    };
    const start = () => {
      if (running || reduced) return;
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(tick);
    };
    const stop = () => {
      running = false;
      cancelAnimationFrame(raf);
    };

    draw();
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => (en.isIntersecting && !document.hidden ? start() : stop()));
    });
    io.observe(wrap);
    const onVis = () => (document.hidden ? stop() : start());
    document.addEventListener('visibilitychange', onVis);

    const pick = (mx: number, my: number) => {
      let best = -1, bestD = 14;
      projected.forEach((p, i) => {
        const d = Math.hypot(p.sx - mx, p.sy - my);
        if (d < bestD) { bestD = d; best = i; }
      });
      return best;
    };

    const onPointerMove = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      const mx = e.clientX - r.left, my = e.clientY - r.top;
      if (dragging) {
        dragYaw += (e.clientX - lastX) * 0.008;
        targetPitchOffset = Math.max(-0.25, Math.min(0.3, targetPitchOffset + (e.clientY - lastY) * 0.004));
        lastX = e.clientX; lastY = e.clientY;
      } else if (e.pointerType === 'mouse') {
        targetYawOffset = (mx / r.width - 0.5) * 0.5;
        targetPitchOffset = (my / r.height - 0.5) * 0.18;
      }
      const idx = pick(mx, my);
      if (idx !== hoverIdx) {
        hoverIdx = idx;
        canvas.style.cursor = idx >= 0 ? 'pointer' : dragging ? 'grabbing' : 'grab';
        if (!running) draw();
      }
      setHover(idx >= 0 ? { name: nodes[idx].name, kind: nodes[idx].kind, x: projected[idx].sx, y: projected[idx].sy } : null);
    };
    const onPointerDown = (e: PointerEvent) => {
      dragging = true; lastX = e.clientX; lastY = e.clientY;
      canvas.setPointerCapture(e.pointerId);
      canvas.style.cursor = 'grabbing';
    };
    const onPointerUp = (e: PointerEvent) => {
      dragging = false;
      try { canvas.releasePointerCapture(e.pointerId); } catch { /* already released */ }
      canvas.style.cursor = 'grab';
    };
    const onLeave = () => {
      targetYawOffset = 0; targetPitchOffset = 0; hoverIdx = -1; setHover(null);
      if (!running) draw();
    };
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointerleave', onLeave);

    return () => {
      stop();
      io.disconnect();
      ro.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('channelpro-theme', onTheme);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointerleave', onLeave);
    };
  }, []);

  return (
    <div ref={wrapRef} className={`relative w-full h-full select-none ${className}`}>
      <canvas
        ref={canvasRef}
        className="block touch-pan-y"
        style={{ cursor: 'grab' }}
        role="img"
        aria-label="3D diagram: three manufacturers supply your distribution hub, which serves sixteen retailers; goods flow outward and payments flow back."
      />
      {hover && (
        <div
          className="pointer-events-none absolute -translate-x-1/2 -translate-y-full px-2 py-1 rounded-sm mono text-[10.5px] whitespace-nowrap border shadow-sm"
          style={{ left: hover.x, top: hover.y - 10, background: 'var(--panel)', borderColor: 'var(--line)', color: 'var(--ink)' }}
        >
          <span style={{ color: hover.kind === 'mfg' ? '#C9A15C' : hover.kind === 'hub' ? 'var(--ink-soft)' : 'var(--green)' }}>
            {hover.kind === 'mfg' ? 'MANUFACTURER' : hover.kind === 'hub' ? 'DISTRIBUTOR' : 'RETAILER'}
          </span>{' '}
          {hover.name}
        </div>
      )}
    </div>
  );
};
