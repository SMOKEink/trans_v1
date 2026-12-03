import { Component, type ErrorInfo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { TriangleAlert } from 'lucide-react';
import { Button } from './ui';

// Catches a crash inside one page so the rest of the site (navbar, footer) keeps working.
// The layout wraps every page in one, keyed by the URL: changing page resets it.
interface Props {
  children: ReactNode;
}
interface State {
  hasError: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // The error is already reported by React in development; nothing to send in production.
  }

  render() {
    if (this.state.hasError) {
      return <PageError onRetry={() => this.setState({ hasError: false })} />;
    }
    return this.props.children;
  }
}

function PageError({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <div role="alert" className="mx-auto flex max-w-md flex-col items-center py-16 text-center">
      <TriangleAlert aria-hidden="true" className="mb-4 size-10 text-danger" />
      <h1 className="text-xl font-semibold">{t('errorBoundary.title')}</h1>
      <p className="mt-2 text-text">{t('errorBoundary.text')}</p>
      <Button onClick={onRetry} className="mt-6">
        {t('common.retry')}
      </Button>
    </div>
  );
}
