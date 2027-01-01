'use client';

import Image from 'next/image';
import { useEffect, useState } from 'react';

const SLIDES = [
  {
    src: '/assets/auth/slide-01.jpg',
    alt: 'Editorial fashion portrait in sunglasses against crimson backdrop',
    label: '01-04',
    eyebrow: 'Brand New',
    headline: "We use contrast to bring your brand's truest",
    caption: 'We use contrast to bring truest essence into the light.',
  },
  {
    src: '/assets/auth/slide-02.jpg',
    alt: 'Editorial portrait featuring minimalist leather shoulder bag',
    label: '02-04',
    eyebrow: 'Curated Edit',
    headline: 'Designed for effortless luxury and clarity',
    caption: 'Timeless silhouettes crafted with quiet precision.',
  },
  {
    src: '/assets/auth/slide-03.jpg',
    alt: 'Menswear editorial portrait in tailored dark coat',
    label: '03-04',
    eyebrow: 'Autumn Series',
    headline: 'Sharp tailoring meets modern identity',
    caption: 'Every account protected with enterprise-grade security.',
  },
  {
    src: '/assets/auth/slide-04.jpg',
    alt: 'Editorial portrait in burgundy leather trench coat',
    label: '04-04',
    eyebrow: 'Signature',
    headline: 'Bold minimalism, built to endure',
    caption: 'One unified sign-in across Bitspark Global Commerce.',
  },
] as const;

export function AuthVisualPanel() {
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (media.matches) return undefined;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % SLIDES.length);
    }, 6500);
    return () => window.clearInterval(timer);
  }, []);

  const current = SLIDES[activeIndex] ?? SLIDES[0];

  return (
    <aside
      aria-label="Brand showcase"
      className="relative hidden min-h-screen w-full overflow-hidden bg-[#a61c0f] lg:block"
    >
      {SLIDES.map((slide, index) => (
        <Image
          key={slide.src}
          src={slide.src}
          alt={slide.alt}
          fill
          priority={index === 0}
          sizes="50vw"
          className={`object-cover object-center transition-opacity duration-700 ${
            index === activeIndex ? 'opacity-100' : 'opacity-0'
          }`}
        />
      ))}

      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/25 via-transparent to-black/35" />

      <div className="relative z-10 flex h-full min-h-screen flex-col justify-between px-8 py-6 text-white">
        <div>
          <div className="flex items-center justify-between text-xs tracking-wide">
            <span className="font-medium">{current.eyebrow}</span>
            <span className="tabular-nums opacity-90">{current.label}</span>
          </div>
          <div className="mt-3 h-px w-full bg-white/40" />
          <p className="mt-8 max-w-xs text-2xl leading-snug font-normal tracking-tight text-white/95">
            {current.headline}
          </p>
        </div>

        <div>
          <p className="ml-auto mb-8 max-w-[180px] text-xs leading-relaxed text-white/90">
            {current.caption}
          </p>
          <div className="h-px w-full bg-white/40" />
          <div className="mt-3 flex items-center justify-between text-xs">
            <span className="opacity-90">@2027</span>
            <button
              type="button"
              onClick={() => setActiveIndex((prev) => (prev + 1) % SLIDES.length)}
              aria-label={`Next showcase image (${current.label})`}
              className="tabular-nums underline-offset-4 transition hover:underline"
            >
              {current.label}
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}
