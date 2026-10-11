# talyawy.dev — v2

My personal portfolio, rebuilt from the ground up. A dark, editorial, motion-heavy single-page site showcasing selected client work, services, and contact.

**Live:** [talyawy.dev](https://talyawy.dev) · **Previous version:** v1 was a simpler static portfolio — v2 is a full redesign with 3D, tiered rendering, and custom motion throughout.

## Sections

- **Hero** — interactive ShaderGradient / Three.js wave with liquid-glass headline, GPU-tiered rendering, mobile video fallback
- **Atmosphere** — scroll-driven ambient field
- **Work** — selected projects with desktop + mobile video showcases and image fallbacks
- **Services** — sectioned "blinds" reveal
- **Contact** — full-bleed hands-reaching video, device-specific assets
- **Footer** — ASCII `talyawy` wordmark with idle flicker + scroll reveal

## Selected work

| Project | Description | Link |
|---|---|---|
| woke | Premium fashion e-commerce, custom Shopify theme | [woke-eg.com](https://woke-eg.com) |
| project may | Auto-generates 10-section SDS sheets for chemical compounds | [project-may-chem.vercel.app](https://project-may-chem.vercel.app) |
| salty | Fashion e-commerce on Shopify Hydrogen + React Router v7 | [saltyeg.com](https://saltyeg.com) |
| ankh | Productivity app — tasks, notes, time tracking | [ankhbytalyawy.vercel.app](https://ankhbytalyawy.vercel.app) |

Project data lives in [`src/app/data/projects.ts`](src/app/data/projects.ts) — each entry has desktop/mobile showcase videos plus poster fallbacks.

## Stack

- **Framework:** Next.js 16 (App Router), React 19, TypeScript
- **Styling:** Tailwind CSS v4, custom local fonts (PP Editorial New + KH Teka)
- **3D / Motion:** Three.js, React Three Fiber, Drei, postprocessing, ShaderGradient, GSAP + ScrollTrigger, Lenis smooth scroll, Split-Type
- **Performance:** `detect-gpu` tiering — full 3D on high-end, lite/static fallbacks on low-end + `prefers-reduced-motion` support

## Getting started

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

```bash
npm run build   # production build
npm run start   # serve production build
npm run lint    # eslint
```

> Note: `postinstall` runs `patch-package` — patched deps live in `patches/`. Don't remove them.

## Project structure

```
src/app/
├── page.tsx                 # Hero → Atmosphere → Work → Services → Contact → Footer
├── layout.tsx               # fonts, metadata, LoadingScreen, SmoothScroll, Header
├── globals.css
├── components/
│   ├── hero/                # 3D hero, liquid-glass text, tiered rendering
│   ├── contact/             # contact video assets
│   ├── footer/              # ASCII wordmark
│   ├── Header.tsx
│   ├── LoadingScreen.tsx
│   ├── SmoothScroll.tsx     # Lenis wrapper
│   ├── AtmosphereSection.tsx / AtmosphereField.tsx
│   ├── WorkSection.tsx
│   ├── ServiceSection.tsx
│   ├── ContactSection.tsx
│   └── Footer.tsx
├── data/projects.ts         # project list
└── hooks/
public/                      # showcase mp4s, webp fallbacks, fonts, noise, logo
```

## Performance approach

- GPU tier detection (`detect-gpu`) picks full / lite / static hero at runtime
- Video showcases are device-split (desktop vs mobile files) with `.webp` posters shown while loading or on failure
- Heavy 3D imports are isolated so low-tier devices never pay for them — see `TIERED_RENDERING_PLAN.md`
- Honors `prefers-reduced-motion`, safe-area aware on tablets, `viewportFit: cover`

## Contact

- Email: [talyawy@proton.me](mailto:talyawy@proton.me)
- Instagram: [@talyawy.dev](https://www.instagram.com/talyawy.dev/)
- GitHub: [@YoussefEltalyawy](https://github.com/YoussefEltalyawy)
