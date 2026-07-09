import { Component, type ErrorInfo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle } from 'lucide-react';

/**
 * Contains any editor fault (decode, render, or store error) to the Editor panel (Sprint 15, feature
 * 023, FR-018) so it never unmounts or blocks the surrounding shell (browse / import / metadata /
 * search). Shows a localized, non-alarming fallback with a Retry that remounts the editor subtree.
 */

function EditorErrorFallback({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <div
      role="alert"
      data-slot="editor-error"
      className="text-muted-foreground flex h-full min-h-0 flex-1 flex-col items-center justify-center gap-2 p-6 text-center"
    >
      <AlertTriangle className="text-state-record size-8" aria-hidden />
      <p className="text-foreground text-sm font-medium">{t('editor.error.title')}</p>
      <p className="text-xs">{t('editor.error.detail')}</p>
      <button
        type="button"
        onClick={onRetry}
        className="ring-border hover:bg-editor-surface-2 mt-1 rounded-md px-3 py-1 text-xs ring-1"
      >
        {t('editor.error.retry')}
      </button>
    </div>
  );
}

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
}

export class EditorErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Fault is contained here; a later sprint can forward this to the observability sink.
  }

  private readonly retry = () => this.setState({ hasError: false });

  render(): ReactNode {
    if (this.state.hasError) return <EditorErrorFallback onRetry={this.retry} />;
    return this.props.children;
  }
}
