import { useEffect } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import Layout from './components/Layout';
import Landing from './pages/Landing';
import Cours from './pages/Cours';
import Association from './pages/Association';
import Parkour from './pages/Parkour';
import Cartes from './pages/Cartes';
import Stages from './pages/Stages';
import Boutique from './pages/Boutique';
import Adhesion from './pages/Adhesion';
import Documents from './pages/Documents';
import Contact from './pages/Contact';
import { LoginPage, RegisterPage } from './pages/AuthPages';
import VerifyEmail from './pages/VerifyEmail';
import ResetPassword from './pages/ResetPassword';
import MemberPortal from './pages/MemberPortal';
import AdminCockpit from './pages/AdminCockpit';
import { useAuth } from './context/AuthContext';
import ErrorBoundary from './components/ErrorBoundary';
import PageMeta from './components/PageMeta';
import './styles/mobile-pages.css';

function PublicLayout() {
  return (
    <Layout>
      <Outlet />
    </Layout>
  );
}

function ProtectedRoute({ children, requireAdmin = false }) {
  const { loading, isAuthenticated, isAdmin } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="app-shell" style={{ alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <div className="card" style={{ maxWidth: 420, width: '100%', textAlign: 'center' }}>
          Vérification de la session...
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/connexion" state={{ from: location.pathname }} replace />;
  }

  if (requireAdmin && !isAdmin) {
    return <Navigate to="/espace-membre" replace />;
  }

  return children;
}

function ScrollToTop() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (hash) {
      const target = document.getElementById(hash.slice(1));
      if (target) {
        target.scrollIntoView();
        return;
      }
    }
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [pathname, hash]);
  return null;
}

export default function App() {
  return (
    <ErrorBoundary>
      <PageMeta />
      <ScrollToTop />
      <Routes>
      <Route element={<PublicLayout />}>
        <Route path="/" element={<Landing />} />
        <Route path="/cours-et-tarifs" element={<Cours />} />
        <Route path="/association" element={<Association />} />
        <Route path="/cest-quoi-le-parkour" element={<Parkour />} />
        <Route path="/carte-des-spots-et-voyages" element={<Cartes />} />
        <Route path="/stages-et-evenements" element={<Stages />} />
        <Route path="/boutique" element={<Boutique />} />
        <Route path="/adhesion" element={<Adhesion />} />
        <Route path="/documents-et-rgpd" element={<Documents />} />
        <Route path="/contact-et-faq" element={<Contact />} />
        <Route path="/connexion" element={<LoginPage />} />
        <Route path="/inscription" element={<RegisterPage />} />
        <Route path="/verifier-email" element={<VerifyEmail />} />
        <Route path="/reinitialiser-mot-de-passe" element={<ResetPassword />} />
        {/* Redirections de compatibilité depuis les anciens slugs */}
        <Route path="/cours" element={<Navigate to="/cours-et-tarifs" replace />} />
        <Route path="/parkour" element={<Navigate to="/cest-quoi-le-parkour" replace />} />
        <Route path="/cartes" element={<Navigate to="/carte-des-spots-et-voyages" replace />} />
        <Route path="/stages" element={<Navigate to="/stages-et-evenements" replace />} />
        <Route path="/documents" element={<Navigate to="/documents-et-rgpd" replace />} />
        <Route path="/contact" element={<Navigate to="/contact-et-faq" replace />} />
      </Route>

      <Route
        path="/espace-membre"
        element={
          <ProtectedRoute>
            <MemberPortal />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin"
        element={
          <ProtectedRoute requireAdmin>
            <AdminCockpit />
          </ProtectedRoute>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </ErrorBoundary>
  );
}
