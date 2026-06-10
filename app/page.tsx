'use client';

import React from "react";
import dynamic from "next/dynamic";

// Dynamically import the ModelViewer component with SSR disabled
// to prevent WebGL/document/window errors during server-side rendering.
const ModelViewer = dynamic(() => import("./components/ModelViewer"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full flex flex-col items-center justify-center bg-zinc-950 rounded-2xl border border-zinc-800">
      <div className="w-12 h-12 rounded-full border-t-2 border-indigo-500 animate-spin mb-3" />
      <span className="text-zinc-500 text-sm">Initializing canvas...</span>
    </div>
  ),
});

export default function Home() {
  return (
    <div className="min-h-screen bg-black text-zinc-100 flex flex-col font-sans select-none overflow-x-hidden">
      {/* Decorative background glow */}
      <div className="absolute top-0 left-1/4 w-[500px] h-[500px] bg-indigo-500/10 rounded-full blur-[120px] pointer-events-none" />
      <div className="absolute bottom-0 right-1/4 w-[600px] h-[600px] bg-pink-500/5 rounded-full blur-[150px] pointer-events-none" />

      {/* Header */}
      <header className="w-full max-w-7xl mx-auto px-6 py-6 flex justify-between items-center z-10 border-b border-zinc-900">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-indigo-600 to-pink-500 flex items-center justify-center font-bold text-white shadow-md shadow-indigo-500/20">
            3D
          </div>
          <span className="font-semibold text-lg tracking-tight bg-gradient-to-r from-zinc-100 to-zinc-400 bg-clip-text text-transparent">
            AetherViewer
          </span>
        </div>
        <div className="flex items-center gap-4">
          <a
            href="https://threejs.org/"
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs font-medium text-zinc-400 hover:text-zinc-100 transition-colors px-3 py-1.5 rounded-full bg-zinc-900 border border-zinc-800"
          >
            Three.js Docs
          </a>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-6 py-8 md:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 md:gap-12 items-center z-10">
        
        {/* Info Column */}
        <section className="lg:col-span-5 flex flex-col gap-6 md:pr-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/20 w-fit">
            <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-pulse" />
            <span className="text-[10px] font-semibold tracking-wider text-indigo-300 uppercase">
              React 19 & Next.js 16
            </span>
          </div>

          <div className="flex flex-col gap-3">
            <h1 className="text-4xl md:text-5xl font-bold tracking-tight bg-gradient-to-b from-white via-zinc-100 to-zinc-400 bg-clip-text text-transparent leading-[1.15]">
              Decoupled <br />Vanilla Three.js
            </h1>
            <p className="text-zinc-400 text-base md:text-lg leading-relaxed max-w-lg">
              This sandbox houses a fully-optimized 3D GLTF asset viewer. By utilizing React <code className="text-indigo-400 bg-indigo-950/40 px-1 rounded">useRef</code> hooks directly, the application completely bypasses React-Three-Fiber, avoiding extra package overhead and enabling direct WebGL context control.
            </p>
          </div>

          {/* Feature highlights */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-2">
            <div className="p-4 rounded-xl bg-zinc-900/40 border border-zinc-800 backdrop-blur-sm">
              <div className="text-indigo-400 font-medium text-sm mb-1">Direct DOM Pipeline</div>
              <p className="text-zinc-500 text-xs leading-normal">
                Directly registers a native WebGLRenderer context onto canvas refs, keeping render loop outside React state cycles.
              </p>
            </div>
            <div className="p-4 rounded-xl bg-zinc-900/40 border border-zinc-800 backdrop-blur-sm">
              <div className="text-indigo-400 font-medium text-sm mb-1">Dynamic Autocenter</div>
              <p className="text-zinc-500 text-xs leading-normal">
                Parses the GLTF model size metrics on load to automatically translate, scale, and adjust perspective clipping planes.
              </p>
            </div>
            <div className="p-4 rounded-xl bg-zinc-900/40 border border-zinc-800 backdrop-blur-sm">
              <div className="text-indigo-400 font-medium text-sm mb-1">Memory Leak Protection</div>
              <p className="text-zinc-500 text-xs leading-normal">
                Releases memory upon unmount by disposing of geoms, materials, textures, controls, and active animation frame IDs.
              </p>
            </div>
            <div className="p-4 rounded-xl bg-zinc-900/40 border border-zinc-800 backdrop-blur-sm">
              <div className="text-indigo-400 font-medium text-sm mb-1">Orbit controls</div>
              <p className="text-zinc-500 text-xs leading-normal">
                Implements smooth damping inertia rotation, drag limits, and custom auto-rotation behavior on initialization.
              </p>
            </div>
          </div>
        </section>

        {/* 3D Canvas Column */}
        <section className="lg:col-span-7 w-full h-[500px] md:h-[620px] rounded-3xl border border-zinc-800/80 bg-gradient-to-b from-zinc-900/20 to-zinc-950/80 shadow-[0_20px_50px_rgba(0,0,0,0.8)] overflow-hidden relative">
          <ModelViewer />
        </section>
      </main>

      {/* Footer */}
      <footer className="w-full border-t border-zinc-900 py-6 text-center text-xs text-zinc-600 mt-auto">
        <p>© 2026 AetherViewer. Powered by WebGL & Three.js examples.</p>
      </footer>
    </div>
  );
}

