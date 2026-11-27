'use client'

import { useId } from 'react'
import Link from 'next/link'
import { Instagram } from 'lucide-react'
import { AudienceNavLink } from '@/components/audience-nav-link'
import { BrandIcon, BrandWordmark } from '@/components/brand'
import { CTAS, EXTERNAL, BRAND, SOCIAL } from '@/lib/site'

function XIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden
      className={className}
    >
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.744l7.727-8.851L1.254 2.25H8.08l4.253 5.622L18.244 2.25zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77z" />
    </svg>
  )
}

interface FooterProps {
  onContactClick?: () => void
}

const PRODUCT = [
  { label: 'Features', href: '/#features' },
  { label: 'Courses', href: '/#courses' },
  { label: 'Pricing', href: '/pricing' },
] as const

const COMPANY = [
  { label: 'About Us', href: '/about' },
  { label: 'Blog', href: '/blog' },
  { label: 'Careers', href: '/careers' },
] as const

const LEGAL = [
  { label: 'Terms', href: '/terms' },
  { label: 'Privacy', href: '/privacy' },
  { label: 'Cookies', href: '/cookies' },
] as const

/**
 * Landing “Orbital Atelier” footer — art-first band with constellation mural,
 * brand watermark, and composed link columns (not a generic SaaS link farm).
 */
