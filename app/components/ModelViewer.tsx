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
    </div>
  );
}
