import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  LogIn,
  UserPlus,
  ShieldCheck,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  KeyRound,
  ArrowRight,
  Lock,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const DEMO_ACCOUNTS = [
  {
    email: 'membre.demo@montpellier-parkour.fr',
    password: 'MembreDemo2026!',
    role: 'membre',
    title: 'Compte Membre classique',
    description: 'Consultation profil, statut dossier, documents, infos groupe',
  },
  {
    email: 'coach.admin@montpellier-parkour.fr',
    password: 'CoachAdmin2026!',
    role: 'super_admin',
    title: 'Compte Coach / Administrateur',
    description: 'Validation dossiers, pièces, gestion membres et administration',
  },
];

const ADMIN_ROLES = new Set(['super_admin', 'secretaire', 'tresoriere', 'encadrant']);

export function LoginPage() {
  const { login, verify2FA } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const fromPath = location.state?.from || null;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totpStep, setTotpStep] = useState(false);
  const [tempToken, setTempToken] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [showDemo, setShowDemo] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const redirectAfterAuth = (userObj) => {
    if (fromPath) {
      navigate(fromPath, { replace: true });
      return;
    }
    if (userObj?.role && ADMIN_ROLES.has(userObj.role)) {
      navigate('/admin', { replace: true });
    } else {
      navigate('/espace-membre', { replace: true });
    }
  };

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg('');

    try {
      const res = await login(email.trim(), password);
      if (res?.requires2fa || res?.requires2FA) {
        setTempToken(res.tempToken || '');
        setTotpStep(true);
        setTotpCode('');
      } else {
        redirectAfterAuth(res?.user);
      }
    } catch (err) {
      setErrorMsg(err.message || 'Identifiants invalides.');
    } finally {
      setSubmitting(false);
    }
  };

  const handle2FASubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg('');

    try {
      const res = await verify2FA(totpCode.trim(), tempToken);
      redirectAfterAuth(res?.user);
    } catch (err) {
      setErrorMsg(err.message || 'Code 2FA invalide.');
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemo = (acc) => {
    setEmail(acc.email);
    setPassword(acc.password);
    setErrorMsg('');
    setTotpStep(false);
    setTempToken('');
  };

  return (
    <>
      <section className="page-hero">
        <div className="container">
          <div className="eyebrow">Accès Plateforme AMP</div>
          <h1 className="display-xl mt-2">Connexion</h1>
          <p className="page-hero__lead">
            Accédez à votre Espace Membre, vos dossiers d’adhésion, vos billets QR, le planning
            des cours et le cockpit d’administration.
          </p>
        </div>
      </section>

      <section className="section band-light">
        <div className="container" style={{ maxWidth: 520 }}>
          <div className="card card-offwhite">
            {errorMsg && (
              <div className="alert alert-danger mb-3">
                <AlertCircle size={18} style={{ flexShrink: 0 }} />
                <span>{errorMsg}</span>
              </div>
            )}

            {!totpStep ? (
              <form
                onSubmit={handleLoginSubmit}
                style={{ display: 'flex', flexDirection: 'column', gap: 18 }}
              >
                <div className="flex-between">
                  <h2 className="display-md" style={{ fontSize: '1.25rem' }}>
                    Identifiants
                  </h2>
                  <span className="badge badge-accent-light font-mono">
                    <Lock size={12} />
                    <span>Session sécurisée</span>
                  </span>
                </div>

                <label className="field">
                  <span className="field-label">Adresse email</span>
                  <input
                    type="email"
                    className="input"
                    required
                    autoComplete="email"
                    placeholder="prenom.nom@exemple.fr"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </label>

                <label className="field">
                  <span className="field-label">Mot de passe</span>
                  <input
                    type="password"
                    className="input"
                    required
                    autoComplete="current-password"
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </label>

                <button
                  type="submit"
                  disabled={submitting}
                  className="btn btn-primary btn-lg"
                  style={{ width: '100%' }}
                >
                  <LogIn size={17} />
                  <span>{submitting ? 'Connexion en cours...' : 'Se connecter'}</span>
                </button>
              </form>
            ) : (
              <form
                onSubmit={handle2FASubmit}
                style={{ display: 'flex', flexDirection: 'column', gap: 18 }}
              >
                <div className="alert alert-info">
                  <ShieldCheck size={18} className="text-accent-light" style={{ flexShrink: 0 }} />
                  <span>
                    Double authentification (2FA) activée. Saisissez le code à 6 chiffres généré
                    par votre application TOTP.
                  </span>
                </div>

                <label className="field">
                  <span className="field-label">Code TOTP (6 chiffres)</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={6}
                    className="input font-mono"
                    required
                    autoFocus
                    placeholder="000000"
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)}
                    style={{ fontSize: '1.25rem', letterSpacing: '0.25em', textAlign: 'center' }}
                  />
                </label>

                <div className="flex-row" style={{ justifyContent: 'space-between' }}>
                  <button
                    type="button"
                    className="btn btn-outline-light"
                    onClick={() => {
                      setTotpStep(false);
                      setTempToken('');
                      setErrorMsg('');
                    }}
                  >
                    Retour
                  </button>
                  <button type="submit" disabled={submitting} className="btn btn-primary">
                    <ShieldCheck size={16} />
                    <span>{submitting ? 'Vérification...' : 'Valider le code 2FA'}</span>
                  </button>
                </div>
              </form>
            )}

            <div
              style={{
                marginTop: 24,
                paddingTop: 18,
                borderTop: '1px solid var(--border-light)',
              }}
              className="flex-between"
            >
              <span className="text-muted-light" style={{ fontSize: '0.9rem' }}>
                Pas encore de compte ?
              </span>
              <Link to="/inscription" className="btn btn-sm btn-outline-light">
                <UserPlus size={14} />
                <span>Créer un compte</span>
              </Link>
            </div>
          </div>

          {/* Demo Accounts Panel */}
          <div className="card card-warm mt-3" style={{ padding: 20 }}>
            <button
              type="button"
              onClick={() => setShowDemo((prev) => !prev)}
              className="flex-between"
              style={{
                width: '100%',
                background: 'transparent',
                border: 'none',
                padding: 0,
                textAlign: 'left',
              }}
            >
              <div className="flex-row">
                <KeyRound size={16} className="text-accent-light" />
                <span className="font-display" style={{ fontSize: '0.95rem', textTransform: 'uppercase' }}>
                  Comptes de démonstration temporaires
                </span>
              </div>
              {showDemo ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>

            {showDemo && (
              <div className="mt-3" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {DEMO_ACCOUNTS.map((acc) => (
                  <div
                    key={acc.email}
                    style={{
                      border: '1px solid var(--border-light)',
                      backgroundColor: 'var(--bg-white)',
                      borderRadius: 'var(--radius)',
                      padding: 14,
                    }}
                  >
                    <div className="flex-between" style={{ gap: 8 }}>
                      <strong className="font-display" style={{ fontSize: '0.95rem', color: 'var(--bg-navy)' }}>
                        {acc.title}
                      </strong>
                      <span className="badge badge-accent-light font-mono">{acc.role}</span>
                    </div>
                    <p className="text-muted-light mt-1" style={{ fontSize: '0.82rem', margin: '4px 0 8px' }}>
                      {acc.description}
                    </p>
                    <div className="font-mono text-muted-light" style={{ fontSize: '0.8rem', marginBottom: 10 }}>
                      <div>Email : <span className="text-accent-light">{acc.email}</span></div>
                      <div>Mot de passe : <span className="text-accent-light">{acc.password}</span></div>
                    </div>
                    <button
                      type="button"
                      onClick={() => fillDemo(acc)}
                      className="btn btn-sm btn-outline-light"
                      style={{ width: '100%' }}
                    >
                      <KeyRound size={14} />
                      <span>Remplir en 1 clic ({acc.title})</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    </>
  );
}

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg('');

    try {
      await register({
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        email: email.trim(),
        phone: phone.trim() || undefined,
        password,
      });
      navigate('/espace-membre', { replace: true });
    } catch (err) {
      setErrorMsg(err.message || 'Impossible de créer le compte.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <section className="page-hero">
        <div className="container">
          <div className="eyebrow">Nouveau Compte AMP</div>
          <h1 className="display-xl mt-2">Inscription</h1>
          <p className="page-hero__lead">
            Créez votre compte personnel ou parent/tuteur légal pour déposer une adhésion,
            rattacher vos enfants mineurs, réserver un stage ou commander en boutique.
          </p>
        </div>
      </section>

      <section className="section band-light">
        <div className="container" style={{ maxWidth: 560 }}>
          <div className="card card-offwhite">
            {errorMsg && (
              <div className="alert alert-danger mb-3">
                <AlertCircle size={18} style={{ flexShrink: 0 }} />
                <span>{errorMsg}</span>
              </div>
            )}

            <form
              onSubmit={handleSubmit}
              style={{ display: 'flex', flexDirection: 'column', gap: 18 }}
            >
              <div className="grid grid-2" style={{ gap: 14 }}>
                <label className="field">
                  <span className="field-label">Prénom</span>
                  <input
                    type="text"
                    className="input"
                    required
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                  />
                </label>
                <label className="field">
                  <span className="field-label">Nom</span>
                  <input
                    type="text"
                    className="input"
                    required
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                  />
                </label>
              </div>

              <label className="field">
                <span className="field-label">Adresse email</span>
                <input
                  type="email"
                  className="input"
                  required
                  autoComplete="email"
                  placeholder="prenom.nom@exemple.fr"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>

              <label className="field">
                <span className="field-label">Téléphone (optionnel)</span>
                <input
                  type="tel"
                  className="input"
                  placeholder="06 12 34 56 78"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </label>

              <label className="field">
                <span className="field-label">Mot de passe (8 caractères min.)</span>
                <input
                  type="password"
                  className="input"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="btn btn-primary btn-lg"
                style={{ width: '100%' }}
              >
                <UserPlus size={17} />
                <span>{submitting ? 'Création du compte...' : 'Créer mon compte'}</span>
                <ArrowRight size={16} />
              </button>
            </form>

            <div
              style={{
                marginTop: 24,
                paddingTop: 18,
                borderTop: '1px solid var(--border-light)',
              }}
              className="flex-between"
            >
              <span className="text-muted-light" style={{ fontSize: '0.9rem' }}>
                Déjà inscrit ?
              </span>
              <Link to="/connexion" className="btn btn-sm btn-outline-light">
                <LogIn size={14} />
                <span>Se connecter</span>
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
