import { Component } from 'react';

/** Last-resort boundary: a render crash must show a recoverable message,
 *  never a blank page. Keyed by route in App so navigating away resets it. */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    // Keep the failure visible in the console for diagnosis.
    console.error('Page crashed:', error, info?.componentStack || '');
    if (/dynamically imported module|ChunkLoadError|Loading chunk/i.test(String(error?.message || error))) {
      try {
        if (!sessionStorage.getItem('feasy-chunk-reload')) {
          sessionStorage.setItem('feasy-chunk-reload', '1');
          window.location.reload();
        }
      } catch { /* ignore */ }
    }
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div
        role="alert"
        style={{
          minHeight: '60vh', display: 'grid', placeItems: 'center', padding: 24,
          color: 'var(--text, #eef1ff)', textAlign: 'center',
        }}
      >
        <div style={{ maxWidth: 440 }}>
          <h2 style={{ margin: '0 0 8px', fontSize: 22 }}>This page hit a snag</h2>
          <p style={{ margin: '0 0 20px', color: 'var(--text-dim, #a7b0d0)', lineHeight: 1.6 }}>
            Something went wrong while loading this screen. Your data is safe —
            reload the page, or head back home and try again.
          </p>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{
                padding: '11px 20px', borderRadius: 12, border: 0, cursor: 'pointer',
                background: 'linear-gradient(135deg,#6e7bf2,#8b5cf6)', color: '#fff',
                fontWeight: 700, fontSize: 14,
              }}
            >
              Reload page
            </button>
            <a
              href="/"
              style={{
                padding: '11px 20px', borderRadius: 12, textDecoration: 'none',
                border: '1px solid var(--border, rgba(148,163,255,.25))',
                color: 'inherit', fontWeight: 700, fontSize: 14,
              }}
            >
              Go home
            </a>
          </div>
        </div>
      </div>
    );
  }
}
