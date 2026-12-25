import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  LogIn,
  UserPlus,
  ShieldCheck,
  AlertCircle,
  Lock,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const ADMIN_ROLES = new Set(['administrateur', 'president', 'tresorier', 'secretaire', 'encadrant']);

function AuthPortal({ initialMode = 'login' }) {
  const { login, verify2FA, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const fromPath = location.state?.from || null;

  const [mode, setMode] = useState(initialMode); // 'login' | 'register'

  // Login state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totpStep, setTotpStep] = useState(false);
  const [tempToken, setTempToken] = useState('');
  const [totpCode, setTotpCode] = useState('');

  // Register state
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [gender, setGender] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regPasswordConfirm, setRegPasswordConfirm] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const morphInnerRef = useRef(null);
  const [stageHeight, setStageHeight] = useState('auto');

  useEffect(() => {
    const el = morphInnerRef.current;
    if (!el) return;
    const updateHeight = () => {
      setStageHeight(`${el.offsetHeight}px`);
    };
    updateHeight();
    const ro = new ResizeObserver(updateHeight);
    ro.observe(el);
    return () => ro.disconnect();
  }, [mode, totpStep, errorMsg]);

  const switchMode = (nextMode) => {
    if (nextMode === mode) return;
    setMode(nextMode);
    setErrorMsg('');
    setTotpStep(false);
  };

  const redirectAfterAuth = (userObj) => {
    if (typeof fromPath === 'string' && fromPath.startsWith('/') && !fromPath.startsWith('//')) {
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

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    if (!phone.trim()) {
      setErrorMsg('Le numéro de téléphone est obligatoire.');
      return;
    }
    if (!birthDate) {
      setErrorMsg('La date de naissance est obligatoire.');
      return;
    }
    if (regPassword !== regPasswordConfirm) {
      setErrorMsg('Les deux mots de passe ne correspondent pas.');
      return;
    }

    setSubmitting(true);

    try {
      const res = await register({
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        email: regEmail.trim(),
        phone: phone.trim(),
        birth_date: birthDate,
        gender: gender || undefined,
        password: regPassword,
      });
      redirectAfterAuth(res?.user);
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
          <div className="eyebrow">Accès Plateforme AMP</div>
          <h1 className="display-xl mt-2">
            {mode === 'login' ? 'Connexion à votre compte' : 'Créer votre compte'}
          </h1>
          <p className="page-hero__lead">
            {mode === 'login'
              ? 'Accédez à votre Espace Membre, vos dossiers d’adhésion, vos billets QR et le planning des cours.'
              : 'Créez votre compte personnel ou parent/tuteur légal en quelques secondes. Vous pourrez ensuite adhérer ou suivre vos dossiers à tout moment.'}
          </p>
        </div>
      </section>

      <section className="section band-light">
        <div className="container" style={{ maxWidth: 560 }}>
          <div className="t4-auth-tabs" role="tablist">
            <div className={`t4-auth-glider${mode === 'register' ? ' is-register' : ''}`} aria-hidden="true" />
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login'}
              onClick={() => switchMode('login')}
              className={`t4-auth-tab-btn${mode === 'login' ? ' is-active' : ''}`}
            >
              <LogIn size={15} />
              <span>Se connecter</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              onClick={() => switchMode('register')}
              className={`t4-auth-tab-btn${mode === 'register' ? ' is-active' : ''}`}
            >
              <UserPlus size={15} />
              <span>Créer un compte</span>
            </button>
          </div>

          <div className="card card-offwhite t4-auth-card">
            <div className="t4-auth-morph-stage" style={{ height: stageHeight }}>
              <div key={mode} ref={morphInnerRef} className="t4-auth-morph-inner">
            {errorMsg && (
              <div className="alert alert-danger mb-3">
                <AlertCircle size={18} style={{ flexShrink: 0 }} />
                <span>{errorMsg}</span>
              </div>
            )}

            {mode === 'login' ? (
              !totpStep ? (
                <>
                  <form
                    onSubmit={handleLoginSubmit}
                    style={{ display: 'flex', flexDirection: 'column', gap: 18 }}
                  >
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

                    <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: -8 }}>
                      <Link
                        to="/reinitialiser-mot-de-passe"
                        style={{ fontSize: '0.84rem', color: 'var(--accent)', fontWeight: 600 }}
                      >
                        Mot de passe oublié ?
                      </Link>
                    </div>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="btn btn-primary btn-lg"
                      style={{ width: '100%' }}
                    >
                      <LogIn size={17} />
                      <span>{submitting ? 'Connexion...' : 'Se connecter'}</span>
                    </button>
                  </form>
                </>
              ) : (
                <form
                  onSubmit={handle2FASubmit}
                  style={{ display: 'flex', flexDirection: 'column', gap: 18 }}
                >
                  <div className="alert alert-info">
                    <ShieldCheck size={18} className="text-accent-light" style={{ flexShrink: 0 }} />
                    <span>
                      Double authentification (2FA) activée. Saisissez le code à 6 chiffres de votre
                      application d’authentification.
                    </span>
                  </div>

                  <label className="field">
                    <span className="field-label">Code TOTP (6 chiffres)</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]{6}"
                      maxLength={6}
                      required
                      className="input font-mono"
                      placeholder="123456"
                      value={totpCode}
                      onChange={(e) => setTotpCode(e.target.value)}
                      style={{ fontSize: '1.25rem', letterSpacing: '0.2em', textAlign: 'center' }}
                    />
                  </label>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="btn btn-primary btn-lg"
                    style={{ width: '100%' }}
                  >
                    <Lock size={16} />
                    <span>{submitting ? 'Vérification...' : 'Valider le code 2FA'}</span>
                  </button>

                  <button
                    type="button"
                    className="btn btn-sm btn-outline-light"
                    onClick={() => {
                      setTotpStep(false);
                      setTempToken('');
                      setErrorMsg('');
                    }}
                  >
                    Retour à la connexion
                  </button>
                </form>
              )
            ) : (
              <form
                onSubmit={handleRegisterSubmit}
                style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
              >
                <div className="grid grid-2" style={{ gap: 12 }}>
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
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                  />
                </label>

                <label className="field">
                  <span className="field-label">Téléphone</span>
                  <input
                    type="tel"
                    className="input"
                    required
                    placeholder="06 12 34 56 78"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </label>

                <div className="grid grid-2" style={{ gap: 12 }}>
                  <label className="field">
                    <span className="field-label">Date de naissance</span>
                    <input
                      type="date"
                      className="input"
                      required
                      value={birthDate}
                      onChange={(e) => setBirthDate(e.target.value)}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">Genre (optionnel)</span>
                    <select
                      className="select"
                      value={gender}
                      onChange={(e) => setGender(e.target.value)}
                    >
                      <option value="">Non renseigné</option>
                      <option value="homme">Homme</option>
                      <option value="femme">Femme</option>
                      <option value="autre">Autre</option>
                    </select>
                  </label>
                </div>

                <div className="grid grid-2" style={{ gap: 12 }}>
                  <label className="field">
                    <span className="field-label">Mot de passe (8 caractères min.)</span>
                    <input
                      type="password"
                      className="input"
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">Confirmer le mot de passe</span>
                    <input
                      type="password"
                      className="input"
                      required
                      minLength={8}
                      autoComplete="new-password"
                      value={regPasswordConfirm}
                      onChange={(e) => setRegPasswordConfirm(e.target.value)}
                    />
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="btn btn-primary btn-lg"
                  style={{ width: '100%' }}
                >
                  <UserPlus size={17} />
                  <span>{submitting ? 'Création du compte...' : 'Créer mon compte'}</span>
                </button>
              </form>
            )}
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

export function LoginPage() {
  return <AuthPortal initialMode="login" />;
}

export function RegisterPage() {
  return <AuthPortal initialMode="register" />;
}
