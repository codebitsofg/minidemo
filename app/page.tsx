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
    <div className="w-screen h-screen overflow-hidden bg-white">
      <ModelViewer />
    </div>
  );
}

