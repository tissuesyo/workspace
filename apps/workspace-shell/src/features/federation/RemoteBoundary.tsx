import { Component, type ReactNode } from "react";

interface Props {
  moduleId: string;
  version: string;
  fallback: ReactNode;
  children: ReactNode;
}

export class RemoteBoundary extends Component<Props, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: unknown) {
    const { moduleId, version } = this.props;
    console.error(
      `[module] ${moduleId}@${version} failed: ${error instanceof Error ? error.message : "unknown"}`,
    );
  }

  override render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
