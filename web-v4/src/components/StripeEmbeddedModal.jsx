import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { loadStripe } from '@stripe/stripe-js';
import { EmbeddedCheckout, EmbeddedCheckoutProvider } from '@stripe/react-stripe-js';
import { X, Lock, AlertCircle } from 'lucide-react';
import { api } from '../lib/api';

const publishableKey = import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY || '';
const stripePromise = publishableKey ? loadStripe(publishableKey) : null;

export default function StripeEmbeddedModal({
  isOpen,
  clientSecret,
  sessionId,
  title = 'Paiement sécurisé',
  subtitle = '',
  onClose,
  onCompleted,
}) {
  const [completing, setCompleting] = useState(false);
  const [error, setError] = useState('');

  const options = useMemo(() => {
    if (!clientSecret) return null;
    return {
      clientSecret,
      onComplete: async () => {
        setCompleting(true);
        setError('');
        try {
          if (sessionId) {
            await api.get(`/api/payments/session-status?session_id=${encodeURIComponent(sessionId)}`);
          }
          await onCompleted?.();
        } catch (err) {
          setError(err.message || 'Erreur lors de la confirmation du paiement.');
        } finally {
          setCompleting(false);
        }
      },
    };
  }, [clientSecret, sessionId, onCompleted]);

  if (!isOpen || !clientSecret) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: 'rgba(15, 23, 42, 0.72)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !completing) onClose?.();
      }}
    >
      <div
        className="card"
        style={{
          width: '100%',
          maxWidth: 560,
          maxHeight: '92vh',
          overflowY: 'auto',
          padding: 0,
          position: 'relative',
          background: '#fff',
          color: '#0f172a',
          borderRadius: 16,
          boxShadow: '0 25px 50px -12px rgba(0,0,0,0.35)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            padding: '16px 20px',
            borderBottom: '1px solid #e2e8f0',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Lock size={18} style={{ color: '#16a34a', flexShrink: 0 }} />
            <div>
              <div style={{ fontWeight: 700, fontSize: '1rem', lineHeight: 1.2 }}>{title}</div>
              {subtitle && (
                <div style={{ fontSize: '0.82rem', color: '#64748b', marginTop: 2 }}>{subtitle}</div>
              )}
            </div>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            disabled={completing}
            aria-label="Fermer"
            style={{ padding: 6 }}
          >
            <X size={18} />
          </button>
        </div>

        <div style={{ padding: 20 }}>
          {error && (
            <div className="alert alert-danger" style={{ marginBottom: 14, display: 'flex', gap: 8, alignItems: 'center' }}>
              <AlertCircle size={16} />
              <span>{error}</span>
            </div>
          )}

          {!stripePromise ? (
            <div className="alert alert-warning">
              Clé publique Stripe manquante : ajoute <code>VITE_STRIPE_PUBLISHABLE_KEY</code> dans le fichier{' '}
              <code>.env</code> à la racine puis redémarre le serveur frontend.
            </div>
          ) : (
            <EmbeddedCheckoutProvider stripe={stripePromise} options={options}>
              <EmbeddedCheckout />
            </EmbeddedCheckoutProvider>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
