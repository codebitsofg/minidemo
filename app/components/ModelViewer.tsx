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

  return (
    <div className={`relative w-full h-full select-none ${className}`} ref={containerRef}>
      {/* 3D Canvas */}
      <canvas ref={canvasRef} className="w-full h-full block touch-none" />

      {/* Loading Overlay */}
      {isLoading && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/60 backdrop-blur-md transition-opacity duration-300">
          <div className="relative flex items-center justify-center w-24 h-24 mb-4">
            <div className="absolute inset-0 rounded-full border-t-2 border-r-2 border-indigo-500 animate-spin" />
            <div className="absolute inset-2 rounded-full border-b-2 border-l-2 border-pink-500 animate-spin duration-1000" />
            <span className="text-sm font-semibold text-zinc-100">{loadingProgress}%</span>
          </div>
          <p className="text-zinc-400 text-sm tracking-wider uppercase animate-pulse">
            Assembling 3D Universe...
          </p>
        </div>
      )}

      {/* Error Overlay */}
      {hasError && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/80 backdrop-blur-md text-center px-6">
          <div className="w-16 h-16 rounded-full bg-red-500/10 border border-red-500/30 flex items-center justify-center text-red-500 text-2xl mb-4">
            ⚠️
          </div>
          <h3 className="text-lg font-semibold text-zinc-100 mb-2">Failed to Load Model</h3>
          <p className="text-sm text-zinc-400 max-w-sm mb-4">
            Ensure `/public/model/scene.gltf` and its associated files exist and are accessible.
          </p>
        </div>
      )}

      {/* Interactive Controls Overlay */}
      {!isLoading && !hasError && (
        <div className="absolute bottom-4 left-4 right-4 md:left-auto md:right-4 md:w-80 p-4 rounded-2xl bg-zinc-950/40 border border-white/10 backdrop-blur-lg flex flex-col gap-3 transition-all">
          <div className="flex items-center justify-between pb-2 border-b border-white/5">
            <span className="text-xs font-bold text-zinc-400 uppercase tracking-wider">3D Controller</span>
            <div className="flex gap-1">
              <span className="w-2 h-2 rounded-full bg-indigo-500 animate-pulse" />
              <span className="w-2 h-2 rounded-full bg-pink-500 animate-pulse delay-75" />
            </div>
          </div>

          {/* Toggle Switches */}
          <div className="flex justify-between items-center text-sm">
            <span className="text-zinc-300">Wireframe Mode</span>
            <button
              onClick={() => setIsWireframe(!isWireframe)}
              className={`w-10 h-5 rounded-full p-0.5 transition-colors duration-200 focus:outline-none ${isWireframe ? 'bg-indigo-600' : 'bg-zinc-700'
                }`}
            >
              <div
                className={`w-4 h-4 rounded-full bg-white shadow-md transform transition-transform duration-200 ${isWireframe ? 'translate-x-5' : 'translate-x-0'
                  }`}
              />
            </button>
          </div>

          {/* Color Presets */}
          <div className="flex flex-col gap-1.5 mt-1">
            <span className="text-xs text-zinc-400">Lighting Mood</span>
            <div className="grid grid-cols-4 gap-2">
              {[
                { id: 'default', label: 'Default' },
                { id: 'warm', label: 'Warm' },
                { id: 'cool', label: 'Cool' },
                { id: 'neon', label: 'Neon' },
              ].map((color) => (
                <button
                  key={color.id}
                  onClick={() => setSelectedColor(color.id)}
                  className={`py-1 text-[10px] rounded-md font-medium text-center transition-all ${selectedColor === color.id
                      ? 'bg-indigo-600 text-white shadow-lg border border-indigo-500'
                      : 'bg-zinc-900/60 text-zinc-400 hover:bg-zinc-800/80 border border-zinc-800'
                    }`}
                >
                  {color.label}
                </button>
              ))}
            </div>
          </div>

          {/* Interaction Guide */}
          <div className="text-[10px] text-zinc-500 mt-1 flex justify-between">
            <span>🖱️ Drag to rotate</span>
            <span>scroll to zoom</span>
            <span>Right-click to pan</span>
          </div>
        </div>
      )}
    </div>
  );
}
