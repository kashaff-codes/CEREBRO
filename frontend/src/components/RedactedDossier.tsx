import React, { useEffect, useRef } from 'react';

/**
 * A redacted file that declassifies under the cursor.
 *
 * The text underneath is real and readable (screen readers get all of it); a
 * canvas over it paints a redaction bar on every marked phrase. Point at a bar
 * and the whole phrase wipes open, ink edge first, and stays open for a moment
 * after the cursor leaves. Before anyone touches the file it opens the phrases
 * one by one, so it is obvious what to do. When every phrase is open, a
 * DECLASSIFIED stamp lands. Under reduced motion the bars are drawn once.
 * The content is the result CEREBRO returns for this claim (Appendix E).
 */
const R = ({ children }: { children: React.ReactNode }) => (
  <span data-redact className="text-slate-100">
    {children}
  </span>
);

type Rect = { x: number; y: number; w: number; h: number };
type Group = { rects: Rect[]; p: number; until: number };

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

    let w = 0,
      h = 0;
    let groups: Group[] = [];
    const measure = () => {
      const r = host.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = r.width;
      h = r.height;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const old = groups;
      groups = Array.from(host.querySelectorAll('[data-redact]')).map((el, i) => ({
        rects: Array.from(el.getClientRects()).map((q) => ({
          x: q.left - r.left - 3,
          y: q.top - r.top + 1,
          w: q.width + 6,
          h: q.height - 2,
        })),
        p: old[i]?.p ?? 0,
        until: old[i]?.until ?? 0,
      }));
    };

    const FEATHER = 22;
    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      let open = 0;
      for (const g of groups) {
        open += g.p;
        for (const b of g.rects) {
          // the bar is wiped from the left; its leading edge is feathered like wet ink
          const cut = b.x + b.w * g.p;
          if (cut >= b.x + b.w) continue;
          const start = Math.max(b.x, cut);
          const grad = ctx.createLinearGradient(start, 0, start + FEATHER, 0);
          grad.addColorStop(0, g.p > 0 ? 'rgba(5,5,6,0)' : '#050506');
          grad.addColorStop(1, '#050506');
          ctx.fillStyle = grad;
          ctx.fillRect(start, b.y, b.x + b.w - start, b.h);
          const edge = start + (g.p > 0 ? FEATHER : 0);
          ctx.fillStyle = 'rgba(201,164,92,0.16)';
          ctx.fillRect(edge, b.y + b.h - 1.5, Math.max(0, b.x + b.w - edge), 1.5);
        }
      }
      // all phrases open: the stamp lands
      const all = groups.length ? open / groups.length : 0;
      if (all > 0.92) {
        ctx.save();
        ctx.translate(w - 92, h - 22);
        ctx.rotate(-0.12);
        ctx.globalAlpha = Math.min(1, (all - 0.92) / 0.08) * 0.9;
        ctx.strokeStyle = '#C9A45C';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(-78, -15, 156, 30);
        ctx.fillStyle = '#C9A45C';
        ctx.font = '600 13px ui-monospace, "JetBrains Mono", Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('DECLASSIFIED', 0, 1);
        ctx.restore();
      }
    };

    let touched = false;
    const onMove = (e: PointerEvent) => {
      const r = host.getBoundingClientRect();
      const x = e.clientX - r.left,
        y = e.clientY - r.top;
      const now = performance.now();
      touched = true;
      for (const g of groups)
        if (
          g.rects.some(
            (b) => x >= b.x - 14 && x <= b.x + b.w + 14 && y >= b.y - 10 && y <= b.y + b.h + 10,
          )
        )
          g.until = now + 2600;
    };
    const onResize = () => {
      measure();
      draw();
    };
    host.addEventListener('pointermove', onMove);
    window.addEventListener('resize', onResize);
    measure();
    draw();
    document.fonts?.ready.then(onResize);

    let raf = 0;
    if (!reduce) {
      let nextHint = performance.now() + 900;
      let hint = 0;
      const step = (now: number) => {
        if (!touched && now > nextHint && groups.length) {
          // guided demo: open the phrases one after another, then let them close
          groups[hint % groups.length].until = now + 2400;
          hint += 1;
          nextHint = now + (hint % groups.length === 0 ? 3600 : 650);
        }
        for (const g of groups) {
          const target = now < g.until ? 1 : 0;
          g.p += (target - g.p) * (target ? 0.09 : 0.06);
          if (Math.abs(target - g.p) < 0.002) g.p = target;
        }
        draw();
        raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    }
    return () => {
      cancelAnimationFrame(raf);
      host.removeEventListener('pointermove', onMove);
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
      <div ref={box} className="relative mt-6 cursor-pointer pb-10">
        <p className="text-[15px] leading-[2.05] text-slate-300">
          Verdict: <R>Refuted</R>, with confidence <R>0.65</R>. The claim was split into checkable
          parts and searched against published sources. The primary source is the{' '}
          <R>U.S. Food and Drug Administration</R>, which warns that drinking chlorine dioxide
          products <R>is dangerous and does not cure COVID-19</R>. Nothing credible supports it, and
          every source is <R>linked in the PDF report</R>.
        </p>
        <canvas
          ref={cvs}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full"
        />
      </div>
      <figcaption className="mt-2 flex items-center gap-3">
        <span className="h-px w-8 bg-brass-700" />
        <span className="file-no">Point at a black bar to declassify it</span>
      </figcaption>
    </figure>
  );
};
