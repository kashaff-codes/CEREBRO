import React, { useEffect, useRef } from 'react';

/**
 * A redacted file that declassifies under the cursor.
 *
 * The text is real and readable underneath (screen readers get all of it); a
 * canvas laid over it paints redaction bars exactly over the marked phrases.
 * Moving the cursor dissolves the ink with soft, fading blobs, so the bars
 * melt away and slowly close again behind it. Before anyone touches it, a slow
 * sweep shows that it can be done. Under reduced motion the bars are drawn
 * once and stay; the content is the result CEREBRO actually returns for this
 * claim (Appendix E of the report).
 */
const R = ({ children }: { children: React.ReactNode }) => (
  <span data-redact className="text-slate-100">
    {children}
  </span>
);

export const RedactedDossier: React.FC = () => {
  const box = useRef<HTMLDivElement>(null);
  const cvs = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const host = box.current;
    const canvas = cvs.current;
    if (!host || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let w = 0, h = 0, dpr = 1;
    let bars: { x: number; y: number; w: number; h: number }[] = [];
    const measure = () => {
      const r = host.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = r.width;
      h = r.height;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      bars = [];
      host.querySelectorAll('[data-redact]').forEach((el) => {
        for (const q of Array.from(el.getClientRects()))
          bars.push({ x: q.left - r.left - 3, y: q.top - r.top + 1, w: q.width + 6, h: q.height - 2 });
      });
    };

    type Blob = { x: number; y: number; r: number; life: number };
    const blobs: Blob[] = [];
    let last: { x: number; y: number } | null = null;
    let touched = false;
    const add = (x: number, y: number, rad = 46) => {
      if (last) {
        const dx = x - last.x, dy = y - last.y;
        const steps = Math.min(10, Math.ceil(Math.hypot(dx, dy) / 14));
        for (let i = 1; i <= steps; i++)
          blobs.push({ x: last.x + (dx * i) / steps, y: last.y + (dy * i) / steps, r: rad, life: 1 });
      } else blobs.push({ x, y, r: rad, life: 1 });
      last = { x, y };
      if (blobs.length > 500) blobs.splice(0, blobs.length - 500);
    };

    const draw = () => {
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, w, h);
      for (const b of bars) {
        ctx.fillStyle = '#050506';
        ctx.fillRect(b.x, b.y, b.w, b.h);
        // a faint brass edge, like ink that has not quite dried
        ctx.fillStyle = 'rgba(201,164,92,0.14)';
        ctx.fillRect(b.x, b.y + b.h - 1.5, b.w, 1.5);
      }
      ctx.globalCompositeOperation = 'destination-out';
      for (const b of blobs) {
        const rad = b.r * (0.5 + b.life * 0.5);
        const g = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, rad);
        g.addColorStop(0, `rgba(0,0,0,${b.life})`);
        g.addColorStop(0.55, `rgba(0,0,0,${0.7 * b.life})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(b.x, b.y, rad, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
    };

    const onMove = (e: PointerEvent) => {
      const r = host.getBoundingClientRect();
      touched = true;
      add(e.clientX - r.left, e.clientY - r.top);
    };
    const onLeave = () => (last = null);
    const onResize = () => {
      measure();
      draw();
    };
    host.addEventListener('pointermove', onMove);
    host.addEventListener('pointerleave', onLeave);
    window.addEventListener('resize', onResize);

    measure();
    draw();
    document.fonts?.ready.then(onResize);

    let raf = 0, t = 0;
    if (!reduce) {
      const step = () => {
        t += 0.01;
        if (!touched) add(w * (0.5 + Math.sin(t) * 0.38), h * (0.55 + Math.sin(t * 2) * 0.25), 40);
        for (const b of blobs) b.life -= 0.009;
        while (blobs.length && blobs[0].life <= 0) blobs.shift();
        draw();
        raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    }
    return () => {
      cancelAnimationFrame(raf);
      host.removeEventListener('pointermove', onMove);
      host.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  return (
    <figure className="panel relative max-w-[460px] p-8 animate-rise">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
        <p className="label-caps">File 07 · claim under review</p>
        <p className="file-no">Classified until checked</p>
      </div>
      <p className="mt-5 font-display text-[28px] leading-tight text-slate-100">
        “Drinking bleach cures COVID-19.”
      </p>
      <div ref={box} className="relative mt-6 cursor-crosshair">
        <p className="text-[15px] leading-[2.05] text-slate-300">
          Verdict: <R>Refuted</R>, with confidence <R>0.65</R>. The claim was split into checkable parts and
          searched against published sources. The primary source is the <R>U.S. Food and Drug Administration</R>,
          which warns that drinking chlorine dioxide products <R>is dangerous and does not cure COVID-19</R>.
          Nothing credible supports it, and every source is <R>linked in the PDF report</R>.
        </p>
        <canvas
          ref={cvs}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full"
        />
      </div>
      <figcaption className="mt-6 flex items-center gap-3">
        <span className="h-px w-8 bg-brass-700" />
        <span className="file-no">Move across the file to declassify it</span>
      </figcaption>
    </figure>
  );
};
