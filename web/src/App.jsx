import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import Layout from './components/Layout';
import Landing from './pages/Landing';
import Cours from './pages/Cours';
import Association from './pages/Association';
import Stages from './pages/Stages';
import Boutique from './pages/Boutique';
import Adhesion from './pages/Adhesion';
import Documents from './pages/Documents';
import Contact from './pages/Contact';
import { LoginPage, RegisterPage } from './pages/AuthPages';
import MemberPortal from './pages/MemberPortal';
import AdminCockpit from './pages/AdminCockpit';
import { useAuth } from './context/AuthContext';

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

export default function App() {
  return (
    <Routes>
      <Route element={<PublicLayout />}>
        <Route path="/" element={<Landing />} />
        <Route path="/cours" element={<Cours />} />
        <Route path="/association" element={<Association />} />
        <Route path="/stages" element={<Stages />} />
        <Route path="/boutique" element={<Boutique />} />
        <Route path="/adhesion" element={<Adhesion />} />
        <Route path="/documents" element={<Documents />} />
        <Route path="/contact" element={<Contact />} />
        <Route path="/connexion" element={<LoginPage />} />
        <Route path="/inscription" element={<RegisterPage />} />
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
  );
}
