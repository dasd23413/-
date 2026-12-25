/**
 * v15 P10 — 最外层 React 错误边界：任意界面渲染异常时显示可恢复页，而不是整页白屏。
 */
import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { t } from '../i18n';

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

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // 故意保留：崩溃信息只进控制台，便于线上排查
    console.error('[ui] render error:', error, info.componentStack);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div
        role="alert"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 10000,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 14,
          padding: '0 32px',
          textAlign: 'center',
          background: 'radial-gradient(120% 90% at 50% 0%, #14263b 0%, #0b1420 62%, #081018 100%)',
          color: '#eaf2fa',
          fontFamily: "'Plus Jakarta Sans', system-ui, -apple-system, 'PingFang SC', 'Microsoft YaHei', sans-serif",
        }}
      >
        <div style={{ fontSize: 20, fontWeight: 800 }}>{t('error.title')}</div>
        <div style={{ fontSize: 13, lineHeight: 1.6, color: 'rgba(234,242,250,0.62)', maxWidth: 280 }}>{t('error.hint')}</div>
        <button
          type="button"
          onClick={() => window.location.reload()}
          style={{
            marginTop: 6,
            padding: '11px 26px',
            borderRadius: 12,
            border: '1px solid rgba(255,255,255,0.18)',
            background: '#ff7a1a',
            color: '#1a0d02',
            fontSize: 15,
            fontWeight: 800,
            cursor: 'pointer',
          }}
        >
          {t('error.reload')}
        </button>
      </div>
    );
  }
}