"use client";

import { useState, useEffect, useRef } from "react";
import {
  setDeviceTierOverride,
  useDeviceTier,
  type DeviceTier,
} from "@/app/hooks/useDeviceTier";

function DeviceDebugMenuInner() {
  const [isOpen, setIsOpen] = useState(false);
  const tier = useDeviceTier();
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleSelect = (selectedTier: DeviceTier | null) => {
    setDeviceTierOverride(selectedTier);
    setIsOpen(false);
  };

  return (
    <div className="pointer-events-auto flex items-center justify-center py-1">
      <div className="relative" ref={menuRef}>
        <button
          onClick={() => setIsOpen((open) => !open)}
          className="anim-header-item flex items-center gap-2 text-white/50 hover:text-white/80 transition-colors text-[10px] md:text-xs font-mono tracking-widest uppercase bg-black/40 hover:bg-black/60 px-3 py-1.5 rounded-full border border-white/10 backdrop-blur-md cursor-pointer"
          title="Debug Menu"
        >
          <svg
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M12 3v18M3 12h18" />
          </svg>
          Dev
        </button>

        {isOpen && (
          <div className="absolute top-full mt-2 left-1/2 -translate-x-1/2 w-48 bg-[#0a0a0a] border border-white/10 rounded-xl overflow-hidden shadow-2xl backdrop-blur-xl z-50">
            <div className="px-3 py-2 border-b border-white/5 text-[10px] text-white/40 uppercase font-mono tracking-wider">
              Debug Controls
            </div>
            <div className="p-1 flex flex-col">
              <button
                onClick={() => handleSelect("high")}
                className={`text-left px-3 py-2 text-xs font-mono rounded-lg transition-colors ${
                  tier === "high"
                    ? "bg-white/10 text-white"
                    : "text-white/60 hover:bg-white/5 hover:text-white"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span>Strong Device</span>
                  {tier === "high" && (
                    <div className="w-1.5 h-1.5 rounded-full bg-green-400" />
                  )}
                </div>
              </button>
              <button
                onClick={() => handleSelect("low")}
                className={`text-left px-3 py-2 text-xs font-mono rounded-lg transition-colors ${
                  tier === "low"
                    ? "bg-white/10 text-white"
                    : "text-white/60 hover:bg-white/5 hover:text-white"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span>Weak Device</span>
                  {tier === "low" && (
                    <div className="w-1.5 h-1.5 rounded-full bg-green-400" />
                  )}
                </div>
              </button>
              <button
                onClick={() => handleSelect(null)}
                className="text-left px-3 py-2 text-xs font-mono text-white/60 hover:bg-white/5 hover:text-white rounded-lg transition-colors mt-1 border-t border-white/5"
              >
                Reset to Auto
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function DeviceDebugMenu() {
  if (process.env.NODE_ENV !== "development") return null;
  return <DeviceDebugMenuInner />;
}
