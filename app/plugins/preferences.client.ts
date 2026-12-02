import { resolveGlassSettings } from '~~/shared/utils/space-glass-settings';
export default defineNuxtPlugin(() => {
  const colorMode = useColorMode();
  const { user, loggedIn } = useUserSession();
  const { preferences, load } = useUserPreferences();

  // Начинаем менять состояние после завершения гидратации.
  onNuxtReady(() => {
    watch(
      () => loggedIn.value ? user.value?.id : null,
      () => {
        void load();
      },
      { immediate: true },
    );

    watch(
      () => preferences.value.display,
      (value) => {
        colorMode.preference =
          value.contrast === 'high' ? 'light' : value.theme;

        const root = document.documentElement;

        root.dataset.spaceContrast = value.contrast;
        root.dataset.spaceText = value.textSize;
        root.dataset.spaceDensity = value.density;
        root.dataset.spacePalette = value.palette;
        root.dataset.spaceGlass = value.glassStyle;
        // SPACE_ERGONOMICS_STAGE7_V1
        const glass = resolveGlassSettings(value.glassStyle, value.glassTransparency, value.glassBlur);
        root.style.setProperty('--space-glass-opacity', `${100 - glass.transparency}%`);
        root.style.setProperty('--space-glass-blur', `${glass.blur}px`);
      },
      { immediate: true, deep: true },
    );
  });
});