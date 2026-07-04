"use client";

import { useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import AsciiWordmark from "./footer/AsciiWordmark";

if (typeof window !== "undefined") {
  gsap.registerPlugin(ScrollTrigger);
}

const LINKS = [
  {
    label: "GitHub",
    href: "https://github.com/YoussefEltalyawy/talyawy.dev-v2",
    icon: (
      <svg viewBox="0 0 24 24" fill="currentColor" className="w-[15px] h-[15px]">
        <path d="M12 .5C5.73.5.5 5.73.5 12c0 5.09 3.29 9.4 7.86 10.93.58.11.79-.25.79-.56v-2.16c-3.2.7-3.87-1.36-3.87-1.36-.53-1.32-1.29-1.68-1.29-1.68-1.05-.72.08-.7.08-.7 1.16.08 1.78 1.19 1.78 1.19 1.03 1.77 2.71 1.26 3.37.96.1-.75.41-1.26.74-1.55-2.55-.29-5.23-1.28-5.23-5.68 0-1.26.45-2.29 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11.1 11.1 0 0 1 5.79 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.8 1.19 1.83 1.19 3.09 0 4.41-2.69 5.39-5.25 5.67.42.36.79 1.08.79 2.17v3.22c0 .31.21.68.8.56C20.71 21.39 24 17.08 24 12c0-6.27-5.23-11.5-12-11.5Z" />
      </svg>
    ),
  },
  {
    label: "Instagram",
    href: "https://www.instagram.com/talyawy.dev/",
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.6}
        className="w-[15px] h-[15px]"
      >
        <rect x="3" y="3" width="18" height="18" rx="5" />
        <circle cx="12" cy="12" r="4.2" />
        <circle cx="17.4" cy="6.6" r="1" fill="currentColor" stroke="none" />
      </svg>
    ),
  },
];

export default function Footer() {
  const containerRef = useRef<HTMLElement>(null);

  useGSAP(
    () => {
      // Same "singular, decisive" reveal used across the rest of the
      // site — one settle-in, not a multi-stage sequence.
      gsap.fromTo(
        [".footer-wordmark", ".footer-row"],
        { opacity: 0, y: 20, filter: "blur(8px)" },
        {
          opacity: 1,
          y: 0,
          filter: "blur(0px)",
          duration: 1,
          ease: "power3.out",
          stagger: 0.08,
          scrollTrigger: {
            trigger: containerRef.current,
            start: "top 85%",
            toggleActions: "play none none reverse",
          },
        }
      );
    },
    { scope: containerRef }
  );

  return (
    <footer
      ref={containerRef}
      className="relative w-full overflow-hidden bg-[#0A100A] text-[#e8ddd0]"
    >
      <div className="relative z-10 flex flex-col px-8 md:px-12 pt-16 pb-8 md:pt-20 md:pb-10">
        <div className="footer-wordmark opacity-0 flex items-center justify-center">
          <AsciiWordmark
            text="talyawy"
            className="w-full h-[12rem] sm:h-[13rem] md:h-[16rem] lg:h-[18rem]"
          />
        </div>

        <div className="footer-row opacity-0 mt-10 md:mt-14 flex flex-col-reverse gap-6 md:flex-row md:items-center md:justify-between font-kh-teka">
          <div className="flex flex-col gap-1 text-[11px] md:text-xs uppercase tracking-[0.2em] text-[#e8ddd0]/40">
            <p>© {new Date().getFullYear()} talyawy — built by Youssef Eltalyawy</p>
            <p className="text-[#e8ddd0]/25">Giza, Egypt</p>
          </div>

          <div className="flex items-center gap-6">
            <a
              href="mailto:talyawy@proton.me"
              className="text-sm underline underline-offset-4 decoration-[#e8ddd0]/40 transition-colors hover:decoration-[#e8ddd0]"
            >
              talyawy@proton.me
            </a>

            <div className="flex items-center gap-4">
              {LINKS.map((link) => (
                <a
                  key={link.label}
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={link.label}
                  className="flex items-center justify-center text-[#e8ddd0]/60 transition-colors duration-300 hover:text-[#8adaaa]"
                >
                  {link.icon}
                </a>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Noise overlay, matching every other section */}
      <div
        aria-hidden
        className="absolute inset-0 pointer-events-none opacity-[0.06] z-20"
        style={{
          backgroundImage: "url('/noise.png')",
          backgroundRepeat: "repeat",
          backgroundSize: "120px",
        }}
      />
    </footer>
  );
}
