import React, { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

class ErrorBoundary extends React.Component<any, any> {
  constructor(props: any) {
    super(props);
    this.state = { hasError: false, error: "", info: "" };
  }

  static getDerivedStateFromError(error: any) {
    return { hasError: true, error: error.toString(), info: "" };
  }

  componentDidCatch(error: any, errorInfo: any) {
    this.setState({ info: errorInfo.componentStack });
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ backgroundColor: 'darkred', color: 'white', padding: '20px', minHeight: '100vh', zIndex: 99999, position: 'fixed', left: 0, top: 0, width: '100%', height: '100%', overflow: 'auto' }}>
          <h2>React Validation Error</h2>
          <pre>{this.state.error}</pre>
          <pre style={{ fontSize: '10px' }}>{this.state.info}</pre>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
