import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Uncaught app error:', error, info);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div
          className="min-h-screen flex items-center justify-center p-6"
          style={{ background: 'var(--bg)' }}
        >
          <div className="max-w-md w-full f-card p-8 shadow-2xl">
            <div className="flex items-center gap-3 mb-4">
              <img
                src="/assets/aistudio/swiss-neo-icon-light-transparent_a1e1d96a.png"
                alt="Class-Sarthi"
                className="w-9 h-9 object-contain shrink-0"
              />
              <div className="flex items-center gap-2 text-[#F87171]">
                <AlertTriangle className="w-5 h-5 shrink-0" aria-hidden="true" />
                <h1 className="text-lg font-semibold">Something went wrong</h1>
              </div>
            </div>
            <p className="text-sm mb-6 break-words" style={{ color: 'var(--mute)' }}>
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="f-btn f-btn-hot text-sm whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              Reload Portal
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