export function Footer({ onContactClick }: FooterProps) {
  const uid = useId().replace(/:/g, '')
  const washId = `lpFooterWash-${uid}`
  const strokeId = `lpFooterStroke-${uid}`
  const glowId = `lpFooterGlow-${uid}`
  const grainId = `lpFooterGrain-${uid}`
  const year = new Date().getFullYear()

  return (
    <footer
      className="relative isolate overflow-hidden border-t border-sky-400/25 text-slate-200"
      style={{
        background:
          'radial-gradient(920px 280px at 12% 20%, rgba(29,78,216,0.28), transparent 70%), radial-gradient(720px 240px at 88% 80%, rgba(15,118,110,0.18), transparent 65%), linear-gradient(180deg, #0c1628 0%, #070d18 100%)',
      }}
      role="contentinfo"
    >
      {/* Art mural */}
      <div className="pointer-events-none absolute inset-0 -z-0" aria-hidden>
        <svg
          className="absolute inset-0 h-full w-full opacity-95"
          viewBox="0 0 1440 420"
          preserveAspectRatio="xMidYMid slice"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <linearGradient id={washId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#1d4ed8" stopOpacity="0.22" />
              <stop offset="45%" stopColor="#0f766e" stopOpacity="0.12" />
              <stop offset="100%" stopColor="#1e3a8a" stopOpacity="0.26" />
            </linearGradient>
            <linearGradient id={strokeId} x1="0%" y1="50%" x2="100%" y2="50%">
              <stop offset="0%" stopColor="#93c5fd" stopOpacity="0" />
              <stop offset="35%" stopColor="#60a5fa" stopOpacity="0.55" />
              <stop offset="70%" stopColor="#5eead4" stopOpacity="0.4" />
              <stop offset="100%" stopColor="#93c5fd" stopOpacity="0" />
            </linearGradient>
            <radialGradient id={glowId} cx="16%" cy="42%" r="32%">
              <stop offset="0%" stopColor="#60a5fa" stopOpacity="0.32" />
              <stop offset="55%" stopColor="#0f766e" stopOpacity="0.08" />
              <stop offset="100%" stopColor="#0b1220" stopOpacity="0" />
            </radialGradient>
            <filter id={grainId}>
              <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" stitchTiles="stitch" />
              <feColorMatrix type="saturate" values="0" />
              <feComponentTransfer>
                <feFuncA type="table" tableValues="0 0.04" />
              </feComponentTransfer>
            </filter>
          </defs>
          <rect width="1440" height="420" fill={`url(#${washId})`} />
          <rect width="1440" height="420" fill={`url(#${glowId})`} />
          <rect width="1440" height="420" filter={`url(#${grainId})`} opacity="0.5" />

          <g className="origin-[220px_140px] motion-safe:animate-[spin_36s_linear_infinite]">
            <ellipse
              cx="220"
              cy="140"
              rx="170"
              ry="78"
              fill="none"
              stroke={`url(#${strokeId})`}
              strokeWidth="1.25"
            />
            <ellipse
              cx="220"
              cy="140"
              rx="118"
              ry="52"
              fill="none"
              stroke="#bfdbfe"
              strokeOpacity="0.35"
              strokeWidth="1"
              transform="rotate(-28 220 140)"
            />
            <ellipse
              cx="220"
              cy="140"
              rx="74"
              ry="30"
              fill="none"
              stroke="#99f6e4"
              strokeOpacity="0.3"
              strokeWidth="1"
              transform="rotate(34 220 140)"
            />
            <circle cx="220" cy="140" r="6" fill="#60a5fa" fillOpacity="0.9" />
            <circle cx="370" cy="100" r="3.5" fill="#5eead4" fillOpacity="0.75" />
          </g>

          <g fill="#e2e8f0" fillOpacity="0.5">
            <circle cx="480" cy="70" r="2.2" />
            <circle cx="540" cy="120" r="1.6" />
            <circle cx="600" cy="80" r="2" />
            <circle cx="680" cy="150" r="1.8" />
            <circle cx="760" cy="95" r="2.4" />
            <circle cx="860" cy="170" r="1.5" />
            <circle cx="940" cy="88" r="2" />
            <circle cx="1040" cy="130" r="1.7" />
            <circle cx="1140" cy="74" r="2.2" />
            <circle cx="1240" cy="160" r="1.6" />
            <circle cx="1320" cy="100" r="2" />
          </g>
          <path
            d="M480 70 L540 120 L600 80 L680 150 L760 95 L860 170 L940 88"
            fill="none"
            stroke="#94a3b8"
            strokeOpacity="0.26"
            strokeWidth="1"
          />
          <g transform="translate(1180 240)" stroke="#cbd5e1" strokeOpacity="0.4" fill="none">
            <path d="M0 40 Q28 8 56 40" strokeWidth="1.5" />
            <path d="M56 40 Q84 8 112 40" strokeWidth="1.5" />
            <path d="M56 40 L56 52" strokeWidth="1.25" />
          </g>
        </svg>

        <p
          className="pointer-events-none absolute -right-[2%] -bottom-[12%] select-none font-black leading-[0.85] tracking-[-0.06em] text-transparent [font-size:clamp(5.5rem,16vw,10.5rem)] [-webkit-text-stroke:1px_rgba(147,197,253,0.22)] motion-safe:rotate-[-4deg]"
          style={{ fontFamily: 'var(--font-display, Sora, system-ui, sans-serif)' }}
        >
          Aɪrax
        </p>
        <div className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-teal-300/50 to-transparent opacity-70" />
      </div>

      <div className="container relative z-10 mx-auto max-w-7xl px-4 pb-10 pt-16 md:px-6 md:pb-12 md:pt-20">
        <div className="mb-14 grid grid-cols-1 gap-12 md:grid-cols-2 lg:mb-16 lg:grid-cols-12 lg:gap-10">
          <div className="lg:col-span-5">
            <Link
              href="/"
              aria-label={BRAND.name}
              className="inline-flex items-center gap-2.5 rounded-full border border-sky-300/25 bg-slate-950/45 px-3 py-2 shadow-[0_0_0_1px_rgba(29,78,216,0.18)] backdrop-blur-md"
            >
              <BrandIcon size={40} className="size-10 drop-shadow-[0_0_18px_rgba(96,165,250,0.4)]" />
              <BrandWordmark tone="inherit" className="text-2xl font-black tracking-tighter text-slate-50" />
            </Link>

            <p
              className="mt-6 text-[clamp(1.15rem,2.2vw,1.45rem)] font-semibold leading-snug tracking-tight text-slate-50"
              style={{ fontFamily: 'var(--font-display, Sora, system-ui, sans-serif)' }}
            >
              Learning, composed with care
            </p>
            <p className="mt-3 max-w-md text-[0.95rem] leading-relaxed text-slate-400">
              Personalized AI tutoring for boards and entrance exams — one focused atelier for curious minds.
            </p>

            <div className="mt-6 flex items-center gap-3">
              <a
                href={SOCIAL.instagram.href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${BRAND.name} on Instagram`}
                className="inline-flex size-11 items-center justify-center rounded-full border border-slate-600/80 bg-slate-900/50 text-slate-300 transition-colors hover:border-pink-500/50 hover:bg-pink-500/10 hover:text-pink-300"
              >
                <Instagram className="size-4" strokeWidth={1.75} />
              </a>
              <a
                href={SOCIAL.x.href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${BRAND.name} on X`}
                className="inline-flex size-11 items-center justify-center rounded-full border border-slate-600/80 bg-slate-900/50 text-slate-300 transition-colors hover:border-slate-400 hover:bg-white/10 hover:text-white"
              >
                <XIcon className="size-4" />
              </a>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:col-span-7 lg:gap-6">
            <div>
              <h4 className="mb-4 text-[0.7rem] font-bold tracking-[0.14em] text-teal-200/90 uppercase">
                Product
              </h4>
              <ul className="space-y-1">
                {PRODUCT.map((item) => (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      className="inline-flex min-h-11 items-center rounded-full px-2 text-sm font-medium text-slate-400 transition-colors hover:bg-blue-600/20 hover:text-white"
                    >
                      {item.label}
                    </Link>
                  </li>
                ))}
                <li>
                  <AudienceNavLink
                    audience="schools"
                    className="inline-flex min-h-11 items-center rounded-full px-2 text-sm font-medium text-slate-400 transition-colors hover:bg-blue-600/20 hover:text-white"
                  >
                    {EXTERNAL.schools.label}
                  </AudienceNavLink>
                </li>
                <li>
                  <AudienceNavLink
                    audience="professionals"
                    className="inline-flex min-h-11 items-center rounded-full px-2 text-sm font-medium text-slate-400 transition-colors hover:bg-blue-600/20 hover:text-white"
                  >
                    {EXTERNAL.professionals.label}
                  </AudienceNavLink>
                </li>
              </ul>
            </div>

            <div>
              <h4 className="mb-4 text-[0.7rem] font-bold tracking-[0.14em] text-teal-200/90 uppercase">
                Company
              </h4>
              <ul className="space-y-1">
                {COMPANY.map((item) => (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      className="inline-flex min-h-11 items-center rounded-full px-2 text-sm font-medium text-slate-400 transition-colors hover:bg-blue-600/20 hover:text-white"
                    >
                      {item.label}
                    </Link>
                  </li>
                ))}
                <li>
                  <button
                    type="button"
                    onClick={onContactClick}
                    suppressHydrationWarning
                    className="inline-flex min-h-11 items-center rounded-full px-2 text-sm font-medium text-slate-400 transition-colors hover:bg-blue-600/20 hover:text-white"
                  >
                    Contact Us
                  </button>
                </li>
              </ul>
            </div>

            <div className="col-span-2 sm:col-span-1">
              <h4 className="mb-4 text-[0.7rem] font-bold tracking-[0.14em] text-teal-200/90 uppercase">
                Connect
              </h4>
              <p className="mb-4 max-w-[22ch] text-sm leading-relaxed text-slate-400">
                Schools, demos, partnerships —{' '}
                <Link
                  href={CTAS.secondary.href}
                  className="font-semibold text-sky-300 underline-offset-4 hover:underline"
                >
                  get in touch
                </Link>
                .
              </p>
              <span className="inline-flex min-h-8 items-center rounded-full border border-teal-400/35 bg-teal-900/25 px-3 text-xs font-semibold tracking-wide text-teal-200">
                Landing atelier
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-col items-center justify-between gap-5 border-t border-slate-600/40 pt-8 md:flex-row">
          <p className="text-sm text-slate-500">
            © {year} {BRAND.legalName}. Crafted for curious minds.
          </p>
          <nav aria-label="Legal" className="flex flex-wrap justify-center gap-1">
            {LEGAL.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="inline-flex min-h-11 items-center rounded-full px-3 text-sm font-medium text-slate-400 transition-colors hover:bg-blue-600/20 hover:text-white"
              >
                {item.label}
              </Link>
            ))}
          </nav>
        </div>
      </div>
    </footer>
  )
}
