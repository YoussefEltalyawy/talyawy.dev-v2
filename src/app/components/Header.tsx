"use client";

import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { detectLowTierDevice } from "@/app/lib/deviceTier";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";

if (typeof window !== "undefined") {
  gsap.registerPlugin(ScrollTrigger);
}

export default function Header() {
  const [time, setTime] = useState<string>("");
  const [mounted, setMounted] = useState(false);
  const [isLowTier, setIsLowTier] = useState<boolean>(false);
  const headerRef = useRef<HTMLElement>(null);
  const logoRef = useRef<HTMLDivElement>(null);
  const timeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
    setIsLowTier(detectLowTierDevice());
    const updateTime = () => {
      const formatter = new Intl.DateTimeFormat("en-US", {
        timeZone: "Africa/Cairo",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      });
      setTime(formatter.format(new Date()));
    };

    updateTime();
    const intervalId = setInterval(updateTime, 1000);
    return () => clearInterval(intervalId);
  }, []);

  useGSAP(() => {
    // Header color change for services section
    gsap.to([logoRef.current, timeRef.current], {
      color: "#243323",
      duration: 0.4,
      ease: "power2.inOut",
      scrollTrigger: {
        trigger: "#services",
        start: "top 60%",
        end: "bottom 40%",
        toggleActions: "play reverse play reverse",
      },
    });
  });

  return (
    <header 
      ref={headerRef}
      className="anim-header opacity-0 fixed top-0 left-0 right-0 z-50 flex items-center justify-between p-6 md:p-8 pointer-events-none"
      style={!isLowTier ? { filter: "blur(10px)" } : undefined}
    >
      {/* Logo on the left */}
      <div 
        ref={logoRef}
        className="pointer-events-auto flex items-center overflow-hidden py-1 text-white"
      >
        <Link href="/" className="anim-header-item block opacity-90 hover:opacity-100 transition-opacity duration-200">
          <svg width="25" height="28" viewBox="0 0 25 28" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M0 7.98308H3.23307V0H10.1842V7.98308H14.4333V13.9052H10.1842V19.33C10.1842 20.1354 10.2996 20.7908 10.5306 21.2961C10.7615 21.7857 11.1849 22.0305 11.8007 22.0305C12.2164 22.0305 12.5705 21.9357 12.863 21.7462C13.1555 21.5567 13.3326 21.4303 13.3941 21.3672L15.7959 26.4839C15.6881 26.5787 15.3494 26.7524 14.7797 27.0051C14.2255 27.2578 13.5173 27.4867 12.6552 27.6921C11.793 27.8974 10.8308 28 9.76849 28C7.87483 28 6.31218 27.4552 5.08054 26.3655C3.84889 25.26 3.23307 23.5623 3.23307 21.2724V13.9052H0V7.98308Z" fill="currentColor"/>
            <path d="M20.797 28C19.6577 28 18.6724 27.5815 17.8411 26.7445C17.0251 25.8917 16.6171 24.881 16.6171 23.7124C16.6171 22.5121 17.0251 21.4935 17.8411 20.6565C18.6724 19.8037 19.6577 19.3773 20.797 19.3773C21.9671 19.3773 22.9601 19.8037 23.7761 20.6565C24.592 21.4935 25 22.5121 25 23.7124C25 24.881 24.592 25.8917 23.7761 26.7445C22.9601 27.5815 21.9671 28 20.797 28Z" fill="currentColor"/>
          </svg>
        </Link>
      </div>

      {/* Device Tier Indicator in the center */}
      <div className="pointer-events-auto flex items-center justify-center overflow-hidden py-1 hidden">
        <span 
          className="anim-header-item block text-white/50 text-[10px] md:text-xs font-mono tracking-widest select-none uppercase bg-black/20 px-3 py-1 rounded-full border border-white/10"
        >
          {mounted ? (isLowTier ? "Device: Weak (Image)" : "Device: Capable (Shader)") : "..."}
        </span>
      </div>

      {/* Time in Egypt on the right */}
      <div 
        ref={timeRef}
        className="pointer-events-auto flex items-center overflow-hidden py-1 text-white"
      >
        <span 
          className="anim-header-item block font-kh-teka text-base tracking-wider select-none"
          aria-live="polite"
        >
          {mounted ? time : "00:00:00"}
        </span>
      </div>
    </header>
  );
}
