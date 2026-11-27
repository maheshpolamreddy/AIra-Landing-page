'use client'

import Image from 'next/image'
import { BRAND } from '@/lib/site'
import { cn } from '@/lib/utils'

/** Official AIrax brand icon path (transparent PNG). Filename retained for URL stability. */
export const BRAND_ICON_SRC = BRAND.iconSrc

/** Full Aɪrax wordmark as one name — shared brand gradient. */
export function BrandWordmark({
  className,
  tone = 'gradient',
}: {
  className?: string
  tone?: 'gradient' | 'white' | 'inherit'
}) {
  return (
    <span
      className={cn(
        'font-bold tracking-tight',
        tone === 'gradient' && 'gradient-text',
        tone === 'white' && 'text-white',
        className,
      )}
    >
      {BRAND.name}
    </span>
  )
}

/**
 * Official AIrax brand icon — Logo 2.
 * Uses the transparent mark so it does not render as a white image plate.
 */
export function BrandIcon({
  className,
  size = 40,
  priority,
}: {
  className?: string
  size?: number
  priority?: boolean
}) {
  return (
    <Image
      src={BRAND_ICON_SRC}
      alt=""
      width={size}
      height={size}
      priority={priority}
      className={cn(
        'bg-transparent object-contain select-none [background:transparent]',
        className,
      )}
      draggable={false}
      aria-hidden
      onError={(e) => {
        const img = e.currentTarget
        if (img.dataset.fallback === '1') return
        img.dataset.fallback = '1'
        img.srcset = ''
        img.src = '/tutor-media/logos/aira-brand-icon.png'
      }}
    />
  )
}
