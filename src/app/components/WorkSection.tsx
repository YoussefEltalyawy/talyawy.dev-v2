"use client";

import {
    useCallback,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
} from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import SplitType from "split-type";
import Image from "next/image";
import { projects, type Project } from "@/app/data/projects";
import { useDeviceTier } from "@/app/hooks/useDeviceTier";

if (typeof window !== "undefined") {
    gsap.registerPlugin(ScrollTrigger);
}

/**
 * "the work" section
 * --------------------
 * • Edge-to-edge showcase media (video → image fallback) for the active project.
 * • Project list (top-left) — click once to preview, click again to open.
 * • Description (bottom-right) with animated text swap on project change.
 * • Entire section uses the KH Teka typeface.
 */
export default function WorkSection() {
    const containerRef = useRef<HTMLElement>(null);
    const descriptionRef = useRef<HTMLDivElement>(null);
    const descriptionInnerRef = useRef<HTMLParagraphElement>(null);

    // Active = the project currently being previewed. It's underlined in the
    // list, its description is shown, and its showcase media fills the section.
    const [activeId, setActiveId] = useState<string>(projects[0].id);

    // Per-project readiness for the showcase video. We keep every project's
    // <video> mounted in the DOM (see the JSX below) so the browser can cache
    // the data; tracking readiness per project means a previously-watched
    // video shows instantly on re-select, while the fallback image only
    // appears for projects whose video truly isn't ready / has failed.
    const [videoReady, setVideoReady] = useState<Record<string, boolean>>({});
    const [videoFailed, setVideoFailed] = useState<Record<string, boolean>>({});
    const [isMobile, setIsMobile] = useState(false);

    const tier = useDeviceTier();

    // Reduced motion + weak devices: keep the showcase media static and
    // skip every expensive visual (filter: blur, SplitType, scale).
    // Declared early so the intro and description effects can read it.
    const isLowTier = tier === "low";
    const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
    useEffect(() => {
        const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
        setPrefersReducedMotion(mq.matches);
        const handler = (e: MediaQueryListEvent) =>
            setPrefersReducedMotion(e.matches);
        mq.addEventListener("change", handler);
        return () => mq.removeEventListener("change", handler);
    }, []);
    const cheap = isLowTier || prefersReducedMotion;

    const activeProject = useMemo<Project>(
        () => projects.find((p) => p.id === activeId) ?? projects[0],
        [activeId],
    );

    const activeReady = videoReady[activeId] === true;
    const activeFailed = videoFailed[activeId] === true;

    // ── Responsive detection ─────────────────────────────────────────────────
    useEffect(() => {
        const handleResize = () => setIsMobile(window.innerWidth < 768);
        handleResize();
        window.addEventListener("resize", handleResize);
        return () => window.removeEventListener("resize", handleResize);
    }, []);

    const fallbackSrc = isMobile
        ? activeProject.mobileFallback
        : activeProject.desktopFallback;
    const videoSrc = isMobile
        ? activeProject.mobileShowcase
        : activeProject.desktopShowcase;

    // Find the <video> for the active project and (re)play it. Because every
    // project's <video> is mounted at all times, this is just a DOM lookup
    // — no remount, no reload — so re-selecting a previously-watched project
    // is instant.
    useEffect(() => {
        if (!containerRef.current) return;
        const v = containerRef.current.querySelector<HTMLVideoElement>(
            `video[data-video-id="${activeId}"]`,
        );
        if (!v) return;
        // Always rewind so a quick swap doesn't keep playing the old frame
        try {
            v.currentTime = 0;
        } catch {
            /* some browsers throw if the video isn't loaded yet — safe to ignore */
        }
        const playPromise = v.play();
        if (playPromise && typeof playPromise.catch === "function") {
            playPromise.catch(() => {
                /* autoplay was blocked or interrupted — leave the poster visible */
            });
        }
    }, [activeId, isMobile]);

    // ── Intro animation (label → project list → description) ───────────────
    useGSAP(
        () => {
            const tl = gsap.timeline({
                scrollTrigger: {
                    trigger: containerRef.current,
                    start: "top 70%",
                    toggleActions: "play none none reverse",
                },
            });

            // On weak devices we drop filter: blur and scale entirely —
            // they're the most expensive properties to animate on large
            // layers and they buy almost nothing on a static poster.
            const labelFrom = cheap
                ? { opacity: 0, y: 8 }
                : { opacity: 0, filter: "blur(8px)", y: 12 };
            const labelTo = cheap
                ? { opacity: 1, y: 0, duration: 0.7, ease: "power2.out" }
                : {
                    opacity: 1,
                    filter: "blur(0px)",
                    y: 0,
                    duration: 0.9,
                    ease: "power2.out",
                };

            tl.fromTo(".work-label", labelFrom, labelTo);

            const projectFrom = cheap
                ? { opacity: 0, y: 10 }
                : { opacity: 0, filter: "blur(8px)", y: 18 };
            const projectTo = cheap
                ? {
                    opacity: 1,
                    y: 0,
                    duration: 0.6,
                    ease: "power2.out",
                    stagger: 0.1,
                }
                : {
                    opacity: 1,
                    filter: "blur(0px)",
                    y: 0,
                    duration: 0.7,
                    ease: "power2.out",
                    stagger: 0.12,
                };

            tl.fromTo(".work-project", projectFrom, projectTo, "-=0.4");

            // The description is animated line-by-line in its own effect so
            // the same SplitType-driven reveal handles both the intro and
            // every subsequent project switch.

            // Showcase media softly fades in as the final reveal.
            // Drop scale + blur on weak devices — a 100vw layer with a
            // 14px blur is the single most expensive thing on the page.
            const mediaFrom = cheap
                ? { opacity: 0 }
                : { opacity: 0, scale: 1.04, filter: "blur(14px)" };
            const mediaTo = cheap
                ? { opacity: 1, duration: 0.9, ease: "power2.out" }
                : {
                    opacity: 1,
                    scale: 1,
                    filter: "blur(0px)",
                    duration: 1.4,
                    ease: "power2.out",
                };

            tl.fromTo(".work-media", mediaFrom, mediaTo, "-=1.1");
        },
        { scope: containerRef },
    );

    // ── Description text swap animation ────────────────────────────────────
    // On capable devices: re-splits the paragraph into lines and reveals
    // them with the same opacity + blur + Y rise as the atmosphere section.
    // On weak devices: skip SplitType entirely (it adds wrapped divs and
    // forces a layout recalc) and just fade the whole <p> in cheaply.
    const descSplitRef = useRef<SplitType | null>(null);
    useGSAP(() => {
        const inner = descriptionInnerRef.current;
        if (!inner) return;

        if (cheap) {
            // Cheap path: revert any prior split, then a single opacity tween.
            if (descSplitRef.current) {
                descSplitRef.current.revert();
                descSplitRef.current = null;
            }
            gsap.fromTo(
                inner,
                { opacity: 0, y: 6 },
                { opacity: 1, y: 0, duration: 0.5, ease: "power2.out" },
            );
            return;
        }

        // Revert any previous split so the new text starts from a clean DOM.
        if (descSplitRef.current) {
            descSplitRef.current.revert();
            descSplitRef.current = null;
        }

        const split = new SplitType(inner, { types: "lines" });
        descSplitRef.current = split;

        const lines = split.lines && split.lines.length > 0
            ? split.lines
            : [inner];

        // Stagger is intentionally larger than the atmosphere paragraph so
        // each line clearly lands before the next one starts — the cascade
        // is the whole point of the reveal.
        gsap.fromTo(
            lines,
            { opacity: 0, y: 12 },
            {
                opacity: 1,
                y: 0,
                duration: 0.6,
                ease: "power2.out",
                stagger: 0.1,
            },
        );

        return () => {
            if (descSplitRef.current) {
                descSplitRef.current.revert();
                descSplitRef.current = null;
            }
        };
    }, { dependencies: [activeId, cheap], scope: descriptionRef, revertOnUpdate: true });



    // ── Selection Animation ────────────────────────────────────────────────
    // A performant, high-end "digital snap" effect on the newly selected label.
    // We combine a slight skew and scale that violently snaps back to 0,
    // giving it a tactile, premium mechanical feel without causing layout shifts.
    const isFirstSelection = useRef(true);
    useGSAP(
        () => {
            if (!containerRef.current) return;
            const el = containerRef.current.querySelector<HTMLElement>(
                `[data-project-id="${activeId}"]`,
            );
            if (!el) return;
            
            if (isFirstSelection.current) {
                isFirstSelection.current = false;
                return;
            }

            gsap.fromTo(
                el,
                {
                    skewX: -6,
                    scale: 1.04,
                    transformOrigin: "left center",
                },
                {
                    skewX: 0,
                    scale: 1,
                    duration: 0.7,
                    ease: "elastic.out(1.2, 0.4)",
                    clearProps: "transform",
                },
            );
        },
        { dependencies: [activeId], scope: containerRef }
    );
    const handleProjectClick = useCallback(
        (project: Project) => {
            if (activeId === project.id) {
                // Second click on the already-active project → open URL
                window.open(project.url, "_blank", "noopener,noreferrer");
                return;
            }
            setActiveId(project.id);
        },
        [activeId],
    );

    return (
        <section
            ref={containerRef}
            id="work"
            className="relative w-full h-screen min-h-[640px] bg-black text-white overflow-hidden font-kh-teka"
        >
            {/* ── Showcase media (edge-to-edge, centered, object-cover) ── */}
            <div
                className="work-media absolute inset-0 z-0"
            >
                {/* Fallback image for the active project. Only the active
                    project's image is in the DOM at a time; it shows while
                    that project's video is still loading / has failed, and
                    fades out as soon as the video is ready. */}
                <Image
                    src={fallbackSrc}
                    alt={`${activeProject.name} showcase`}
                    fill
                    priority={activeId === projects[0].id}
                    sizes="100vw"
                    className="object-cover"
                    style={{
                        position: "absolute",
                        inset: 0,
                        width: "100%",
                        height: "100%",
                        objectFit: "cover",
                        objectPosition: "center",
                        opacity: !activeReady || activeFailed ? 1 : 0,
                        transition: "opacity 600ms ease-out",
                    }}
                />

                {/* All showcase videos stay mounted so the browser can cache
                    the data. Switching projects is just a CSS opacity flip;
                    if a video was already playing, it shows immediately. */}
                {!prefersReducedMotion &&
                    projects.map((project) => {
                        const isActive = project.id === activeId;
                        const projectReady = videoReady[project.id] === true;
                        const projectFailed = videoFailed[project.id] === true;
                        return (
                            <video
                                key={project.id}
                                data-video-id={project.id}
                                src={
                                    isMobile
                                        ? project.mobileShowcase
                                        : project.desktopShowcase
                                }
                                poster={
                                    isMobile
                                        ? project.mobileFallback
                                        : project.desktopFallback
                                }
                                preload={isActive ? "auto" : "metadata"}
                                muted
                                loop
                                playsInline
                                autoPlay={isActive}
                                ref={(el) => {
                                    if (el && el.readyState >= 3 && !videoReady[project.id]) {
                                        setVideoReady((prev) => ({ ...prev, [project.id]: true }));
                                    }
                                }}
                                onLoadedData={() =>
                                    setVideoReady((prev) => ({
                                        ...prev,
                                        [project.id]: true,
                                    }))
                                }
                                onCanPlay={() =>
                                    setVideoReady((prev) => ({
                                        ...prev,
                                        [project.id]: true,
                                    }))
                                }
                                onError={() =>
                                    setVideoFailed((prev) => ({
                                        ...prev,
                                        [project.id]: true,
                                    }))
                                }
                                className="absolute inset-0"
                                style={{
                                    position: "absolute",
                                    inset: 0,
                                    width: "100%",
                                    height: "100%",
                                    objectFit: "cover",
                                    objectPosition: "center",
                                    opacity:
                                        isActive && projectReady && !projectFailed
                                            ? 1
                                            : 0,
                                    transition: "opacity 600ms ease-out",
                                    pointerEvents: "none",
                                }}
                            />
                        );
                    })}

                {/* Full black wash over the showcase — keeps the type legible
                    no matter how busy the media is, plus a softer top/bottom
                    fade so the edge text still has somewhere to breathe. */}
                <div
                    aria-hidden
                    className="absolute inset-0 pointer-events-none"
                    style={{
                        background:
                            "linear-gradient(180deg, rgba(0,0,0,0.45) 0%, rgba(0,0,0,0.2) 30%, rgba(0,0,0,0.2) 70%, rgba(0,0,0,0.5) 100%)",
                    }}
                />
                <div
                    aria-hidden
                    className="absolute inset-0 pointer-events-none bg-black/30"
                />

                {/* Noise overlay to blend the media slightly and add texture */}
                <div
                    aria-hidden
                    className="absolute inset-0 pointer-events-none opacity-[0.35]"
                    style={{
                        backgroundImage: "url('/noise.png')",
                        backgroundRepeat: "repeat",
                        backgroundSize: "120px",
                    }}
                />
            </div>

            {/* ── Section label (top-left) ──────────────────────────────── */}
            <div
                className="work-label absolute top-8 left-8 md:top-12 md:left-12 z-20 text-[11px] md:text-xs uppercase tracking-[0.25em] text-neutral-300"
            >
                [02 / the work]
            </div>

            {/* ── Project list (top-left, below label) ──────────────────── */}
            <nav
                aria-label="Selected work"
                className="work-projects absolute top-[4.5rem] md:top-[5.25rem] left-8 md:left-12 z-20 flex flex-col items-start gap-1"
            >
                {projects.map((project) => {
                    const isSelected = project.id === activeId;
                    return (
                        <div
                            key={project.id}
                            className="work-project"
                        >
                            <button
                                type="button"
                                data-project-id={project.id}
                                onClick={() => handleProjectClick(project)}
                                className="group relative inline-flex items-center gap-2 text-left text-lg sm:text-xl md:text-2xl lg:text-2xl leading-[1.1] tracking-tight font-kh-teka font-medium text-white transition-[opacity,transform,color] duration-300 hover:opacity-100"
                                style={{
                                    opacity: isSelected ? 1 : 0.55,
                                }}
                                aria-current={isSelected ? "true" : undefined}
                                aria-label={
                                    isSelected
                                        ? `Open ${project.name} — currently previewing, click to visit site`
                                        : `Preview ${project.name}`
                                }
                            >
                                <span className="relative z-10">{project.name}</span>
                                {/* Click-to-open affordance — only shown on the active
                                    project, since that's the one a second click will
                                    navigate away from. Nudges on hover to read as a
                                    real external-link cue rather than decoration. */}
                                <svg
                                    aria-hidden="true"
                                    viewBox="0 0 24 24"
                                    fill="none"
                                    className="relative z-10 shrink-0 transition-all duration-500 ease-out group-hover:translate-x-[2px] group-hover:-translate-y-[2px]"
                                    style={{
                                        width: "0.95rem",
                                        height: "0.95rem",
                                        opacity: isSelected ? 0.9 : 0,
                                        transform: isSelected
                                            ? "translate(0, 0) scale(1)"
                                            : "translate(-4px, 4px) scale(0.6)",
                                    }}
                                >
                                    <path
                                        d="M7 17L17 7M17 7H8M17 7V16"
                                        stroke="currentColor"
                                        strokeWidth={2}
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                    />
                                </svg>
                                {/* Animated underline sweep */}
                                <span
                                    className="absolute left-0 -bottom-[0.1em] h-[1px] bg-white transition-all duration-500 ease-out"
                                    style={{
                                        width: isSelected ? "100%" : "0%",
                                        opacity: isSelected ? 1 : 0,
                                    }}
                                />
                            </button>
                        </div>
                    );
                })}
            </nav>

            {/* ── Description (bottom-right) ────────────────────────────── */}
            <div
                ref={descriptionRef}
                className="work-description absolute bottom-8 right-8 md:bottom-12 md:right-12 z-20 max-w-[92vw] md:max-w-md text-right overflow-hidden"
            >
                <p
                    key={activeId}
                    ref={descriptionInnerRef}
                    className="work-description-inner text-[17px] md:text-[19px] leading-[1.5] text-white/90 font-kh-teka font-normal"
                >
                    {activeProject.description}
                </p>
            </div>
        </section>
    );
}
