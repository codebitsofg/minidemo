'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ThreeScene } from './ThreeScene';

interface ModelViewerProps {
  className?: string;
}

export default function ModelViewer({ className = '' }: ModelViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [loadingProgress, setLoadingProgress] = useState<number>(0);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [hasError, setHasError] = useState<boolean>(false);

  // React-driven control states
  const [isWireframe, setIsWireframe] = useState<boolean>(false);
  const [selectedColor, setSelectedColor] = useState<string>('default');
  const [speed, setSpeed] = useState<number>(24); // in seconds
  const [isOfferActive, setIsOfferActive] = useState<boolean>(false);

  // Ref to hold the ThreeScene class instance
  const sceneInstanceRef = useRef<ThreeScene | null>(null);

  // Initialize ThreeScene class
  useEffect(() => {
    if (!containerRef.current || !canvasRef.current) return;

    const sceneInstance = new ThreeScene(
      containerRef.current,
      canvasRef.current,
      (progress) => {
        if (progress >= 0) {
          setLoadingProgress(progress);
        } else {
          // Increment pseudo-progress if total size is unknown
          setLoadingProgress((prev) => Math.min(prev + 5, 95));
        }
      },
      () => {
        setIsLoading(false);
      },
      (error) => {
        console.error('Three.js scene error:', error);
        setHasError(true);
        setIsLoading(false);
      }
    );

    sceneInstanceRef.current = sceneInstance;

    // Apply the initial states
    sceneInstance.setWireframe(isWireframe);
    sceneInstance.setLightingMood(selectedColor);
    sceneInstance.setDrawLinesDuration(speed * 1000);

    // Clean up Three.js WebGL context on unmount
    return () => {
      if (sceneInstanceRef.current) {
        sceneInstanceRef.current.dispose();
        sceneInstanceRef.current = null;
      }
    };
  }, []);

  // Update Three.js instance when isWireframe changes
  useEffect(() => {
    if (sceneInstanceRef.current) {
      sceneInstanceRef.current.setWireframe(isWireframe);
    }
  }, [isWireframe]);

  // Update Three.js instance when selectedColor (lighting mood) changes
  useEffect(() => {
    if (sceneInstanceRef.current) {
      sceneInstanceRef.current.setLightingMood(selectedColor);
    }
  }, [selectedColor]);

  // Update Three.js instance when speed changes
  useEffect(() => {
    if (sceneInstanceRef.current) {
      sceneInstanceRef.current.setDrawLinesDuration(speed * 1000);
    }
  }, [speed]);

  const handleStartScan = () => {
    if (sceneInstanceRef.current) {
      sceneInstanceRef.current.triggerScan();
    }
  };

  const handleStartDrawLines = () => {
    if (sceneInstanceRef.current) {
      sceneInstanceRef.current.triggerDrawLines();
    }
  };

  const handleToggleOffer = () => {
    const nextState = !isOfferActive;
    setIsOfferActive(nextState);
    if (sceneInstanceRef.current) {
      sceneInstanceRef.current.toggleOffer(nextState);
    }
  };

  return (
    <div className={`relative w-screen h-screen overflow-hidden select-none ${className}`} ref={containerRef}>
      {/* 3D Canvas */}
      <canvas ref={canvasRef} className="w-full h-full block touch-none" />

      {/* Floating Action Controls - translated to the left when offer is active */}
      <div 
        className={`absolute bottom-6 flex flex-col items-center gap-3.5 z-20 pointer-events-auto bg-zinc-950/85 backdrop-blur-md border border-zinc-800 p-4 px-6 rounded-2xl shadow-2xl transition-all duration-500 ease-out ${
          isOfferActive ? 'left-[30%] -translate-x-1/2' : 'left-1/2 -translate-x-1/2'
        }`}
      >
        {/* Speed Slider */}
        <div className="flex items-center gap-4 w-full justify-between">
          <label htmlFor="speed-slider" className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 select-none whitespace-nowrap">
            Draw Speed: {speed}s
          </label>
          <input
            id="speed-slider"
            type="range"
            min="2"
            max="40"
            value={speed}
            onChange={(e) => setSpeed(Number(e.target.value))}
            className="w-36 h-1 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-cyan-500 hover:accent-cyan-400 transition-colors"
          />
        </div>

        {/* Action Buttons */}
        <div className="flex gap-4">
          <button
            onClick={handleStartScan}
            className="px-6 py-2 rounded-full bg-zinc-900 hover:bg-zinc-800 active:scale-95 border border-zinc-700 text-zinc-100 font-semibold text-xs tracking-wider transition-all shadow-md hover:shadow-cyan-500/10 hover:border-cyan-500/30"
          >
            START SCAN
          </button>
          <button
            onClick={handleStartDrawLines}
            className="px-6 py-2 rounded-full bg-zinc-900 hover:bg-zinc-800 active:scale-95 border border-zinc-700 text-zinc-100 font-semibold text-xs tracking-wider transition-all shadow-md hover:shadow-fuchsia-500/10 hover:border-fuchsia-500/30"
          >
            START DRAW LINES
          </button>
          <button
            onClick={handleToggleOffer}
            className={`px-6 py-2 rounded-full font-semibold text-xs tracking-wider transition-all shadow-md active:scale-95 border ${
              isOfferActive
                ? 'bg-emerald-600 hover:bg-emerald-500 border-emerald-400 text-white shadow-emerald-500/20'
                : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-700 text-zinc-100 hover:shadow-emerald-500/10 hover:border-emerald-500/30'
            }`}
          >
            {isOfferActive ? 'HIDE OFFER' : 'SHOW OFFER'}
          </button>
        </div>
      </div>

      {/* Right Side Sliding Offer Menu */}
      <div 
        className={`fixed right-0 top-0 h-full w-[420px] bg-zinc-950/90 backdrop-blur-xl border-l border-zinc-800/80 p-8 shadow-2xl transition-all duration-500 ease-out z-30 flex flex-col justify-between ${
          isOfferActive ? 'translate-x-0 opacity-100' : 'translate-x-full opacity-0 pointer-events-none'
        }`}
      >
        <div className="flex flex-col gap-6 mt-8">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/25 px-2.5 py-1 rounded-full uppercase tracking-wider">
              Exclusive Offer
            </span>
            <span className="text-xs text-zinc-500">ID: #993-BRK</span>
          </div>

          <div className="flex flex-col gap-1.5">
            <h2 className="text-2xl font-bold text-white tracking-tight">Industrial Bracket V2</h2>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Milled from high-tensile aircraft-grade aluminum, optimized for heavy-load industrial machinery operations with corrosion-resistant treatment.
            </p>
          </div>

          <hr className="border-zinc-800" />

          {/* Pricing */}
          <div className="flex flex-col gap-1">
            <span className="text-xs text-zinc-500 uppercase font-bold tracking-wider">Starting Price</span>
            <div className="flex items-baseline gap-2.5">
              <span className="text-3xl font-extrabold text-white">$1,249.00</span>
              <span className="text-xs text-emerald-400 font-semibold bg-emerald-400/5 px-2 py-0.5 rounded">-15% Bulk Disc.</span>
            </div>
            <span className="text-[10px] text-zinc-500 mt-1">Est. delivery: 3-5 business days. Ships worldwide.</span>
          </div>

          <hr className="border-zinc-800" />

          {/* Specs List */}
          <div className="flex flex-col gap-3">
            <span className="text-xs text-zinc-400 font-bold uppercase tracking-wider">Product Specifications</span>
            <ul className="flex flex-col gap-2">
              {[
                { label: 'Tensile Strength', value: '450 MPa' },
                { label: 'Material Grade', value: 'Al-7075-T6' },
                { label: 'Finish', value: 'Anodized Black matte' },
                { label: 'Weight', value: '1.45 kg' }
              ].map((spec, index) => (
                <li key={index} className="flex justify-between items-center text-xs bg-zinc-900/40 p-2 px-3 rounded-lg border border-zinc-800/40">
                  <span className="text-zinc-500">{spec.label}</span>
                  <span className="text-zinc-300 font-semibold">{spec.value}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* CTA Buttons */}
        <div className="flex flex-col gap-3 mb-4">
          <button 
            onClick={() => alert('Callback Request Sent! Our engineers will contact you shortly.')}
            className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.98] text-zinc-950 font-bold text-xs uppercase tracking-wider transition-all shadow-lg shadow-emerald-500/20"
          >
            Request Callback
          </button>
          <button 
            onClick={() => alert('Downloading Technical Drawings & 3D CAD File...')}
            className="w-full py-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 active:scale-[0.98] border border-zinc-800 hover:border-zinc-700 text-zinc-200 font-bold text-xs uppercase tracking-wider transition-all"
          >
            Download 3D CAD Specs
          </button>
        </div>
      </div>
    </div>
  );
}
