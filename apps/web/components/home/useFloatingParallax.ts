'use client';

import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useEffect, useState, type RefObject } from 'react';

if (typeof window !== 'undefined') {
  gsap.registerPlugin(ScrollTrigger);
}

const PLANE_FACTORS = [1, 0.5, 0.25] as const;

export interface DriftSlotMeta {
  id: string;
  angle: number;
  drift: number;
  driftX: number;
  rotDelta: number;
  duration: number;
  delay?: number;
  progress: number;
}

export interface FloatingMotionEngineOptions {
  paused: boolean;
  isHero: boolean;
  scrollRangeY: number;
  maxOffsetX?: number;
  maxOffsetY?: number;
  slots: DriftSlotMeta[];
}

export function useFloatingParallax(
  sceneRef: RefObject<HTMLElement | null>,
  backgroundRef: RefObject<HTMLDivElement | null>,
  scrollLayerRef: RefObject<HTMLDivElement | null>,
  planeRefs: RefObject<(HTMLDivElement | null)[]>,
  driftRefs: RefObject<Record<string, HTMLDivElement | null>>,
  options: FloatingMotionEngineOptions,
) {
  const { paused, isHero, scrollRangeY, maxOffsetX = 95, maxOffsetY = 65, slots } = options;
  const [prefersReduced, setPrefersReduced] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncMotion = () => setPrefersReduced(motion.matches);
    syncMotion();
    motion.addEventListener('change', syncMotion);
    return () => motion.removeEventListener('change', syncMotion);
  }, []);

  useEffect(() => {
    const scene = sceneRef.current;
    const layer = backgroundRef.current;
    const scrollLayer = scrollLayerRef.current;
    if (!scene || !layer || !scrollLayer) return;

    const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const fine = window.matchMedia?.('(any-pointer: fine)');

    let x = 0;
    let y = 0;
    let tx = 0;
    let ty = 0;
    let raf = 0;
    let last = 0;
    let visible = true;
    let running = false;

    // 1) GSAP Context: Tier 4 Autonomous Floating + Tier 1 ScrollTrigger
    const floatTweens: gsap.core.Tween[] = [];
    const ctx = gsap.context(() => {
      // Autonomous floating per inner book element (x, y, rotation)
      for (const slot of slots) {
        const driftEl = driftRefs.current?.[slot.id];
        if (!driftEl) continue;

        const tween = gsap.fromTo(
          driftEl,
          {
            x: -slot.driftX * 0.5,
            y: -slot.drift * 0.5,
            rotation: slot.angle - slot.rotDelta * 0.45,
            force3D: true,
          },
          {
            x: slot.driftX * 0.65,
            y: slot.drift * 0.65,
            rotation: slot.angle + slot.rotDelta * 0.55,
            duration: slot.duration,
            ease: 'sine.inOut',
            repeat: -1,
            yoyo: true,
            force3D: true,
          },
        );
        tween.progress(slot.progress);
        floatTweens.push(tween);
      }

      // Scroll-driven background parallax on outer scroll-layer (y only)
      if (!motion?.matches && !paused && scrollRangeY > 0) {
        gsap.fromTo(
          scrollLayer,
          { y: isHero ? 0 : -scrollRangeY },
          {
            y: scrollRangeY,
            ease: 'none',
            force3D: true,
            scrollTrigger: {
              trigger: scene,
              start: isHero ? 'top top' : 'top bottom',
              end: 'bottom top',
              scrub: 0.55,
            },
          },
        );
      } else {
        gsap.set(scrollLayer, { y: 0 });
      }
    }, layer);

    // 2) Olivier Larose Mouse Parallax on Tier 2 Motion Planes (1 : 0.5 : 0.25)
    const paintPlanes = () => {
      const planes = planeRefs.current ?? [];
      planes.forEach((plane, index) => {
        if (!plane) return;
        const factor = PLANE_FACTORS[index] ?? 0.25;
        plane.style.transform = `translate3d(${(x * factor).toFixed(3)}px, ${(y * factor).toFixed(3)}px, 0)`;
      });
    };

    const stopRaf = () => {
      if (raf) window.cancelAnimationFrame(raf);
      raf = 0;
      last = 0;
    };

    const isFinePointer = () => (fine ? fine.matches : true);

    const tick = (now: number) => {
      raf = 0;
      if (!running || !isFinePointer()) return;
      const dt = last ? Math.min(now - last, 50) : 16.67;
      last = now;
      const alpha = 1 - Math.pow(0.92, dt / 16.67);
      x += (tx - x) * alpha;
      y += (ty - y) * alpha;

      if (Math.abs(tx - x) < 0.05 && Math.abs(ty - y) < 0.05) {
        x = tx;
        y = ty;
        paintPlanes();
        last = 0;
        return;
      }

      paintPlanes();
      raf = window.requestAnimationFrame(tick);
    };

    const scheduleRaf = () => {
      if (running && isFinePointer() && !raf) {
        raf = window.requestAnimationFrame(tick);
      }
    };

    const sync = () => {
      const reduced = Boolean(motion?.matches);
      running = visible && !document.hidden && !reduced && !paused;
      layer.dataset.running = String(running);

      if (running) {
        for (const tween of floatTweens) tween.play();
      } else {
        for (const tween of floatTweens) tween.pause();
        stopRaf();
        x = 0;
        y = 0;
        tx = 0;
        ty = 0;
        paintPlanes();
      }
    };

    const onMove = (e: PointerEvent) => {
      if (!running || !isFinePointer() || e.pointerType === 'touch') return;
      const rect = scene.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const clamp = (n: number) => Math.max(-1, Math.min(1, n));
      tx = clamp((2 * (e.clientX - rect.left)) / rect.width - 1) * maxOffsetX;
      ty = clamp((2 * (e.clientY - rect.top)) / rect.height - 1) * maxOffsetY;
      scheduleRaf();
    };

    const onLeave = () => {
      tx = 0;
      ty = 0;
      scheduleRaf();
    };

    scene.addEventListener('pointermove', onMove, { passive: true });
    scene.addEventListener('pointerleave', onLeave);
    document.addEventListener('visibilitychange', sync);
    motion?.addEventListener('change', sync);
    fine?.addEventListener('change', sync);

    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          visible = Boolean(entries[0]?.isIntersecting);
          sync();
        },
        { threshold: 0, rootMargin: '120px 0px' },
      );
      observer.observe(scene);
    }

    paintPlanes();
    sync();

    return () => {
      stopRaf();
      ctx.revert();
      observer?.disconnect();
      scene.removeEventListener('pointermove', onMove);
      scene.removeEventListener('pointerleave', onLeave);
      document.removeEventListener('visibilitychange', sync);
      motion?.removeEventListener('change', sync);
      fine?.removeEventListener('change', sync);
      delete layer.dataset.running;
    };
  }, [sceneRef, backgroundRef, scrollLayerRef, planeRefs, driftRefs, paused, isHero, scrollRangeY, maxOffsetX, maxOffsetY, slots]);

  return { prefersReduced };
}
