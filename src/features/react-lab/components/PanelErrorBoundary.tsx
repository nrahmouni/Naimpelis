import React from 'react';

interface PanelErrorBoundaryProps {
  panelName: string;
  children: React.ReactNode;
  onResetPanel?: () => void;
}

interface PanelErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class PanelErrorBoundary extends React.Component<
  PanelErrorBoundaryProps,
  PanelErrorBoundaryState
> {
  public constructor(props: PanelErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  public static getDerivedStateFromError(error: Error): PanelErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Error inesperado en el panel',
    };
  }

  public override componentDidCatch(error: Error): void {
    console.error(`[ReactLab:${this.props.panelName}]`, error);
  }

  private readonly handleRecover = (): void => {
    this.setState({ hasError: false, message: '' });
    this.props.onResetPanel?.();
  };

  public override render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="flex h-full min-h-[240px] flex-col items-start justify-center gap-3 rounded-lg border border-[#EF4444]/50 bg-[#0A0A0A] p-5 text-xs text-[#F5F5F5]"
        >
          <div className="font-semibold text-[#EF4444]">
            Fallo aislado en panel: {this.props.panelName}
          </div>
          <p className="font-mono text-[11px] text-[#FCA5A5]">{this.state.message}</p>
          <button
            type="button"
            onClick={this.handleRecover}
            className="rounded border border-[#1F1F1F] bg-[#000000] px-3 py-1.5 text-xs font-medium text-[#F5F5F5] hover:border-[#404040]"
          >
            Reintentar panel
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
