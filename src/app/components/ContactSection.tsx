"use client";

import { useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import dynamic from "next/dynamic";

// This section sits below the fold and is the only consumer of
// @react-three/postprocessing (Bloom) plus a second, independent
// three.js Canvas instance. Importing it directly would bundle all of
// that into the same initial JS payload the hero needs for first
// paint. Loading it dynamically (client-only, no SSR) defers that cost
// until the browser is actually idle/scrolling toward this section,
// instead of paying for it before the hero can even render.
const DitherHandCanvas = dynamic(
  () => import("./contact/DitherHandCanvas"),
  {
    ssr: false,
    loading: () => (
      <div className="absolute inset-0 bg-[#111B11]" aria-hidden />
    ),
  }
);

if (typeof window !== "undefined") {
  gsap.registerPlugin(ScrollTrigger);
}

const CANVAS_CLASSNAME =
  "absolute bottom-12 right-0 w-full h-[55%] lg:inset-y-0 lg:h-full lg:w-[55%] opacity-60 lg:opacity-100";

export default function ContactSection() {
  const containerRef = useRef<HTMLElement>(null);
  const [shouldLoadCanvas, setShouldLoadCanvas] = useState(false);

  // Defer loading the DitherHandCanvas chunk + video until the user is
  // approaching Contact (or navigates directly to #contact).
  useEffect(() => {
    if (shouldLoadCanvas) return;

    const loadNow = () => setShouldLoadCanvas(true);

    if (window.location.hash === "#contact") {
      loadNow();
      return;
    }

    const handleHashChange = () => {
      if (window.location.hash === "#contact") loadNow();
    };
    window.addEventListener("hashchange", handleHashChange);

    const el = containerRef.current;
    if (!el) {
      return () => window.removeEventListener("hashchange", handleHashChange);
    }

    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          loadNow();
          io.disconnect();
        }
      },
      { rootMargin: "900px 0px", threshold: 0 }
    );
    io.observe(el);

    return () => {
      io.disconnect();
      window.removeEventListener("hashchange", handleHashChange);
    };
  }, [shouldLoadCanvas]);

  useGSAP(
    () => {
      // Single, decisive reveal — label and copy settle in together rather
      // than a multi-stage sequence.
      gsap.fromTo(
        [".contact-label", ".contact-copy"],
        { opacity: 0, y: 24, filter: "blur(10px)" },
        {
          opacity: 1,
          y: 0,
          filter: "blur(0px)",
          duration: 1,
          ease: "power3.out",
          stagger: 0.08,
          scrollTrigger: {
            trigger: containerRef.current,
            start: "top 70%",
            toggleActions: "play none none reverse",
          },
        }
      );
    },
    { scope: containerRef }
  );

  return (
    <section
      ref={containerRef}
      id="contact"
      className="relative w-full min-h-screen overflow-hidden bg-[#111B11] text-[#e8ddd0]"
    >
      {/* Dithered reaching-hands visual */}
      {shouldLoadCanvas ? (
        <DitherHandCanvas className={CANVAS_CLASSNAME} />
      ) : (
        <div className={CANVAS_CLASSNAME} aria-hidden />
      )}

      {/* Content */}
      <div className="relative z-10 flex min-h-screen flex-col px-8 md:px-12 py-10 md:py-14">
        <p className="contact-label font-kh-teka font-normal text-[11px] md:text-xs uppercase tracking-[0.25em] text-[#e8ddd0]/50 opacity-0">
          [04 / the contact]
        </p>

        <div className="flex flex-1 items-start pt-16 lg:pt-0 lg:items-center">
          <div className="contact-copy max-w-xl opacity-0">
            <h2 className="font-editorial text-[clamp(2.4rem,6vw,5.5rem)] leading-[1.05] tracking-tight mb-10 md:mb-14">
              Got an idea?
              <br />
              Let&apos;s build it together.
            </h2>

            <div className="flex flex-col items-start gap-3 font-kh-teka text-base md:text-lg">
              <a
                href="mailto:talyawy@proton.me"
                className="w-fit underline underline-offset-4 decoration-[#e8ddd0]/40 transition-colors hover:decoration-[#e8ddd0]"
              >
                talyawy@proton.me
              </a>
              <a
                href="tel:+201149173309"
                className="w-fit text-[#e8ddd0]/70 transition-colors hover:text-[#e8ddd0]"
              >
                01149173309
              </a>
            </div>
          </div>
        </div>
      </div>

      {/* Noise overlay, matching the rest of the site (now overlays the canvas and content) */}
      <div
        aria-hidden
        className="absolute inset-0 pointer-events-none opacity-[0.06] z-20"
        style={{
          backgroundImage: "url('/noise.webp')",
          backgroundRepeat: "repeat",
          backgroundSize: "120px",
        }}
      />
    </section>
  );
}