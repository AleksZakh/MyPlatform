<template>
  <div class="space-home-slideshow">
    <div
      class="space-home-slideshow__media"
      :class="{
        'space-home-slideshow__media--reduced': !canAnimate,
        'space-home-slideshow__media--zoom': zoomEnabled,
      }"
      :style="{ '--space-home-slide-duration': `${settings.intervalSeconds}s` }"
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
import {
  HOME_BACKGROUND_SLIDES, defaultHomeBackground, homeBackgroundIndex,
  animateHomeBackground, rotateHomeBackground, nextHomeBackgroundIndex,
} from '~~/shared/utils/home-background';

const slides = HOME_BACKGROUND_SLIDES;
const { preferences } = useUserPreferences();
const settings = computed(() => preferences.value.display.homeBackground ?? defaultHomeBackground());
const highContrast = computed(() => preferences.value.display.contrast === 'high');
const currentIndex = ref(homeBackgroundIndex(settings.value.fixedSlide));
// Avoid an initial animated transition before the system preference is known.
const reducedMotion = ref(true);
const canAnimate = computed(() => animateHomeBackground(settings.value.animation, reducedMotion.value));
const zoomEnabled = computed(() => settings.value.enabled && settings.value.zoom && canAnimate.value);
let intervalId: ReturnType<typeof window.setInterval> | null = null;
let removeMotionListener: (() => void) | undefined;
let stopSettingsWatch: (() => void) | undefined;

function stopRotation() {
  if (intervalId !== null) {
    window.clearInterval(intervalId);
    intervalId = null;
  }
}

function startRotation() {
  stopRotation();
  if (!rotateHomeBackground(settings.value, highContrast.value, document.hidden)) return;
  intervalId = window.setInterval(() => {
    if (!rotateHomeBackground(settings.value, highContrast.value, document.hidden)) return;
    currentIndex.value = nextHomeBackgroundIndex(currentIndex.value, slides.length, settings.value.order);
  }, settings.value.intervalSeconds * 1000);
}

onMounted(() => {
  const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  reducedMotion.value = mediaQuery.matches;
  const handler = (event: MediaQueryListEvent) => { reducedMotion.value = event.matches; };
  if (typeof mediaQuery.addEventListener === 'function') {
    mediaQuery.addEventListener('change', handler);
    removeMotionListener = () => mediaQuery.removeEventListener('change', handler);
  } else {
    mediaQuery.addListener(handler);
    removeMotionListener = () => mediaQuery.removeListener(handler);
  }
  // Reconfigure on a saved profile update or account switch, but not on unrelated preference edits.
  stopSettingsWatch = watch([
    () => settings.value.enabled, () => settings.value.intervalSeconds,
    () => settings.value.order, () => settings.value.fixedSlide, highContrast,
  ], () => {
    currentIndex.value = homeBackgroundIndex(settings.value.fixedSlide);
    startRotation();
  }, { immediate: true });
  document.addEventListener('visibilitychange', startRotation);
});

onBeforeUnmount(() => {
  stopRotation();
  stopSettingsWatch?.();
  removeMotionListener?.();
  document.removeEventListener('visibilitychange', startRotation);
});
</script>

<style>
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
  transition: opacity 3000ms ease-in-out;
  transform: none;
}

.space-home-slideshow__slide--active {
  opacity: 1;
}

.space-home-slideshow__media--zoom .space-home-slideshow__slide {
  transition: opacity 3000ms ease-in-out, transform var(--space-home-slide-duration, 30s) linear;
  transform: scale(1);
}

.space-home-slideshow__media--zoom .space-home-slideshow__slide--active {
  transform: scale(1.03);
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

html.dark:not([data-space-contrast="high"]) .space-home-slideshow {
  background: #2b3946;
}

html.dark:not([data-space-contrast="high"]) .space-home-slideshow__overlay--light {
  display: none;
}

html.dark:not([data-space-contrast="high"]) .space-home-slideshow__overlay--dark {
  display: block;
  background:
    linear-gradient(90deg, rgba(38, 51, 63, 0.94) 0%, rgba(38, 51, 63, 0.88) 28%, rgba(38, 51, 63, 0.76) 48%, rgba(38, 51, 63, 0.50) 72%, rgba(38, 51, 63, 0.28) 100%),
    linear-gradient(180deg, rgba(27, 38, 49, 0.22) 0%, rgba(27, 38, 49, 0.38) 100%);
}

html[data-space-contrast="high"] .space-home-slideshow { background: transparent; }
html[data-space-contrast="high"] .space-home-slideshow__media,
html[data-space-contrast="high"] .space-home-slideshow__overlay {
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

  html.dark:not([data-space-contrast="high"]) .space-home-slideshow__overlay--dark {
    background:
      linear-gradient(180deg, rgba(38, 51, 63, 0.93) 0%, rgba(38, 51, 63, 0.84) 42%, rgba(38, 51, 63, 0.66) 74%, rgba(38, 51, 63, 0.48) 100%);
  }
}

@media print {
  .space-home-slideshow, html.dark:not([data-space-contrast="high"]) .space-home-slideshow { background: none; }
  .space-home-slideshow__media {
    display: none;
  }
}
</style>
