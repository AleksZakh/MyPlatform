<template>
  <div class="space-home-slideshow">
    <div
      class="space-home-slideshow__media"
      :class="{ 'space-home-slideshow__media--reduced': reducedMotion }"
      aria-hidden="true"
    >
      <div
        v-for="(slide, index) in slides"
        :key="slide.src"
        class="space-home-slideshow__slide"
        :class="{ 'space-home-slideshow__slide--active': index === currentIndex }"
        :style="{
          backgroundImage: `url(${slide.src})`,
          backgroundPosition: slide.position,
        }"
      />
      <div class="space-home-slideshow__overlay space-home-slideshow__overlay--light" />
      <div class="space-home-slideshow__overlay space-home-slideshow__overlay--dark" />
    </div>

    <div class="space-home-slideshow__content">
      <slot />
    </div>
  </div>
</template>

<script setup lang="ts">
const slides = [
  {
    src: '/images/home-slideshow/slide-blueprint.webp',
    position: 'right center',
  },
  {
    src: '/images/home-slideshow/slide-campus.webp',
    position: 'center center',
  },
  {
    src: '/images/home-slideshow/slide-corporate.webp',
    position: 'center center',
  },
  {
    src: '/images/home-slideshow/slide-infrastructure.webp',
    position: 'center center',
  },
  {
    src: '/images/home-slideshow/slide-laboratory.webp',
    position: 'center center',
  },
] as const

const currentIndex = ref(0)
const reducedMotion = ref(false)
let intervalId: ReturnType<typeof window.setInterval> | null = null
let mediaQuery: MediaQueryList | null = null
let removeListener: (() => void) | null = null

const startRotation = () => {
  stopRotation()
  if (reducedMotion.value || slides.length <= 1) {
    return
  }
  intervalId = window.setInterval(() => {
    currentIndex.value = (currentIndex.value + 1) % slides.length
  }, 9000)
}

const stopRotation = () => {
  if (intervalId !== null) {
    window.clearInterval(intervalId)
    intervalId = null
  }
}

onMounted(() => {
  mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
  const applyPreference = (matches: boolean) => {
    reducedMotion.value = matches
    if (matches) {
      currentIndex.value = 0
    }
    startRotation()
  }

  applyPreference(mediaQuery.matches)

  const handler = (event: MediaQueryListEvent) => {
    applyPreference(event.matches)
  }

  if (typeof mediaQuery.addEventListener === 'function') {
    mediaQuery.addEventListener('change', handler)
    removeListener = () => mediaQuery?.removeEventListener('change', handler)
  } else if (typeof mediaQuery.addListener === 'function') {
    mediaQuery.addListener(handler)
    removeListener = () => mediaQuery?.removeListener(handler)
  }
})

onBeforeUnmount(() => {
  stopRotation()
  removeListener?.()
})
</script>

<style scoped>
.space-home-slideshow {
  position: relative;
  min-width: 0;
  min-height: 100%;
  box-sizing: border-box;
  overflow: hidden;
  background: #eef3f8;
}

.space-home-slideshow__media {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.space-home-slideshow__slide {
  position: absolute;
  inset: 0;
  background-repeat: no-repeat;
  background-size: cover;
  opacity: 0;
  transition: opacity 1600ms ease-in-out, transform 9000ms linear;
  transform: scale(1.02);
  will-change: opacity, transform;
}

.space-home-slideshow__slide--active {
  opacity: 1;
  transform: scale(1.06);
}

.space-home-slideshow__media--reduced .space-home-slideshow__slide {
  transition: none;
  transform: none;
}

.space-home-slideshow__overlay {
  position: absolute;
  inset: 0;
}

.space-home-slideshow__overlay--light {
  background:
    linear-gradient(90deg, rgba(244, 247, 250, 0.97) 0%, rgba(244, 247, 250, 0.94) 26%, rgba(244, 247, 250, 0.82) 45%, rgba(244, 247, 250, 0.56) 67%, rgba(244, 247, 250, 0.28) 100%),
    linear-gradient(180deg, rgba(244, 247, 250, 0.16) 0%, rgba(244, 247, 250, 0.36) 100%);
}

.space-home-slideshow__overlay--dark {
  display: none;
}

:global(html.dark:not([data-space-contrast="high"])) .space-home-slideshow {
  background: #2b3946;
}

:global(html.dark:not([data-space-contrast="high"])) .space-home-slideshow__overlay--light {
  display: none;
}

:global(html.dark:not([data-space-contrast="high"])) .space-home-slideshow__overlay--dark {
  display: block;
  background:
    linear-gradient(90deg, rgba(38, 51, 63, 0.94) 0%, rgba(38, 51, 63, 0.88) 28%, rgba(38, 51, 63, 0.76) 48%, rgba(38, 51, 63, 0.50) 72%, rgba(38, 51, 63, 0.28) 100%),
    linear-gradient(180deg, rgba(27, 38, 49, 0.22) 0%, rgba(27, 38, 49, 0.38) 100%);
}

:global(html[data-space-contrast="high"]) .space-home-slideshow__media,
:global(html[data-space-contrast="high"]) .space-home-slideshow__overlay {
  display: none;
}

.space-home-slideshow__content {
  position: relative;
  z-index: 1;
  min-height: 100%;
}

@media (max-width: 767px) {
  .space-home-slideshow__slide {
    background-position: center center !important;
  }

  .space-home-slideshow__overlay--light {
    background:
      linear-gradient(180deg, rgba(244, 247, 250, 0.95) 0%, rgba(244, 247, 250, 0.86) 38%, rgba(244, 247, 250, 0.68) 72%, rgba(244, 247, 250, 0.50) 100%);
  }

  :global(html.dark:not([data-space-contrast="high"])) .space-home-slideshow__overlay--dark {
    background:
      linear-gradient(180deg, rgba(38, 51, 63, 0.93) 0%, rgba(38, 51, 63, 0.84) 42%, rgba(38, 51, 63, 0.66) 74%, rgba(38, 51, 63, 0.48) 100%);
  }
}

@media print {
  .space-home-slideshow__media {
    display: none;
  }
}
</style>
