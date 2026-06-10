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

      {/* Floating Action Buttons */}
      <div className="absolute bottom-6 left-1/2 -translate-x-1/2 flex gap-4 z-20 pointer-events-auto">
        <button
          onClick={handleStartScan}
          className="px-6 py-2.5 rounded-full bg-zinc-950 hover:bg-zinc-900 active:scale-95 border border-zinc-800 text-zinc-100 font-medium text-sm tracking-wide transition-all shadow-lg hover:shadow-cyan-500/20 hover:border-cyan-500/50"
        >
          Start Scan
        </button>
        <button
          onClick={handleStartDrawLines}
          className="px-6 py-2.5 rounded-full bg-zinc-950 hover:bg-zinc-900 active:scale-95 border border-zinc-800 text-zinc-100 font-medium text-sm tracking-wide transition-all shadow-lg hover:shadow-fuchsia-500/20 hover:border-fuchsia-500/50"
        >
          Start Draw Lines
        </button>
      </div>
    </div>
  );
}
