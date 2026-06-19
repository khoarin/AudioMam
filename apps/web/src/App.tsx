import { RouterProvider } from 'react-router-dom';
import { Showcase } from '@app/Showcase';
import { isShowcaseEnabled } from '@app/showcaseFlag';
import { router } from '@app/router';
import { useApplyTheme } from '@features/theme/useApplyTheme';

export default function App() {
  // Keep <html data-theme> in sync at the app root (the single theme applier).
  useApplyTheme();

  if (isShowcaseEnabled()) {
    return <Showcase />;
  }

  // React Router data router selects the shell: `/` → editor (flag-gated home) or the folder view.
  return <RouterProvider router={router} />;
}
