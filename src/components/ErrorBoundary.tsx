import { Component, type ReactNode } from 'react';
import { getLanguage, translate } from '../lib/i18n';

/** Keeps a failure inside its own part of the page; the rest of Ritm goes on working. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    const language = getLanguage();
    return (
      <div className="startup">
        <div className="startup-card">
          <h1>{translate(language, 'Не удалось открыть экран')}</h1>
          <p>
            {translate(
              language,
              'Ваши данные сохранены на сервере. Обновите страницу, чтобы продолжить.',
            )}
          </p>
          <button className="button button-primary" onClick={() => window.location.reload()}>
            {translate(language, 'Обновить страницу')}
          </button>
        </div>
      </div>
    );
  }
}
