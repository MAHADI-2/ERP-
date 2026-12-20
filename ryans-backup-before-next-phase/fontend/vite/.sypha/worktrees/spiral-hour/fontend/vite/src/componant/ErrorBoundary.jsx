import { Component } from "react";

export default class ErrorBoundary extends Component {
  state = { hasError: false, error: null };

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error("ErrorBoundary caught:", error, errorInfo);
  }

  reset = () => this.setState({ hasError: false, error: null });

  render() {
    if (this.state.hasError) {
      const fallback = this.props.fallback ?? (
        <div className="max-w-md mx-auto px-4 py-20 text-center rounded-2xl border border-rose-200 bg-rose-50 p-6">
          <p className="text-sm text-rose-700 mb-4">A section failed to load.</p>
          <button
            onClick={this.reset}
            className="px-4 py-2 bg-[#0b132b] text-white rounded-lg text-sm font-medium hover:bg-[#111827]"
          >
            Refresh
          </button>
        </div>
      );
      return <div className="w-full">{fallback}</div>;
    }
    return this.props.children;
  }
}
