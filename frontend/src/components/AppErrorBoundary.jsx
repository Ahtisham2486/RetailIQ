import { Component } from 'react';

export default class AppErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error, info) {
    console.error('RetailIQ render failure', { error: error.message, componentStack: info.componentStack });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="fatal-error">
        <span>RETAILIQ / RUNTIME INTERRUPTED</span>
        <h1>The workspace could not be rendered.</h1>
        <p>Reload the application. If the problem continues, use a fresh session or contact support.</p>
        <button type="button" onClick={() => window.location.reload()}>Reload workspace</button>
      </main>
    );
  }
}
