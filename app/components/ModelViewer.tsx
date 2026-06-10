'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ThreeScene } from './ThreeScene';

interface ModelViewerProps {
  className?: string;
}

const SLATE = '#2e4a6b';
const SLATE_DARK = '#243d5a';
const SLATE_LIGHT = '#3d5e82';
const PAGE_BG = '#d8dde6';

export default function ModelViewer({ className = '' }: ModelViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [loadingProgress, setLoadingProgress] = useState<number>(0);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [hasError, setHasError] = useState<boolean>(false);

  const [isWireframe, setIsWireframe] = useState<boolean>(false);
  const [selectedColor, setSelectedColor] = useState<string>('default');
  const [speed, setSpeed] = useState<number>(24);
  const [isOfferActive, setIsOfferActive] = useState<boolean>(false);

  const sceneInstanceRef = useRef<ThreeScene | null>(null);

  useEffect(() => {
    if (!containerRef.current || !canvasRef.current) return;

    const sceneInstance = new ThreeScene(
      containerRef.current,
      canvasRef.current,
      (progress) => {
        if (progress >= 0) setLoadingProgress(progress);
        else setLoadingProgress((prev) => Math.min(prev + 5, 95));
      },
      () => setIsLoading(false),
      (error) => {
        console.error('Three.js scene error:', error);
        setHasError(true);
        setIsLoading(false);
      }
    );

    sceneInstanceRef.current = sceneInstance;
    sceneInstance.setWireframe(isWireframe);
    sceneInstance.setLightingMood(selectedColor);
    sceneInstance.setDrawLinesDuration(speed * 1000);
    sceneInstance.onGizmoClickCallback = () => {
      setIsOfferActive(false);
    };

    return () => {
      if (sceneInstanceRef.current) {
        sceneInstanceRef.current.dispose();
        sceneInstanceRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    sceneInstanceRef.current?.setWireframe(isWireframe);
  }, [isWireframe]);

  useEffect(() => {
    sceneInstanceRef.current?.setLightingMood(selectedColor);
  }, [selectedColor]);

  useEffect(() => {
    sceneInstanceRef.current?.setDrawLinesDuration(speed * 1000);
  }, [speed]);

  const handleStartScan = () => sceneInstanceRef.current?.triggerScan();
  const handleStartDrawLines = () => sceneInstanceRef.current?.triggerDrawLines();
  const handleToggleOffer = () => {
    const next = !isOfferActive;
    setIsOfferActive(next);
    sceneInstanceRef.current?.toggleOffer(next);
  };

  return (
    <div
      className={`relative w-screen h-screen overflow-hidden select-none ${className}`}
      style={{ background: PAGE_BG, fontFamily: "'Inter', 'Arial', sans-serif" }}
    >
      {/* 3D Canvas — fills the whole background */}
      <div ref={containerRef} className="absolute inset-0">
        <canvas ref={canvasRef} className="w-full h-full block touch-none" />
      </div>

      {/* ── Loading overlay ── */}
      {isLoading && (
        <div className="absolute inset-0 flex flex-col items-center justify-center z-50"
          style={{ background: PAGE_BG }}>
          <div
            className="w-12 h-12 rounded-full border-4 border-transparent animate-spin mb-4"
            style={{ borderTopColor: SLATE }}
          />
          <span className="text-xs font-bold uppercase tracking-widest" style={{ color: SLATE }}>
            Loading Model{loadingProgress > 0 ? ` ${loadingProgress}%` : '…'}
          </span>
        </div>
      )}

      {/* ── Error overlay ── */}
      {hasError && (
        <div className="absolute inset-0 flex items-center justify-center z-50" style={{ background: PAGE_BG }}>
          <span className="text-xs font-bold uppercase tracking-wider" style={{ color: SLATE }}>
            Failed to load model.
          </span>
        </div>
      )}

      {/* ── TOP-LEFT header badge ── */}
      <div
        className="absolute top-8 left-8 z-20 px-5 py-4"
        style={{ background: SLATE, clipPath: 'polygon(0 0, 100% 0, 100% 80%, 95% 100%, 0 100%)' }}
      >
        <p className="text-[11px] font-black uppercase tracking-widest text-white leading-tight">
          Our Solution<br />At a Glance
        </p>
      </div>

      {/* ── Viewcube Label (The WebGL 3D cube is rendered directly below this) ── */}
      <div className="absolute top-[102px] left-8 z-20 pointer-events-none select-none">
        <span className="text-[9px] font-black uppercase tracking-[0.18em]" style={{ color: SLATE }}>
          Viewcube
        </span>
      </div>

      {/* ── Offer slide-in panel (right side) ── */}
      <div
        className="fixed right-0 top-0 h-full w-[380px] shadow-2xl z-30 flex flex-col transition-transform duration-500 ease-out"
        style={{
          background: '#f0f3f7',
          borderLeft: `3px solid ${SLATE}`,
          transform: isOfferActive ? 'translateX(0)' : 'translateX(100%)',
        }}
      >
        {/* Panel header */}
        <div className="px-7 py-6" style={{ background: SLATE }}>
          <span className="text-[10px] font-black uppercase tracking-[0.2em] text-white/60">Angebot</span>
          <h2 className="text-lg font-black uppercase tracking-wider text-white mt-1">Industrial Bracket V2</h2>
          <span className="text-[10px] text-white/50 mt-0.5 block">ID: #993-BRK</span>
        </div>

        <div className="flex flex-col gap-5 px-7 py-6 flex-1 overflow-y-auto">
          {/* Price */}
          <div className="flex flex-col gap-1">
            <span className="text-[10px] font-black uppercase tracking-widest" style={{ color: SLATE }}>
              Starting Price
            </span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-3xl font-black" style={{ color: SLATE_DARK }}>$1,249.00</span>
              <span
                className="text-[10px] font-bold uppercase px-2 py-0.5 rounded"
                style={{ background: `${SLATE}22`, color: SLATE }}
              >
                −15% Bulk
              </span>
            </div>
            <span className="text-[10px] text-slate-400 mt-1">
              Est. delivery: 3–5 business days. Ships worldwide.
            </span>
          </div>

          <div style={{ height: 1, background: `${SLATE}22` }} />

          {/* Specs */}
          <div className="flex flex-col gap-3">
            <span className="text-[10px] font-black uppercase tracking-widest" style={{ color: SLATE }}>
              Product Specifications
            </span>
            <ul className="flex flex-col gap-1.5">
              {[
                { label: 'Tensile Strength', value: '450 MPa' },
                { label: 'Material Grade', value: 'Al-7075-T6' },
                { label: 'Finish', value: 'Anodized Black matte' },
                { label: 'Weight', value: '1.45 kg' },
              ].map((spec, i) => (
                <li
                  key={i}
                  className="flex justify-between items-center text-[11px] px-3 py-2 rounded"
                  style={{ background: `${SLATE}0f` }}
                >
                  <span className="text-slate-500">{spec.label}</span>
                  <span className="font-bold" style={{ color: SLATE_DARK }}>{spec.value}</span>
                </li>
              ))}
            </ul>
          </div>

          <div style={{ height: 1, background: `${SLATE}22` }} />

          {/* Draw speed */}
          <div className="flex flex-col gap-2">
            <div className="flex justify-between items-center">
              <span className="text-[10px] font-black uppercase tracking-widest" style={{ color: SLATE }}>
                Draw Speed
              </span>
              <span className="text-[10px] font-bold" style={{ color: SLATE }}>{speed}s</span>
            </div>
            <input
              type="range" min="2" max="40" value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
              className="w-full h-1 rounded-full appearance-none cursor-pointer"
              style={{ accentColor: SLATE, background: 'rgba(46, 74, 107, 0.15)' }}
            />
          </div>
        </div>

        {/* CTA buttons */}
        <div className="flex flex-col gap-2 px-7 py-6" style={{ borderTop: `1px solid ${SLATE}22` }}>
          <button
            onClick={() => alert('Callback request sent! Our engineers will contact you shortly.')}
            className="w-full py-3 rounded text-[11px] font-black uppercase tracking-widest text-white transition-all active:scale-[0.98]"
            style={{ background: SLATE }}
            onMouseEnter={(e) => (e.currentTarget.style.background = SLATE_LIGHT)}
            onMouseLeave={(e) => (e.currentTarget.style.background = SLATE)}
          >
            Request Callback
          </button>
          <button
            onClick={() => alert('Downloading 3D CAD specs…')}
            className="w-full py-3 rounded text-[11px] font-black uppercase tracking-widest transition-all active:scale-[0.98]"
            style={{ background: 'transparent', border: `2px solid ${SLATE}`, color: SLATE }}
            onMouseEnter={(e) => { e.currentTarget.style.background = `${SLATE}11`; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
          >
            Download 3D CAD Specs
          </button>
        </div>
      </div>

      {/* ── Bottom control bar ── */}
      <div
        className="absolute bottom-6 z-20 flex flex-col gap-3 px-6 py-4 rounded transition-all duration-500"
        style={{
          left: isOfferActive ? 'calc(50% - 190px)' : '50%',
          transform: 'translateX(-50%)',
          background: 'rgba(46,74,107,0.92)',
          backdropFilter: 'blur(12px)',
          border: `1px solid ${SLATE_LIGHT}`,
          minWidth: 340,
        }}
      >
        <div className="flex items-center justify-between gap-6">
          <label className="text-[9px] font-black uppercase tracking-widest text-white/50 whitespace-nowrap">
            Draw Speed: {speed}s
          </label>
          <input
            type="range" min="2" max="40" value={speed}
            onChange={(e) => setSpeed(Number(e.target.value))}
            className="flex-1 h-[2px] rounded-full appearance-none cursor-pointer"
            style={{ accentColor: '#7fa8cc', background: 'rgba(255, 255, 255, 0.2)' }}
          />
        </div>

        <div className="flex gap-2 justify-center">
          {[
            { label: 'Start Scan', fn: handleStartScan },
            { label: 'Draw Lines', fn: handleStartDrawLines },
          ].map(({ label, fn }) => (
            <button
              key={label}
              onClick={fn}
              className="px-5 py-2 rounded text-[10px] font-black uppercase tracking-widest text-white/80 transition-all active:scale-95"
              style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.12)' }}
              onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(255,255,255,0.14)')}
              onMouseLeave={(e) => (e.currentTarget.style.background = 'rgba(255,255,255,0.08)')}
            >
              {label}
            </button>
          ))}

          <button
            onClick={handleToggleOffer}
            className="px-5 py-2 rounded text-[10px] font-black uppercase tracking-widest text-white transition-all active:scale-95"
            style={{
              background: isOfferActive ? 'rgba(255,255,255,0.18)' : SLATE_LIGHT,
              border: `1px solid ${isOfferActive ? 'rgba(255,255,255,0.25)' : SLATE_LIGHT}`,
            }}
            onMouseEnter={(e) => (e.currentTarget.style.opacity = '0.85')}
            onMouseLeave={(e) => (e.currentTarget.style.opacity = '1')}
          >
            {isOfferActive ? '← Hide Offer' : 'Show Offer →'}
          </button>
        </div>
      </div>
    </div>
  );
}
