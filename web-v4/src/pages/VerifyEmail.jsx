import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, AlertCircle, Mail, ArrowRight } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';

export default function VerifyEmail() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const { isAuthenticated, refresh } = useAuth();
  const [state, setState] = useState({ status: 'loading', message: 'Vérification de votre adresse e-mail...' });

  useEffect(() => {
    let active = true;
    if (!token) {
      setState({ status: 'error', message: 'Lien de vérification incomplet ou manquant.' });
      return () => {
        active = false;
      };
    }

    api
      .get(`/api/auth/verify-email?token=${encodeURIComponent(token)}`)
      .then(async (res) => {
        if (!active) return;
        if (isAuthenticated) {
          try {
            await refresh();
          } catch {
            // ignore refresh failure
          }
        }
        setState({
          status: 'success',
          message: `Adresse e-mail ${res?.email || ''} confirmée avec succès !`,
        });
      })
      .catch((err) => {
        if (!active) return;
        setState({
          status: 'error',
          message: err.message || 'Ce lien de vérification est invalide ou a déjà été utilisé.',
        });
      });

    return () => {
      active = false;
    };
  }, [token, isAuthenticated, refresh]);

  return (
    <section className="section">
      <div className="container" style={{ maxWidth: 520 }}>
        <div className="card" style={{ padding: 28, textAlign: 'center' }}>
          <div style={{ display: 'inline-flex', padding: 12, borderRadius: 999, background: 'var(--bg-offwhite)', marginBottom: 14 }}>
            {state.status === 'success' ? (
              <CheckCircle2 size={28} style={{ color: '#059669' }} />
            ) : state.status === 'error' ? (
              <AlertCircle size={28} style={{ color: '#dc2626' }} />
            ) : (
              <Mail size={28} style={{ color: 'var(--accent)' }} />
            )}
          </div>
          <h1 className="display-md" style={{ margin: '0 0 8px' }}>
            Confirmation d’adresse e-mail
          </h1>
          <p className="text-muted-light" style={{ margin: '0 0 20px' }}>
            {state.message}
          </p>
          <div className="flex-row" style={{ justifyContent: 'center', gap: 10 }}>
            <Link to={isAuthenticated ? '/espace-membre' : '/connexion'} className="btn btn-primary">
              <span>{isAuthenticated ? 'Accéder à mon espace' : 'Me connecter'}</span>
              <ArrowRight size={15} />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
