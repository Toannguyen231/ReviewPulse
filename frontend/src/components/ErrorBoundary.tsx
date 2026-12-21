import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, Home, RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
  scope?: 'page' | 'section';
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Log concise error summary for operators without exposing internals in the UI.
    console.error('[ReviewPulse ErrorBoundary]', error.name, info.componentStack?.slice(0, 300));
  }

  private handleRetry = () => {
    this.setState({ hasError: false });
    this.props.onReset?.();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const isPage = this.props.scope === 'page';

    return (
      <div
        role="alert"
        className={
          isPage
            ? 'flex min-h-screen items-center justify-center bg-[var(--color-background)] p-4'
            : 'rounded-2xl border border-red-200 bg-white p-6 text-center shadow-xs sm:p-8'
        }
      >
        <div className={isPage ? 'w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm' : 'mx-auto max-w-md'}>
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-red-50 text-red-700">
            <AlertTriangle className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="text-base font-bold text-slate-900 sm:text-lg">
            {isPage ? 'Đã xảy ra sự cố hiển thị' : 'Không thể hiển thị mục này'}
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
            Có thể dữ liệu vừa cập nhật hoặc kết nối mạng bị gián đoạn khi tải giao diện. Dữ liệu báo cáo của shop vẫn an toàn.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={this.handleRetry}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[var(--color-primary)] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-900 sm:text-sm"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>Thử tải lại</span>
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 sm:text-sm"
            >
              <Home className="h-4 w-4" aria-hidden="true" />
              <span>Tải mới trang</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
