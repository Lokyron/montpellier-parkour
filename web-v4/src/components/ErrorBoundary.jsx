import { Component } from 'react';

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, message: error?.message || 'Erreur inattendue.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            minHeight: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
            background: 'var(--bg-offwhite, #FAF8F5)',
          }}
        >
          <div className="card" style={{ maxWidth: 480, width: '100%', padding: 24, textAlign: 'center' }}>
            <h1 className="display-md" style={{ margin: '0 0 8px' }}>
              Une erreur d’affichage est survenue
            </h1>
            <p className="text-muted-light" style={{ fontSize: '0.9rem', margin: '0 0 18px' }}>
              {this.state.message}
            </p>
            <div className="flex-row" style={{ justifyContent: 'center', gap: 10 }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => window.location.reload()}
              >
                Recharger la page
              </button>
              <a href="/" className="btn btn-outline-light">
                Retour à l’accueil
              </a>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
