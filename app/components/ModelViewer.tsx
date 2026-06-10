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

  return (
    <div className={`relative w-full h-full select-none ${className}`} ref={containerRef}>
      {/* 3D Canvas */}
      <canvas ref={canvasRef} className="w-full h-full block touch-none" />

      {/* Floating Action Controls */}
      <div className="absolute bottom-6 left-1/2 -translate-x-1/2 flex flex-col items-center gap-3.5 z-20 pointer-events-auto bg-zinc-950/85 backdrop-blur-md border border-zinc-800 p-4 px-6 rounded-2xl shadow-2xl transition-all">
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
        </div>
      </div>
    </div>
  );
}
