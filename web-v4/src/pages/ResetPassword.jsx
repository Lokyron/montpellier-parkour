import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Lock, CheckCircle2, AlertCircle, ArrowRight } from 'lucide-react';
import { api } from '../lib/api';

export default function ResetPassword() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!token) {
      setError('Lien de réinitialisation manquant.');
      return;
    }
    if (password.length < 8) {
      setError('Le mot de passe doit contenir au moins 8 caractères.');
      return;
    }
    if (password !== confirm) {
      setError('Les mots de passe ne correspondent pas.');
      return;
    }
    setBusy(true);
    try {
      await api.post('/api/auth/reset-password', { token, password });
      setDone(true);
    } catch (err) {
      setError(err.message || 'Lien invalide ou expiré.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="section">
      <div className="container" style={{ maxWidth: 480 }}>
        <div className="card" style={{ padding: 28 }}>
          <h1 className="display-md" style={{ margin: '0 0 8px' }}>
            Nouveau mot de passe
          </h1>
          {done ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="alert alert-success">
                <CheckCircle2 size={18} />
                <span>Mot de passe mis à jour avec succès !</span>
              </div>
              <Link to="/connexion" className="btn btn-primary">
                <span>Me connecter</span>
                <ArrowRight size={15} />
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {error && (
                <div className="alert alert-danger">
                  <AlertCircle size={18} />
                  <span>{error}</span>
                </div>
              )}
              <label className="field">
                <span className="field-label">Nouveau mot de passe (min. 8 caractères)</span>
                <input
                  type="password"
                  className="input"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
              <label className="field">
                <span className="field-label">Confirmer le mot de passe</span>
                <input
                  type="password"
                  className="input"
                  required
                  minLength={8}
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                />
              </label>
              <button type="submit" disabled={busy} className="btn btn-primary">
                <Lock size={15} />
                <span>{busy ? 'Enregistrement...' : 'Valider le nouveau mot de passe'}</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
