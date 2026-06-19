import { Moon, Sun } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@components/ui/button';
import { useThemeStore } from './themeStore';
import { useEffectiveTheme } from './useEffectiveTheme';

/** Two-state light/dark toggle (no "follow system" option — FR-003). Accessible + localized. */
export function ThemeToggle() {
  const { t } = useTranslation();
  const toggle = useThemeStore((s) => s.toggle);
  const isDark = useEffectiveTheme() === 'dark';

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-pressed={isDark}
      aria-label={isDark ? t('theme.switchToLight') : t('theme.switchToDark')}
      title={t('theme.toggle')}
      onClick={toggle}
    >
      {isDark ? <Moon /> : <Sun />}
      <span className="sr-only">{t('theme.toggle')}</span>
    </Button>
  );
}
