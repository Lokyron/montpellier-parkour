import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Users,
  FileCheck2,
  Calendar,
  Ticket,
  ShoppingBag,
  Tag,
  Mail,
  Download,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Plus,
  Trash2,
  QrCode,
  RefreshCw,
  ShieldAlert,
  MapPin,
  Clock,
  Pencil,
  Sliders,
  Save,
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import AppShell from '../components/AppShell';

const ADMIN_TABS = [
  {
    id: 'overview',
    label: 'Tableau de bord',
    icon: BarChart3,
    roles: ['super_admin', 'secretaire', 'tresoriere'],
  },
  {
    id: 'pricing',
    label: 'Tarifs & Réglages',
    icon: Sliders,
    roles: ['super_admin', 'secretaire', 'tresoriere'],
  },
  {
    id: 'planning',
    label: 'Planning & Appel',
    icon: Calendar,
    roles: ['super_admin', 'secretaire', 'encadrant'],
  },
  {
    id: 'dossiers',
    label: 'Dossiers & Pièces',
    icon: FileCheck2,
    roles: ['super_admin', 'secretaire'],
  },
  {
    id: 'members',
    label: 'Membres & Rôles',
    icon: Users,
    roles: ['super_admin', 'secretaire', 'tresoriere'],
  },
  {
    id: 'events',
    label: 'Événements & Check-in',
    icon: Ticket,
    roles: ['super_admin', 'secretaire'],
  },
  {
    id: 'shop',
    label: 'Boutique & Commandes',
    icon: ShoppingBag,
    roles: ['super_admin', 'secretaire', 'tresoriere'],
  },
  {
    id: 'promos',
    label: "Promos & Pass'Sport",
    icon: Tag,
    roles: ['super_admin', 'secretaire', 'tresoriere'],
  },
  {
    id: 'brevo',
    label: 'Brevo & RGPD',
    icon: Mail,
    roles: ['super_admin', 'secretaire'],
  },
];

const ROLES_LIST = ['super_admin', 'secretaire', 'tresoriere', 'encadrant', 'membre'];

const OFFICIAL_EVENT_PHOTOS = [
  { label: 'Stage & Initiation', url: '/assets/official/activite-initiation.jpg' },
  { label: 'Démonstration Parkour', url: '/assets/official/activite-demo.jpg' },
  { label: 'Cours Collectif', url: '/assets/official/activite-cours.jpg' },
  { label: 'Hero Parkour Montpellier', url: '/assets/official/hero-parkour.jpg' },
  { label: 'Groupe AMP', url: '/assets/official/groupe-amp.jpg' },
  { label: 'Cours 10-14 ans', url: '/assets/official/cours-10-14-1.jpg' },
  { label: 'Histoire du Parkour', url: '/assets/official/parkour-histoire.jpg' },
];

function formatEuros(cents) {
  return `${((Number(cents) || 0) / 100).toFixed(2).replace('.', ',')} €`;
}

export default function AdminCockpit() {
  const { user } = useAuth();
  const role = user?.role || 'membre';

  const allowedTabs = useMemo(
    () => ADMIN_TABS.filter((t) => t.roles.includes(role)),
    [role]
  );

  const [activeTab, setActiveTab] = useState(() => allowedTabs[0]?.id || 'planning');
  const [feedback, setFeedback] = useState({ type: '', text: '' });
  const [loading, setLoading] = useState(false);

  // Data states
  const [stats, setStats] = useState(null);
  const [members, setMembers] = useState([]);
  const [dossiers, setDossiers] = useState([]);
  const [dossierFilter, setDossierFilter] = useState('');
  const [reviewNotes, setReviewNotes] = useState({});

  const [courseGroups, setCourseGroups] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [sessionForm, setSessionForm] = useState({
    id: null,
    group_id: '',
    title: '',
    session_date: '',
    start_time: '18:30',
    end_time: '20:00',
    location_type: 'outdoor',
    meeting_point: '',
    notes: '',
  });
  const [attendanceModal, setAttendanceModal] = useState(null);
  const [attendanceDraft, setAttendanceDraft] = useState({});

  const [events, setEvents] = useState([]);
  const [eventForm, setEventForm] = useState({
    title: '',
    event_type: 'stage',
    start_date: '',
    end_date: '',
    location: '',
    description: '',
    capacity: 30,
    isPaid: true,
    price_member_eur: 15,
    price_non_member_eur: 25,
    family_discount_percent: 20,
    requires_authorization: true,
    image_url: '/assets/official/activite-demo.jpg',
  });
  const [checkinCode, setCheckinCode] = useState('');
  const [checkinResult, setCheckinResult] = useState(null);

  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [productForm, setProductForm] = useState({
    name: '',
    category: 'textile',
    description: '',
    price_eur: 20,
    variant_label: 'M',
    variant_stock: 10,
  });

  const [promos, setPromos] = useState([]);
  const [promoForm, setPromoForm] = useState({
    code: '',
    kind: 'promo',
    discount_type: 'fixed',
    discount_value: 1000,
    max_uses: '',
    valid_from: '',
    expires_at: '',
    active: true,
  });

  const [emailLogs, setEmailLogs] = useState([]);
  const [rgpdSeason, setRgpdSeason] = useState('');
  const [rgpdTypes, setRgpdTypes] = useState(['medical', 'photo']);

  // Pricing & Settings state
  const [pricingGroups, setPricingGroups] = useState([]);
  const [groupDrafts, setGroupDrafts] = useState({});
  const [newGroupForm, setNewGroupForm] = useState({
    name: '',
    age_category: 'all',
    level: 'tous',
    priceEuros: '150',
    description: '',
  });
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [adminSettings, setAdminSettings] = useState({
    stripe_pass_fees: false,
    current_season: '2026-2027',
  });
  const [seasonDraft, setSeasonDraft] = useState('2026-2027');
  const [savingGroupId, setSavingGroupId] = useState(null);
  const [deletingGroupId, setDeletingGroupId] = useState(null);
  const [savingSettings, setSavingSettings] = useState(false);

  useEffect(() => {
    if (!allowedTabs.some((t) => t.id === activeTab) && allowedTabs.length > 0) {
      setActiveTab(allowedTabs[0].id);
    }
  }, [allowedTabs, activeTab]);

  const loadTabData = useCallback(async (tabId) => {
    setLoading(true);
    try {
      if (tabId === 'overview') {
        const [statsRes, ordRes, prodRes, dosRes, sessRes, evRes] = await Promise.all([
          api.get('/api/admin/stats'),
          ['super_admin', 'secretaire', 'tresoriere'].includes(role)
            ? api.get('/api/admin/orders').catch(() => ({ orders: [] }))
            : Promise.resolve({ orders: [] }),
          api.get('/api/shop/products').catch(() => ({ products: [] })),
          ['super_admin', 'secretaire'].includes(role)
            ? api.get('/api/admin/dossiers').catch(() => ({ dossiers: [] }))
            : Promise.resolve({ dossiers: [] }),
          api.get('/api/planning/sessions?upcoming=1').catch(() => ({ sessions: [] })),
          api.get('/api/events?all=1').catch(() => ({ events: [] })),
        ]);
        setStats(statsRes);
        setOrders(ordRes?.orders || []);
        setProducts(prodRes?.products || []);
        setDossiers(dosRes?.dossiers || []);
        setSessions(sessRes?.sessions || []);
        setEvents(evRes?.events || []);
      } else if (tabId === 'pricing') {
        const [cgRes, setRes] = await Promise.all([
          api.get('/api/admin/course-groups'),
          api.get('/api/admin/settings').catch(() => null),
        ]);
        const groups = cgRes?.course_groups || [];
        setPricingGroups(groups);
        const drafts = {};
        for (const g of groups) {
          drafts[g.id] = {
            name: g.name || '',
            age_category: g.age_category || 'all',
            level: g.level || 'tous',
            priceEuros: ((Number(g.annual_price_cents) || 0) / 100).toFixed(2),
            description: g.description || '',
          };
        }
        setGroupDrafts(drafts);
        if (setRes?.settings) {
          setAdminSettings(setRes.settings);
          setSeasonDraft(setRes.settings.current_season || '2026-2027');
        }
      } else if (tabId === 'members') {
        const res = await api.get('/api/admin/members');
        setMembers(res?.members || []);
      } else if (tabId === 'dossiers') {
        const q = dossierFilter ? `?status=${encodeURIComponent(dossierFilter)}` : '';
        const res = await api.get(`/api/admin/dossiers${q}`);
        setDossiers(res?.dossiers || []);
      } else if (tabId === 'planning') {
        const [ov, sess] = await Promise.all([
          api.get('/api/public/overview'),
          api.get('/api/planning/sessions'),
        ]);
        const groups = ov?.course_groups || [];
        setCourseGroups(groups);
        setSessions(sess?.sessions || []);
        if (groups.length && !sessionForm.group_id) {
          setSessionForm((p) => ({ ...p, group_id: String(groups[0].id) }));
        }
      } else if (tabId === 'events') {
        const res = await api.get('/api/events?all=1');
        setEvents(res?.events || []);
      } else if (tabId === 'shop') {
        const [prodRes, ordRes] = await Promise.all([
          api.get('/api/shop/products'),
          api.get('/api/admin/orders'),
        ]);
        setProducts(prodRes?.products || []);
        setOrders(ordRes?.orders || []);
      } else if (tabId === 'promos') {
        const res = await api.get('/api/admin/promos');
        setPromos(res?.promos || []);
      } else if (tabId === 'brevo') {
        const res = await api.get('/api/admin/email-logs');
        setEmailLogs(res?.logs || []);
      }
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message || 'Erreur de chargement.' });
    } finally {
      setLoading(false);
    }
  }, [dossierFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    loadTabData(activeTab);
  }, [activeTab, loadTabData]);

  // Handlers
  const handleToggleStripeFees = async () => {
    const currentVal = stats?.settings?.stripe_pass_fees ?? adminSettings.stripe_pass_fees;
    try {
      const next = !currentVal;
      const res = await api.put('/api/admin/settings', { stripe_pass_fees: next });
      if (res?.settings) {
        setAdminSettings(res.settings);
        setStats((prev) => (prev ? { ...prev, settings: res.settings } : prev));
      }
      setFeedback({
        type: 'success',
        text: `Frais Stripe ${next ? 'répercutés sur les payeurs' : 'absorbés par l’AMP'}.`,
      });
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message });
    }
  };

  const handleCreateCourseGroup = async (e) => {
    e.preventDefault();
    setCreatingGroup(true);
    setFeedback({ type: '', text: '' });
    try {
      const parsedEuros = Number(String(newGroupForm.priceEuros).replace(',', '.'));
      if (Number.isNaN(parsedEuros) || parsedEuros < 0) {
        throw new Error('Tarif annuel invalide.');
      }
      await api.post('/api/admin/course-groups', {
        name: newGroupForm.name.trim(),
        age_category: newGroupForm.age_category,
        level: newGroupForm.level,
        annual_price_cents: Math.round(parsedEuros * 100),
        description: newGroupForm.description.trim() || null,
      });
      setFeedback({ type: 'success', text: 'Nouvelle formule créée.' });
      setNewGroupForm({
        name: '',
        age_category: 'all',
        level: 'tous',
        priceEuros: '150',
        description: '',
      });
      await loadTabData('pricing');
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message || 'Erreur lors de la création.' });
    } finally {
      setCreatingGroup(false);
    }
  };

  const handleSaveCourseGroup = async (groupId) => {
    const draft = groupDrafts[groupId];
    if (!draft) return;
    setSavingGroupId(groupId);
    setFeedback({ type: '', text: '' });
    try {
      const parsedEuros = Number(String(draft.priceEuros).replace(',', '.'));
      if (Number.isNaN(parsedEuros) || parsedEuros < 0) {
        throw new Error('Tarif annuel invalide.');
      }
      const priceCents = Math.round(parsedEuros * 100);
      await api.put(`/api/admin/course-groups/${groupId}`, {
        name: draft.name,
        age_category: draft.age_category,
        level: draft.level,
        annual_price_cents: priceCents,
        description: draft.description,
      });
      setFeedback({ type: 'success', text: 'Formule et tarif du groupe mis à jour.' });
      await loadTabData('pricing');
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message || 'Erreur lors de la mise à jour.' });
    } finally {
      setSavingGroupId(null);
    }
  };

  const handleDeleteCourseGroup = async (groupId) => {
    setDeletingGroupId(groupId);
    setFeedback({ type: '', text: '' });
    try {
      await api.del(`/api/admin/course-groups/${groupId}`);
      setFeedback({ type: 'success', text: 'Formule supprimée.' });
      await loadTabData('pricing');
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message || 'Impossible de supprimer cette formule.' });
    } finally {
      setDeletingGroupId(null);
    }
  };

  const handleSaveSeason = async (e) => {
    e.preventDefault();
    setSavingSettings(true);
    setFeedback({ type: '', text: '' });
    try {
      const res = await api.put('/api/admin/settings', {
        current_season: seasonDraft.trim(),
      });
      if (res?.settings) {
        setAdminSettings(res.settings);
        setStats((prev) => (prev ? { ...prev, settings: res.settings } : prev));
      }
      setFeedback({ type: 'success', text: `Saison active mise à jour (${seasonDraft.trim()}).` });
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message || 'Erreur mise à jour saison.' });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleChangeRole = async (memberId, newRole) => {
    try {
      await api.put(`/api/admin/members/${memberId}/role`, { role: newRole });
      setFeedback({ type: 'success', text: 'Rôle mis à jour.' });
      await loadTabData('members');
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message });
    }
  };

  const handleReviewDoc = async (membershipId, documentId, status) => {
    try {
      const note = reviewNotes[`doc-${documentId}`] || '';
      await api.put(`/api/admin/dossiers/${membershipId}/review`, {
        document_id: documentId,
        status,
        review_note: note || undefined,
      });
      setFeedback({ type: 'success', text: `Pièce ${status === 'approved' ? 'validée' : 'refusée'}.` });
      await loadTabData('dossiers');
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message });
    }
  };

  const handleReviewDossier = async (membershipId, status) => {
    try {
      const note = reviewNotes[`dos-${membershipId}`] || '';
      await api.put(`/api/admin/dossiers/${membershipId}/review`, {
        status,
        review_note: note || undefined,
      });
      setFeedback({ type: 'success', text: 'Statut du dossier mis à jour.' });
      await loadTabData('dossiers');
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message });
    }
  };

  const handleSaveSession = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        group_id: Number(sessionForm.group_id),
        title: sessionForm.title,
        session_date: sessionForm.session_date,
        start_time: sessionForm.start_time,
        end_time: sessionForm.end_time,
        location_type: sessionForm.location_type,
        meeting_point: sessionForm.meeting_point,
        notes: sessionForm.notes || null,
      };
      if (sessionForm.id) {
        await api.put(`/api/planning/sessions/${sessionForm.id}`, payload);
        setFeedback({ type: 'success', text: 'Séance mise à jour.' });
      } else {
        await api.post('/api/planning/sessions', payload);
        setFeedback({ type: 'success', text: 'Séance publiée au planning.' });
      }
      setSessionForm({
        id: null,
        group_id: courseGroups[0] ? String(courseGroups[0].id) : '',
        title: '',
        session_date: '',
        start_time: '18:30',
        end_time: '20:00',
        location_type: 'outdoor',
        meeting_point: '',
        notes: '',
      });
      await loadTabData('planning');
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message });
    }
  };

  const handleDeleteSession = async (id) => {
    try {
      await api.del(`/api/planning/sessions/${id}`);
      setFeedback({ type: 'success', text: 'Séance supprimée.' });
      await loadTabData('planning');
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message });
    }
  };

  const openAttendance = async (sessionId) => {
    try {
      const res = await api.get(`/api/planning/sessions/${sessionId}/attendance`);
      const draft = {};
      for (const a of res.attendance || []) {
        const key = a.minor_id ? `minor-${a.minor_id}` : `user-${a.user_id}`;
        draft[key] = a.status;
      }
      setAttendanceDraft(draft);
      setAttendanceModal(res);
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message });
    }
  };

  const handleSaveAttendance = async () => {
    if (!attendanceModal) return;
    const entries = (attendanceModal.roster || [])
      .map((r) => {
        const key = r.minor_id ? `minor-${r.minor_id}` : `user-${r.user_id}`;
        const status = attendanceDraft[key];
        if (!status) return null;
        return {
          user_id: r.user_id,
          minor_id: r.minor_id || null,
          status,
        };
      })
      .filter(Boolean);

    if (entries.length === 0) {
      setFeedback({ type: 'danger', text: 'Sélectionnez au moins un statut de présence.' });
      return;
    }

    try {
      await api.post(`/api/planning/sessions/${attendanceModal.session.id}/attendance`, {
        entries,
      });
      setAttendanceModal(null);
      setFeedback({ type: 'success', text: 'Feuille d’appel enregistrée.' });
      await loadTabData('planning');
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message });
    }
  };

  const handleCreateEvent = async (e) => {
    e.preventDefault();
    try {
      await api.post('/api/admin/events', {
        title: eventForm.title,
        event_type: eventForm.event_type,
        start_date: eventForm.start_date,
        end_date: eventForm.end_date || eventForm.start_date,
        location: eventForm.location,
        description: eventForm.description || null,
        capacity: Number(eventForm.capacity),
        price_member_cents: eventForm.isPaid
          ? Math.round(Number(eventForm.price_member_eur) * 100)
          : 0,
        price_non_member_cents: eventForm.isPaid
          ? Math.round(Number(eventForm.price_non_member_eur) * 100)
          : 0,
        family_discount_percent: eventForm.isPaid
          ? Number(eventForm.family_discount_percent)
          : 0,
        requires_authorization: eventForm.requires_authorization,
        image_url: eventForm.image_url?.trim() || null,
      });
      setFeedback({ type: 'success', text: 'Événement créé.' });
      setEventForm((p) => ({ ...p, title: '', location: '', description: '' }));
      await loadTabData('events');
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message });
    }
  };

  const handleCheckin = async (e) => {
    e.preventDefault();
    setCheckinResult(null);
    try {
      const res = await api.post('/api/events/checkin', {
        ticket_code: checkinCode.trim().toUpperCase(),
      });
      setCheckinResult(res);
      setCheckinCode('');
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message });
    }
  };

  const handleCreateProduct = async (e) => {
    e.preventDefault();
    try {
      await api.post('/api/admin/products', {
        name: productForm.name,
        category: productForm.category,
        description: productForm.description || null,
        price_cents: Math.round(Number(productForm.price_eur) * 100),
        variants: [
          {
            label: productForm.variant_label,
            stock: Number(productForm.variant_stock),
          },
        ],
      });
      setFeedback({ type: 'success', text: 'Produit ajouté au catalogue.' });
      setProductForm((p) => ({ ...p, name: '', description: '' }));
      await loadTabData('shop');
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message });
    }
  };

  const handleOrderStatus = async (orderId, status) => {
    try {
      await api.put(`/api/admin/orders/${orderId}/status`, { status });
      setFeedback({ type: 'success', text: `Commande #${orderId} mise à jour (${status}).` });
      await loadTabData(activeTab === 'overview' ? 'overview' : 'shop');
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message });
    }
  };

  const handleCreatePromo = async (e) => {
    e.preventDefault();
    try {
      await api.post('/api/admin/promos', {
        code: promoForm.code.trim().toUpperCase(),
        kind: promoForm.kind,
        discount_type: promoForm.discount_type,
        discount_value: Number(promoForm.discount_value),
        max_uses: promoForm.max_uses ? Number(promoForm.max_uses) : null,
        valid_from: promoForm.valid_from || null,
        expires_at: promoForm.expires_at || null,
        active: promoForm.active,
      });
      setFeedback({ type: 'success', text: 'Code promo créé.' });
      setPromoForm((p) => ({
        ...p,
        code: '',
        max_uses: '',
        valid_from: '',
        expires_at: '',
        active: true,
      }));
      await loadTabData('promos');
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message });
    }
  };

  const handleTogglePromo = async (promo) => {
    try {
      await api.put(`/api/admin/promos/${promo.id}`, { active: !promo.active });
      await loadTabData('promos');
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message });
    }
  };

  const handleDeletePromo = async (promoId) => {
    try {
      await api.del(`/api/admin/promos/${promoId}`);
      setFeedback({ type: 'success', text: 'Code promo supprimé.' });
      await loadTabData('promos');
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message });
    }
  };

  const handleBrevoSync = async () => {
    try {
      const res = await api.post('/api/admin/brevo/sync');
      setFeedback({
        type: 'success',
        text: `Synchronisation Brevo terminée (${res.syncedCount ?? res.count ?? 'OK'} contacts, mode ${res.mode || 'dry_run'}).`,
      });
      await loadTabData('brevo');
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message });
    }
  };

  const handleRgpdPurge = async () => {
    try {
      const res = await api.post('/api/admin/rgpd/purge', {
        doc_types: rgpdTypes,
        season: rgpdSeason.trim() || undefined,
      });
      setFeedback({
        type: 'success',
        text: `Purge RGPD effectuée : ${res.purgedCount} entrée(s) supprimée(s), ${res.deletedFilesCount} fichier(s) effacé(s).`,
      });
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message });
    }
  };

  return (
    <AppShell
      mode="admin"
      tabs={allowedTabs}
      activeTab={activeTab}
      onTabChange={(tabId) => {
        setActiveTab(tabId);
        setFeedback({ type: '', text: '' });
      }}
      statusIndicator={
        <div className="flex-row">
          <span className="app-topbar__status-pill">
            <span className="app-topbar__status-dot" />
            <span>Rôle : {role}</span>
          </span>
          {(role === 'super_admin' || role === 'tresoriere') && (
            <a href="/api/admin/finance/export" className="btn btn-primary btn-sm">
              <Download size={14} />
              <span>Export CSV</span>
            </a>
          )}
        </div>
      }
    >
      {feedback.text && (
        <div
          className={`alert ${
            feedback.type === 'success' ? 'alert-success' : 'alert-danger'
          } mb-3`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 size={18} style={{ flexShrink: 0 }} />
          ) : (
            <AlertCircle size={18} style={{ flexShrink: 0 }} />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {loading && <div className="card mb-3">Chargement des données...</div>}

      {/* TAB: OVERVIEW */}
      {activeTab === 'overview' && stats && (() => {
        const actionableOrders = orders.filter((o) => ['paid', 'ready_pickup'].includes(o.status));
        const lowStockAlerts = [];
        for (const p of products) {
          for (const v of p.variants || []) {
            if (Number(v.stock) <= 5) {
              lowStockAlerts.push({ productName: p.name, variantLabel: v.label, stock: v.stock, id: v.id });
            }
          }
        }
        const pendingDossiersList = dossiers.filter((d) =>
          ['draft', 'pending_docs', 'pending_payment'].includes(d.status)
        );
        const upcomingPaidEvents = events.filter((ev) => Number(ev.active) !== 0);

        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
            {/* Top Executive KPI Strip */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
                gap: 16,
              }}
            >
              <div className="card">
                <div className="font-mono text-muted-light" style={{ fontSize: '0.72rem' }}>
                  ADHÉRENTS ACTIFS
                </div>
                <div className="font-mono mt-1" style={{ fontSize: '1.8rem', fontWeight: 700 }}>
                  {stats.active_memberships}
                </div>
                <div className="text-muted-light" style={{ fontSize: '0.8rem' }}>
                  {stats.total_users} compte(s) inscrit(s)
                </div>
              </div>

              <div className="card card-dark">
                <div className="font-mono text-muted-dark" style={{ fontSize: '0.72rem' }}>
                  RECETTES TOTALES
                </div>
                <div className="font-mono text-accent mt-1" style={{ fontSize: '1.8rem', fontWeight: 700 }}>
                  {formatEuros(stats.revenue?.total_cents)}
                </div>
                <div className="text-muted-dark font-mono" style={{ fontSize: '0.75rem' }}>
                  Saison {stats.settings?.current_season}
                </div>
              </div>

              <div className="card">
                <div className="font-mono text-muted-light" style={{ fontSize: '0.72rem' }}>
                  DOSSIERS EN ATTENTE
                </div>
                <div
                  className="font-mono mt-1"
                  style={{
                    fontSize: '1.8rem',
                    fontWeight: 700,
                    color: stats.pending_dossiers > 0 ? '#D97706' : '#059669',
                  }}
                >
                  {stats.pending_dossiers}
                </div>
                <div className="text-muted-light" style={{ fontSize: '0.8rem' }}>
                  Pièces ou paiements à suivre
                </div>
              </div>

              <div className="card">
                <div className="font-mono text-muted-light" style={{ fontSize: '0.72rem' }}>
                  COMMANDES À TRAITER
                </div>
                <div
                  className="font-mono mt-1"
                  style={{
                    fontSize: '1.8rem',
                    fontWeight: 700,
                    color: actionableOrders.length > 0 ? 'var(--accent-on-light)' : '#059669',
                  }}
                >
                  {actionableOrders.length}
                </div>
                <div className="text-muted-light" style={{ fontSize: '0.8rem' }}>
                  {lowStockAlerts.length} alerte(s) stock (&le; 5)
                </div>
              </div>

              <div className="card">
                <div className="font-mono text-muted-light" style={{ fontSize: '0.72rem' }}>
                  ÉVÉNEMENTS ACTIFS
                </div>
                <div className="font-mono mt-1" style={{ fontSize: '1.8rem', fontWeight: 700 }}>
                  {stats.active_events_count}
                </div>
                <div className="text-muted-light" style={{ fontSize: '0.8rem' }}>
                  {stats.upcoming_sessions_count} séance(s) à venir
                </div>
              </div>
            </div>

            {/* Actionable 2-Column Grid */}
            <div className="grid grid-2" style={{ alignItems: 'start' }}>
              {/* Col 1: Boutique & Commandes à traiter */}
              <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div className="flex-between">
                  <div>
                    <h2 className="display-md" style={{ fontSize: '1.12rem' }}>
                      Boutique &amp; Commandes à traiter
                    </h2>
                    <p className="text-muted-light" style={{ margin: '2px 0 0', fontSize: '0.82rem' }}>
                      Avancez les retraits en 1 clic et surveillez les stocks critiques.
                    </p>
                  </div>
                  {allowedTabs.some((t) => t.id === 'shop') && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('shop')}
                      className="btn btn-outline-light btn-sm"
                    >
                      <ShoppingBag size={14} />
                      <span>Boutique</span>
                    </button>
                  )}
                </div>

                {actionableOrders.length === 0 ? (
                  <div className="alert alert-success" style={{ margin: 0 }}>
                    <CheckCircle2 size={16} />
                    <span>Aucune commande en attente de préparation ou de retrait.</span>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {actionableOrders.slice(0, 5).map((o) => (
                      <div
                        key={o.id}
                        style={{
                          padding: '10px 12px',
                          borderRadius: 'var(--radius)',
                          border: '1px solid var(--border-light)',
                          backgroundColor: 'var(--bg-offwhite)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10,
                          flexWrap: 'wrap',
                        }}
                      >
                        <div>
                          <div className="font-mono" style={{ fontSize: '0.82rem', fontWeight: 700 }}>
                            #{o.id} - {o.first_name} {o.last_name} ({formatEuros(o.final_cents)})
                          </div>
                          <div className="text-muted-light" style={{ fontSize: '0.78rem' }}>
                            Statut :{' '}
                            <strong>{o.status === 'paid' ? 'Payée (à préparer)' : 'Prête au retrait'}</strong>
                          </div>
                        </div>
                        <div>
                          {o.status === 'paid' ? (
                            <button
                              type="button"
                              onClick={() => handleOrderStatus(o.id, 'ready_pickup')}
                              className="btn btn-primary btn-sm"
                            >
                              Prêt retrait
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleOrderStatus(o.id, 'picked_up')}
                              className="btn btn-dark btn-sm"
                            >
                              Retiré
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {lowStockAlerts.length > 0 && (
                  <div style={{ borderTop: '1px solid var(--border-light)', paddingTop: 12 }}>
                    <div className="font-mono text-muted-light mb-2" style={{ fontSize: '0.74rem', fontWeight: 700 }}>
                      ALERTES STOCK FAIBLE (&le; 5)
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {lowStockAlerts.slice(0, 8).map((item) => (
                        <span
                          key={item.id}
                          className={`badge font-mono ${item.stock === 0 ? 'badge-danger' : 'badge-warning'}`}
                        >
                          {item.productName} ({item.variantLabel}) : {item.stock}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Col 2: Dossiers en attente & Prochains rendez-vous */}
              <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div className="flex-between">
                  <div>
                    <h2 className="display-md" style={{ fontSize: '1.12rem' }}>
                      Dossiers en attente &amp; Prochains RDV
                    </h2>
                    <p className="text-muted-light" style={{ margin: '2px 0 0', fontSize: '0.82rem' }}>
                      Pièces à valider, séances à venir et événements ouverts.
                    </p>
                  </div>
                  {allowedTabs.some((t) => t.id === 'dossiers') && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('dossiers')}
                      className="btn btn-dark btn-sm"
                    >
                      <FileCheck2 size={14} />
                      <span>Dossiers ({stats.pending_dossiers})</span>
                    </button>
                  )}
                </div>

                {pendingDossiersList.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div className="font-mono text-muted-light" style={{ fontSize: '0.74rem', fontWeight: 700 }}>
                      DOSSIERS À CONTRÔLER
                    </div>
                    {pendingDossiersList.slice(0, 4).map((d) => (
                      <div
                        key={d.id}
                        style={{
                          padding: '8px 12px',
                          borderRadius: 'var(--radius)',
                          border: '1px solid var(--border-light)',
                          backgroundColor: 'var(--bg-offwhite)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                        }}
                      >
                        <div>
                          <strong style={{ fontSize: '0.88rem' }}>
                            {d.minor_first_name
                              ? `${d.minor_first_name} ${d.minor_last_name} (Mineur)`
                              : `${d.user_first_name} ${d.user_last_name}`}
                          </strong>
                          <div className="text-muted-light font-mono" style={{ fontSize: '0.75rem' }}>
                            {d.group_name} - {d.status}
                          </div>
                        </div>
                        {allowedTabs.some((t) => t.id === 'dossiers') && (
                          <button
                            type="button"
                            onClick={() => setActiveTab('dossiers')}
                            className="btn btn-outline-light btn-sm"
                          >
                            Examiner
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <div style={{ borderTop: pendingDossiersList.length > 0 ? '1px solid var(--border-light)' : 'none', paddingTop: pendingDossiersList.length > 0 ? 12 : 0 }}>
                  <div className="flex-between mb-2">
                    <span className="font-mono text-muted-light" style={{ fontSize: '0.74rem', fontWeight: 700 }}>
                      PROCHAINES SÉANCES &amp; ÉVÉNEMENTS
                    </span>
                    {allowedTabs.some((t) => t.id === 'planning') && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('planning')}
                        className="btn btn-outline-light btn-sm"
                        style={{ padding: '4px 10px', fontSize: '0.75rem' }}
                      >
                        Planning
                      </button>
                    )}
                  </div>
                  {sessions.length === 0 && upcomingPaidEvents.length === 0 ? (
                    <p className="text-muted-light" style={{ fontSize: '0.85rem', margin: 0 }}>
                      Aucun rendez-vous programmé prochainement.
                    </p>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {sessions.slice(0, 3).map((s) => (
                        <div
                          key={`sess-${s.id}`}
                          className="flex-between"
                          style={{ fontSize: '0.85rem', padding: '6px 0', borderBottom: '1px dashed var(--border-light)' }}
                        >
                          <div>
                            <strong>{s.title}</strong>
                            <div className="text-muted-light font-mono" style={{ fontSize: '0.75rem' }}>
                              {s.session_date} {s.start_time} - {s.meeting_point}
                            </div>
                          </div>
                          <span className="badge badge-accent-light">{s.group_name}</span>
                        </div>
                      ))}
                      {upcomingPaidEvents.slice(0, 3).map((ev) => (
                        <div
                          key={`ev-${ev.id}`}
                          className="flex-between"
                          style={{ fontSize: '0.85rem', padding: '6px 0', borderBottom: '1px dashed var(--border-light)' }}
                        >
                          <div>
                            <strong>{ev.title}</strong>
                            <div className="text-muted-light font-mono" style={{ fontSize: '0.75rem' }}>
                              {ev.start_date} - {ev.location}
                            </div>
                          </div>
                          <span className="badge badge-neutral-light font-mono">
                            {ev.price_member_cents > 0 ? formatEuros(ev.price_member_cents) : 'Gratuit'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Bottom Summary Row: Revenue Breakdown & Group Capacity */}
            <div className="grid grid-2" style={{ alignItems: 'start' }}>
              <div className="card">
                <h2 className="display-md mb-2" style={{ fontSize: '1.08rem' }}>
                  Répartition des Recettes
                </h2>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div className="flex-between">
                    <span>Adhésions annuelles</span>
                    <strong className="font-mono">{formatEuros(stats.revenue?.memberships_cents)}</strong>
                  </div>
                  <div className="flex-between">
                    <span>Boutique officielle</span>
                    <strong className="font-mono">{formatEuros(stats.revenue?.orders_cents)}</strong>
                  </div>
                  <div className="flex-between">
                    <span>Stages &amp; Billetterie</span>
                    <strong className="font-mono">{formatEuros(stats.revenue?.events_cents)}</strong>
                  </div>
                </div>
              </div>

              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Groupe de cours</th>
                      <th>Actifs</th>
                      <th>En attente</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(stats.memberships_by_group || []).map((g) => (
                      <tr key={g.id}>
                        <td>
                          <strong>{g.name}</strong>
                        </td>
                        <td className="font-mono">{g.active_count}</td>
                        <td className="font-mono">{g.pending_count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        );
      })()}

      {/* TAB: PRICING & SETTINGS */}
      {activeTab === 'pricing' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
          <div>
            <h2 className="display-md">Formules, Tarifs des Cours &amp; Réglages</h2>
            <p className="text-muted-light" style={{ margin: '4px 0 0', fontSize: '0.92rem' }}>
              Créez, modifiez ou supprimez les formules annuelles, et gérez les paramètres Stripe et la saison.
            </p>
          </div>

          {/* Create New Course Group */}
          <form onSubmit={handleCreateCourseGroup} className="card card-offwhite">
            <h3 className="display-md mb-2" style={{ fontSize: '1.1rem' }}>
              Nouvelle formule / groupe de cours
            </h3>
            <div className="grid grid-4" style={{ gap: 12 }}>
              <label className="field">
                <span className="field-label">Nom de la formule</span>
                <input
                  className="input"
                  required
                  placeholder="Ex: Adultes Confirmés"
                  value={newGroupForm.name}
                  onChange={(e) => setNewGroupForm((p) => ({ ...p, name: e.target.value }))}
                />
              </label>
              <label className="field">
                <span className="field-label">Tranche d’âge</span>
                <select
                  className="select"
                  value={newGroupForm.age_category}
                  onChange={(e) => setNewGroupForm((p) => ({ ...p, age_category: e.target.value }))}
                >
                  <option value="10-14">10-14 ans</option>
                  <option value="15+">+15 ans</option>
                  <option value="all">Tous âges (all)</option>
                </select>
              </label>
              <label className="field">
                <span className="field-label">Niveau</span>
                <select
                  className="select"
                  value={newGroupForm.level}
                  onChange={(e) => setNewGroupForm((p) => ({ ...p, level: e.target.value }))}
                >
                  <option value="debutant">Débutant</option>
                  <option value="avance">Avancé</option>
                  <option value="tous">Tous niveaux</option>
                </select>
              </label>
              <label className="field">
                <span className="field-label">Tarif annuel (€)</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  className="input font-mono"
                  value={newGroupForm.priceEuros}
                  onChange={(e) => setNewGroupForm((p) => ({ ...p, priceEuros: e.target.value }))}
                />
              </label>
            </div>
            <label className="field mt-2">
              <span className="field-label">Description publique</span>
              <input
                className="input"
                placeholder="Créneaux, objectifs, public visé..."
                value={newGroupForm.description}
                onChange={(e) => setNewGroupForm((p) => ({ ...p, description: e.target.value }))}
              />
            </label>
            <div className="mt-2">
              <button type="submit" disabled={creatingGroup} className="btn btn-primary btn-sm">
                <Plus size={14} />
                <span>{creatingGroup ? 'Création...' : 'Créer la formule'}</span>
              </button>
            </div>
          </form>

          <div className="grid grid-2">
            {pricingGroups.map((g) => {
              const draft = groupDrafts[g.id] || {
                name: g.name,
                age_category: g.age_category || 'all',
                level: g.level || 'tous',
                priceEuros: ((Number(g.annual_price_cents) || 0) / 100).toFixed(2),
                description: g.description || '',
              };
              return (
                <div key={g.id} className="card">
                  <div className="flex-between mb-2">
                    <span className="badge badge-accent-light font-mono">
                      {draft.age_category} / {draft.level}
                    </span>
                    <span className="font-mono text-muted-light" style={{ fontSize: '0.78rem' }}>
                      ID #{g.id} ({g.slug})
                    </span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <label className="field">
                      <span className="field-label">Nom du groupe</span>
                      <input
                        className="input"
                        value={draft.name}
                        onChange={(e) =>
                          setGroupDrafts((prev) => ({
                            ...prev,
                            [g.id]: { ...draft, name: e.target.value },
                          }))
                        }
                      />
                    </label>
                    <div className="grid grid-3" style={{ gap: 10 }}>
                      <label className="field">
                        <span className="field-label">Âge</span>
                        <select
                          className="select"
                          value={draft.age_category}
                          onChange={(e) =>
                            setGroupDrafts((prev) => ({
                              ...prev,
                              [g.id]: { ...draft, age_category: e.target.value },
                            }))
                          }
                        >
                          <option value="10-14">10-14</option>
                          <option value="15+">15+</option>
                          <option value="all">all</option>
                        </select>
                      </label>
                      <label className="field">
                        <span className="field-label">Niveau</span>
                        <select
                          className="select"
                          value={draft.level}
                          onChange={(e) =>
                            setGroupDrafts((prev) => ({
                              ...prev,
                              [g.id]: { ...draft, level: e.target.value },
                            }))
                          }
                        >
                          <option value="debutant">debutant</option>
                          <option value="avance">avance</option>
                          <option value="tous">tous</option>
                        </select>
                      </label>
                      <label className="field">
                        <span className="field-label">Tarif (€)</span>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          className="input font-mono"
                          value={draft.priceEuros}
                          onChange={(e) =>
                            setGroupDrafts((prev) => ({
                              ...prev,
                              [g.id]: { ...draft, priceEuros: e.target.value },
                            }))
                          }
                        />
                      </label>
                    </div>
                    <label className="field">
                      <span className="field-label">Description publique</span>
                      <textarea
                        rows={2}
                        className="textarea"
                        value={draft.description}
                        onChange={(e) =>
                          setGroupDrafts((prev) => ({
                            ...prev,
                            [g.id]: { ...draft, description: e.target.value },
                          }))
                        }
                      />
                    </label>
                    <div className="flex-between">
                      <button
                        type="button"
                        disabled={savingGroupId === g.id}
                        onClick={() => handleSaveCourseGroup(g.id)}
                        className="btn btn-primary btn-sm"
                      >
                        <Save size={14} />
                        <span>{savingGroupId === g.id ? 'Enregistrement...' : 'Enregistrer'}</span>
                      </button>
                      {(role === 'super_admin' || role === 'tresoriere') && (
                        <button
                          type="button"
                          disabled={deletingGroupId === g.id}
                          onClick={() => handleDeleteCourseGroup(g.id)}
                          className="btn btn-outline-light btn-sm"
                          style={{ color: 'var(--status-danger)' }}
                        >
                          <Trash2 size={14} />
                          <span>{deletingGroupId === g.id ? 'Suppression...' : 'Supprimer'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {(role === 'super_admin' || role === 'tresoriere') && (
            <div className="grid grid-2">
              <div className="card">
                <h3 className="display-md mb-2" style={{ fontSize: '1.15rem' }}>
                  Saison Active
                </h3>
                <form onSubmit={handleSaveSeason} className="flex-row" style={{ gap: 10 }}>
                  <input
                    className="input font-mono"
                    style={{ maxWidth: 200 }}
                    value={seasonDraft}
                    onChange={(e) => setSeasonDraft(e.target.value)}
                    placeholder="2026-2027"
                    required
                  />
                  <button type="submit" disabled={savingSettings} className="btn btn-dark btn-sm">
                    <Save size={14} />
                    <span>{savingSettings ? 'Enregistrement...' : 'Mettre à jour'}</span>
                  </button>
                </form>
              </div>

              <div className="card">
                <h3 className="display-md mb-2" style={{ fontSize: '1.15rem' }}>
                  Frais Stripe &amp; Export Comptable
                </h3>
                <p className="text-muted-light" style={{ fontSize: '0.9rem' }}>
                  Statut actuel :{' '}
                  <strong>
                    {adminSettings.stripe_pass_fees
                      ? 'Répercutés sur les payeurs (+1,5 % + 0,25 €)'
                      : 'Absorbés par l’association'}
                  </strong>
                </p>
                <div className="flex-row mt-2">
                  <button type="button" onClick={handleToggleStripeFees} className="btn btn-dark btn-sm">
                    {adminSettings.stripe_pass_fees
                      ? 'Absorber les frais Stripe'
                      : 'Répercuter les frais Stripe'}
                  </button>
                  <a href="/api/admin/finance/export" className="btn btn-outline-light btn-sm">
                    <Download size={14} />
                    <span>Export CSV Comptable</span>
                  </a>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

          {/* TAB: MEMBERS & ROLES */}
          {activeTab === 'members' && (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Membre</th>
                    <th>Email / Tél</th>
                    <th>Mineurs</th>
                    <th>Adhésions</th>
                    <th>2FA</th>
                    <th>Rôle</th>
                  </tr>
                </thead>
                <tbody>
                  {members.map((m) => (
                    <tr key={m.id}>
                      <td>
                        <strong>
                          {m.first_name} {m.last_name}
                        </strong>
                      </td>
                      <td>
                        <div>{m.email}</div>
                        <div className="font-mono text-muted-light" style={{ fontSize: '0.78rem' }}>
                          {m.phone || '-'}
                        </div>
                      </td>
                      <td className="font-mono">{m.minors_count}</td>
                      <td className="font-mono">
                        {m.active_memberships_count} / {m.total_memberships_count}
                      </td>
                      <td>
                        <span className={`badge ${m.totp_enabled ? 'badge-success' : 'badge-neutral-light'}`}>
                          {m.totp_enabled ? '2FA' : 'Non'}
                        </span>
                      </td>
                      <td>
                        {role === 'super_admin' ? (
                          <select
                            className="select"
                            style={{ padding: '6px 10px', minWidth: 140 }}
                            value={m.role}
                            onChange={(e) => handleChangeRole(m.id, e.target.value)}
                          >
                            {ROLES_LIST.map((r) => (
                              <option key={r} value={r}>
                                {r}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="badge badge-neutral-light font-mono">{m.role}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* TAB: DOSSIERS REVIEW */}
          {activeTab === 'dossiers' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="flex-row">
                {['', 'pending_docs', 'pending_payment', 'active', 'rejected'].map((st) => (
                  <button
                    key={st || 'all'}
                    type="button"
                    onClick={() => setDossierFilter(st)}
                    className={`btn btn-sm ${dossierFilter === st ? 'btn-dark' : 'btn-outline-light'}`}
                  >
                    {st || 'Tous'}
                  </button>
                ))}
              </div>

              {dossiers.length === 0 ? (
                <div className="card card-offwhite">Aucun dossier correspondant.</div>
              ) : (
                dossiers.map((d) => (
                  <div key={d.id} className="card card-offwhite">
                    <div className="flex-between">
                      <div>
                        <div className="flex-row">
                          <span className="badge badge-neutral-light font-mono">Dossier #{d.id}</span>
                          <span className="badge badge-accent-light font-mono">{d.status}</span>
                        </div>
                        <h3 className="display-md mt-2" style={{ fontSize: '1.15rem' }}>
                          {d.minor_first_name
                            ? `${d.minor_first_name} ${d.minor_last_name} (Mineur de ${d.user_first_name} ${d.user_last_name})`
                            : `${d.user_first_name} ${d.user_last_name}`}
                        </h3>
                        <div className="text-muted-light" style={{ fontSize: '0.88rem' }}>
                          {d.group_name} • {d.user_email} • Net : {formatEuros(d.final_price_cents)}
                        </div>
                      </div>

                      <div className="flex-row">
                        <input
                          type="text"
                          className="input"
                          style={{ width: 210, padding: '7px 10px' }}
                          placeholder="Motif / note dossier..."
                          value={reviewNotes[`dos-${d.id}`] || ''}
                          onChange={(e) =>
                            setReviewNotes((p) => ({ ...p, [`dos-${d.id}`]: e.target.value }))
                          }
                        />
                        <button
                          type="button"
                          onClick={() => handleReviewDossier(d.id, 'approved')}
                          className="btn btn-sm btn-primary"
                        >
                          Valider dossier
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReviewDossier(d.id, 'rejected')}
                          className="btn btn-sm btn-outline-light"
                          style={{ color: '#DC2626' }}
                        >
                          Refuser
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-2 mt-3" style={{ gap: 10 }}>
                      {(d.documents || []).map((doc) => (
                        <div key={doc.id} className="card card-light" style={{ padding: 12 }}>
                          <div className="flex-between">
                            <strong className="font-mono" style={{ fontSize: '0.82rem' }}>
                              {doc.doc_type}
                            </strong>
                            <span
                              className={`badge ${
                                doc.status === 'approved'
                                  ? 'badge-success'
                                  : doc.status === 'rejected'
                                  ? 'badge-danger'
                                  : 'badge-warning'
                              }`}
                            >
                              {doc.status}
                            </span>
                          </div>
                          <div className="flex-between mt-2">
                            <a
                              href={doc.file_url}
                              target="_blank"
                              rel="noreferrer"
                              className="btn btn-sm btn-outline-light"
                            >
                              <ExternalLink size={13} />
                              <span>{doc.original_name}</span>
                            </a>
                            <div className="flex-row" style={{ gap: 6 }}>
                              <button
                                type="button"
                                onClick={() => handleReviewDoc(d.id, doc.id, 'approved')}
                                className="btn btn-sm btn-dark"
                              >
                                OK
                              </button>
                              <button
                                type="button"
                                onClick={() => handleReviewDoc(d.id, doc.id, 'rejected')}
                                className="btn btn-sm btn-outline-light"
                                style={{ color: '#DC2626' }}
                              >
                                Refus
                              </button>
                            </div>
                          </div>
                          <input
                            type="text"
                            className="input mt-2"
                            style={{ padding: '6px 10px', fontSize: '0.82rem' }}
                            placeholder="Note sur cette pièce (optionnel)..."
                            value={reviewNotes[`doc-${doc.id}`] ?? doc.review_note ?? ''}
                            onChange={(e) =>
                              setReviewNotes((p) => ({ ...p, [`doc-${doc.id}`]: e.target.value }))
                            }
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB: PLANNING & ATTENDANCE */}
          {activeTab === 'planning' && (
            <div className="grid" style={{ gridTemplateColumns: 'minmax(300px, 1fr) minmax(0, 1.6fr)', gap: 24, alignItems: 'start' }}>
              <form
                onSubmit={handleSaveSession}
                className="card card-offwhite"
                style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
              >
                <h2 className="display-md" style={{ fontSize: '1.15rem' }}>
                  {sessionForm.id ? 'Modifier la séance' : 'Publier une séance'}
                </h2>

                <label className="field">
                  <span className="field-label">Groupe</span>
                  <select
                    className="select"
                    required
                    value={sessionForm.group_id}
                    onChange={(e) => setSessionForm((p) => ({ ...p, group_id: e.target.value }))}
                  >
                    {courseGroups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="field">
                  <span className="field-label">Titre</span>
                  <input
                    className="input"
                    required
                    placeholder="Ex: Franchissement & Précision"
                    value={sessionForm.title}
                    onChange={(e) => setSessionForm((p) => ({ ...p, title: e.target.value }))}
                  />
                </label>

                <label className="field">
                  <span className="field-label">Date</span>
                  <input
                    type="date"
                    className="input"
                    required
                    value={sessionForm.session_date}
                    onChange={(e) => setSessionForm((p) => ({ ...p, session_date: e.target.value }))}
                  />
                </label>

                <div className="grid grid-2" style={{ gap: 10 }}>
                  <label className="field">
                    <span className="field-label">Début</span>
                    <input
                      type="time"
                      className="input"
                      required
                      value={sessionForm.start_time}
                      onChange={(e) => setSessionForm((p) => ({ ...p, start_time: e.target.value }))}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">Fin</span>
                    <input
                      type="time"
                      className="input"
                      required
                      value={sessionForm.end_time}
                      onChange={(e) => setSessionForm((p) => ({ ...p, end_time: e.target.value }))}
                    />
                  </label>
                </div>

                <label className="field">
                  <span className="field-label">Lieu</span>
                  <select
                    className="select"
                    value={sessionForm.location_type}
                    onChange={(e) => setSessionForm((p) => ({ ...p, location_type: e.target.value }))}
                  >
                    <option value="outdoor">Extérieur (Tramway)</option>
                    <option value="indoor">Gymnase (Indoor)</option>
                  </select>
                </label>

                <label className="field">
                  <span className="field-label">Point de RDV exact (Tram / Gymnase)</span>
                  <input
                    className="input"
                    required
                    placeholder="Ex: Arrêt Tram Antigone (L1/L4)"
                    value={sessionForm.meeting_point}
                    onChange={(e) => setSessionForm((p) => ({ ...p, meeting_point: e.target.value }))}
                  />
                </label>

                <label className="field">
                  <span className="field-label">Consignes coach</span>
                  <textarea
                    rows={2}
                    className="textarea"
                    value={sessionForm.notes}
                    onChange={(e) => setSessionForm((p) => ({ ...p, notes: e.target.value }))}
                  />
                </label>

                <div className="flex-row">
                  <button type="submit" className="btn btn-primary" style={{ flex: 1 }}>
                    <Plus size={15} />
                    <span>{sessionForm.id ? 'Mettre à jour' : 'Publier'}</span>
                  </button>
                  {sessionForm.id && (
                    <button
                      type="button"
                      className="btn btn-outline-light"
                      onClick={() =>
                        setSessionForm((p) => ({ ...p, id: null, title: '', meeting_point: '', notes: '' }))
                      }
                    >
                      Annuler
                    </button>
                  )}
                </div>
              </form>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {sessions.map((s) => (
                  <div key={s.id} className="card card-offwhite">
                    <div className="flex-between">
                      <span className="badge badge-accent-light">{s.group_name}</span>
                      <span className="font-mono text-muted-light" style={{ fontSize: '0.8rem' }}>
                        {s.session_date} • {s.start_time}-{s.end_time}
                      </span>
                    </div>
                    <h3 className="display-md mt-2" style={{ fontSize: '1.1rem' }}>
                      {s.title}
                    </h3>
                    <div className="flex-row mt-1 text-muted-light" style={{ fontSize: '0.88rem' }}>
                      <MapPin size={14} />
                      <span>{s.meeting_point}</span>
                    </div>
                    {s.attendance_summary && (
                      <div className="flex-row mt-2 font-mono" style={{ fontSize: '0.78rem' }}>
                        <span className="badge badge-success">
                          Présents : {s.attendance_summary.present_count}
                        </span>
                        <span className="badge badge-warning">
                          Excusés : {s.attendance_summary.excused_count}
                        </span>
                        <span className="badge badge-danger">
                          Absents : {s.attendance_summary.absent_count}
                        </span>
                      </div>
                    )}
                    <div className="flex-row mt-3">
                      <button
                        type="button"
                        onClick={() => openAttendance(s.id)}
                        className="btn btn-sm btn-dark"
                      >
                        <Clock size={14} />
                        <span>Faire l’appel</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setSessionForm({
                            id: s.id,
                            group_id: String(s.group_id),
                            title: s.title,
                            session_date: s.session_date,
                            start_time: s.start_time,
                            end_time: s.end_time,
                            location_type: s.location_type,
                            meeting_point: s.meeting_point,
                            notes: s.notes || '',
                          })
                        }
                        className="btn btn-sm btn-outline-light"
                      >
                        <Pencil size={14} />
                        <span>Modifier</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSession(s.id)}
                        className="btn btn-sm btn-outline-light"
                        style={{ color: '#DC2626' }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB: EVENTS & CHECK-IN */}
          {activeTab === 'events' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
              {/* QR Check-in */}
              <div className="card card-dark">
                <div className="eyebrow">Pointage Entrée</div>
                <h2 className="display-md mt-1" style={{ fontSize: '1.2rem' }}>
                  Check-in Billet QR Code
                </h2>
                <form onSubmit={handleCheckin} className="flex-row mt-2">
                  <input
                    className="input font-mono"
                    style={{ maxWidth: 320 }}
                    required
                    placeholder="Code billet (ex: AMP-E1-...)"
                    value={checkinCode}
                    onChange={(e) => setCheckinCode(e.target.value)}
                  />
                  <button type="submit" className="btn btn-primary">
                    <QrCode size={16} />
                    <span>Valider l’entrée</span>
                  </button>
                </form>
                {checkinResult && (
                  <div className="alert alert-success mt-2">
                    <CheckCircle2 size={18} />
                    <span>
                      {checkinResult.alreadyCheckedIn ? 'Déjà pointé : ' : 'Entrée validée : '}
                      <strong>{checkinResult.registration?.participant_name}</strong> -{' '}
                      {checkinResult.registration?.event_title}
                    </span>
                  </div>
                )}
              </div>

              <div className="grid" style={{ gridTemplateColumns: 'minmax(300px, 1fr) minmax(0, 1.5fr)', gap: 24, alignItems: 'start' }}>
                <form
                  onSubmit={handleCreateEvent}
                  className="card card-offwhite"
                  style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
                >
                  <h2 className="display-md" style={{ fontSize: '1.15rem' }}>
                    Créer un événement
                  </h2>
                  <label className="field">
                    <span className="field-label">Titre</span>
                    <input
                      className="input"
                      required
                      value={eventForm.title}
                      onChange={(e) => setEventForm((p) => ({ ...p, title: e.target.value }))}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">Type</span>
                    <select
                      className="select"
                      value={eventForm.event_type}
                      onChange={(e) => setEventForm((p) => ({ ...p, event_type: e.target.value }))}
                    >
                      <option value="stage">Stage</option>
                      <option value="interclub">Interclub</option>
                      <option value="voyage">Voyage AMP</option>
                      <option value="ag">Assemblée Générale</option>
                      <option value="autre">Autre</option>
                    </select>
                  </label>
                  <div className="grid grid-2" style={{ gap: 10 }}>
                    <label className="field">
                      <span className="field-label">Date début</span>
                      <input
                        type="date"
                        className="input"
                        required
                        value={eventForm.start_date}
                        onChange={(e) => setEventForm((p) => ({ ...p, start_date: e.target.value }))}
                      />
                    </label>
                    <label className="field">
                      <span className="field-label">Capacité</span>
                      <input
                        type="number"
                        min={1}
                        className="input"
                        required
                        value={eventForm.capacity}
                        onChange={(e) => setEventForm((p) => ({ ...p, capacity: e.target.value }))}
                      />
                    </label>
                  </div>
                  <label className="field">
                    <span className="field-label">Lieu</span>
                    <input
                      className="input"
                      required
                      value={eventForm.location}
                      onChange={(e) => setEventForm((p) => ({ ...p, location: e.target.value }))}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">Photo témoin (officielle AMP)</span>
                    <select
                      className="select"
                      value={
                        OFFICIAL_EVENT_PHOTOS.some((ph) => ph.url === eventForm.image_url)
                          ? eventForm.image_url
                          : 'custom'
                      }
                      onChange={(e) => {
                        if (e.target.value !== 'custom') {
                          setEventForm((p) => ({ ...p, image_url: e.target.value }));
                        }
                      }}
                    >
                      {OFFICIAL_EVENT_PHOTOS.map((ph) => (
                        <option key={ph.url} value={ph.url}>
                          {ph.label} ({ph.url})
                        </option>
                      ))}
                      <option value="custom">URL personnalisée...</option>
                    </select>
                  </label>
                  <label className="field">
                    <span className="field-label">URL image_url</span>
                    <input
                      className="input font-mono"
                      placeholder="/assets/official/activite-demo.jpg"
                      value={eventForm.image_url}
                      onChange={(e) => setEventForm((p) => ({ ...p, image_url: e.target.value }))}
                    />
                  </label>
                  {eventForm.image_url && (
                    <div
                      style={{
                        borderRadius: 'var(--radius)',
                        overflow: 'hidden',
                        border: '1px solid var(--border-light)',
                        height: 110,
                      }}
                    >
                      <img
                        src={eventForm.image_url}
                        alt="Aperçu événement"
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                      />
                    </div>
                  )}

                  <label
                    className="flex-row"
                    style={{
                      gap: 8,
                      padding: '8px 10px',
                      borderRadius: 'var(--radius)',
                      border: '1px solid var(--border-light)',
                      backgroundColor: 'var(--bg-white)',
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={eventForm.isPaid}
                      onChange={(e) =>
                        setEventForm((p) => ({ ...p, isPaid: e.target.checked }))
                      }
                    />
                    <span style={{ fontWeight: 600, fontSize: '0.88rem' }}>
                      Événement payant (sinon 0 € gratuit)
                    </span>
                  </label>

                  {eventForm.isPaid && (
                    <div className="grid grid-3" style={{ gap: 10 }}>
                      <label className="field">
                        <span className="field-label">Tarif adhérent (€)</span>
                        <input
                          type="number"
                          min={0}
                          className="input font-mono"
                          value={eventForm.price_member_eur}
                          onChange={(e) =>
                            setEventForm((p) => ({ ...p, price_member_eur: e.target.value }))
                          }
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">Tarif non-adhérent (€)</span>
                        <input
                          type="number"
                          min={0}
                          className="input font-mono"
                          value={eventForm.price_non_member_eur}
                          onChange={(e) =>
                            setEventForm((p) => ({ ...p, price_non_member_eur: e.target.value }))
                          }
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">Réduction famille (%)</span>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          className="input font-mono"
                          value={eventForm.family_discount_percent}
                          onChange={(e) =>
                            setEventForm((p) => ({ ...p, family_discount_percent: e.target.value }))
                          }
                        />
                      </label>
                    </div>
                  )}
                  <button type="submit" className="btn btn-primary">
                    <Plus size={15} />
                    <span>Publier l’événement</span>
                  </button>
                </form>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {events.map((ev) => (
                    <div key={ev.id} className="card card-offwhite">
                      {ev.image_url && (
                        <div
                          className="img-zoom-wrap"
                          style={{
                            marginBottom: 10,
                            borderRadius: 'var(--radius)',
                            border: '1px solid var(--border-light)',
                          }}
                        >
                          <img
                            src={ev.image_url}
                            alt={ev.title}
                            style={{ width: '100%', height: 120, objectFit: 'cover', display: 'block' }}
                          />
                        </div>
                      )}
                      <div className="flex-between">
                        <span className="badge badge-accent-light">{ev.event_type}</span>
                        <span className="font-mono" style={{ fontSize: '0.82rem' }}>
                          {ev.spots_remaining} / {ev.capacity} places
                        </span>
                      </div>
                      <h3 className="display-md mt-2" style={{ fontSize: '1.1rem' }}>
                        {ev.title}
                      </h3>
                      <div className="text-muted-light font-mono mt-1" style={{ fontSize: '0.82rem' }}>
                        {ev.start_date} • {ev.location}
                      </div>
                      <div className="mt-2 font-mono" style={{ fontSize: '0.85rem' }}>
                        {ev.price_member_cents === 0 && ev.price_non_member_cents === 0 ? (
                          <span className="badge badge-success">Gratuit</span>
                        ) : (
                          <>
                            Adhérent : {formatEuros(ev.price_member_cents)} | Non-adhérent :{' '}
                            {formatEuros(ev.price_non_member_cents)} | Famille : -{ev.family_discount_percent || 0}%
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB: SHOP & ORDERS */}
          {activeTab === 'shop' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
              <div className="grid" style={{ gridTemplateColumns: 'minmax(280px, 1fr) minmax(0, 1.6fr)', gap: 24, alignItems: 'start' }}>
                <form
                  onSubmit={handleCreateProduct}
                  className="card card-offwhite"
                  style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
                >
                  <h2 className="display-md" style={{ fontSize: '1.15rem' }}>
                    Ajouter un produit
                  </h2>
                  <label className="field">
                    <span className="field-label">Nom du produit</span>
                    <input
                      className="input"
                      required
                      value={productForm.name}
                      onChange={(e) => setProductForm((p) => ({ ...p, name: e.target.value }))}
                    />
                  </label>
                  <div className="grid grid-2" style={{ gap: 10 }}>
                    <label className="field">
                      <span className="field-label">Catégorie</span>
                      <select
                        className="select"
                        value={productForm.category}
                        onChange={(e) => setProductForm((p) => ({ ...p, category: e.target.value }))}
                      >
                        <option value="textile">Textile</option>
                        <option value="accessoire">Accessoire</option>
                      </select>
                    </label>
                    <label className="field">
                      <span className="field-label">Prix (€)</span>
                      <input
                        type="number"
                        min={0}
                        step="0.5"
                        className="input"
                        required
                        value={productForm.price_eur}
                        onChange={(e) => setProductForm((p) => ({ ...p, price_eur: e.target.value }))}
                      />
                    </label>
                  </div>
                  <div className="grid grid-2" style={{ gap: 10 }}>
                    <label className="field">
                      <span className="field-label">Variante initiale</span>
                      <input
                        className="input"
                        required
                        value={productForm.variant_label}
                        onChange={(e) =>
                          setProductForm((p) => ({ ...p, variant_label: e.target.value }))
                        }
                      />
                    </label>
                    <label className="field">
                      <span className="field-label">Stock</span>
                      <input
                        type="number"
                        min={0}
                        className="input"
                        required
                        value={productForm.variant_stock}
                        onChange={(e) =>
                          setProductForm((p) => ({ ...p, variant_stock: e.target.value }))
                        }
                      />
                    </label>
                  </div>
                  <button type="submit" className="btn btn-primary">
                    <Plus size={15} />
                    <span>Créer le produit</span>
                  </button>
                </form>

                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Commande</th>
                        <th>Membre</th>
                        <th>Total</th>
                        <th>Statut retrait</th>
                      </tr>
                    </thead>
                    <tbody>
                      {orders.map((ord) => (
                        <tr key={ord.id}>
                          <td className="font-mono">#{ord.id}</td>
                          <td>
                            {ord.user_first_name} {ord.user_last_name}
                          </td>
                          <td className="font-mono">{formatEuros(ord.final_cents)}</td>
                          <td>
                            <select
                              className="select"
                              style={{ padding: '6px 10px' }}
                              value={ord.status}
                              onChange={(e) => handleOrderStatus(ord.id, e.target.value)}
                            >
                              <option value="pending_payment">pending_payment</option>
                              <option value="paid">paid</option>
                              <option value="ready_pickup">ready_pickup</option>
                              <option value="picked_up">picked_up</option>
                              <option value="cancelled">cancelled</option>
                            </select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="card card-offwhite">
                <h3 className="display-md mb-2" style={{ fontSize: '1.1rem' }}>
                  Stocks Catalogue ({products.length} produits)
                </h3>
                <div className="grid grid-3">
                  {products.map((p) => (
                    <div key={p.id} className="card card-light" style={{ padding: 14 }}>
                      <div className="flex-between">
                        <strong>{p.name}</strong>
                        <span className="font-mono">{formatEuros(p.price_cents)}</span>
                      </div>
                      <div className="mt-2 flex-row" style={{ gap: 6 }}>
                        {(p.variants || []).map((v) => (
                          <span
                            key={v.id}
                            className={`badge font-mono ${
                              v.stock <= 5 ? 'badge-warning' : 'badge-neutral-light'
                            }`}
                          >
                            {v.label}: {v.stock}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB: PROMOS & PASS'SPORT */}
          {activeTab === 'promos' && (
            <div className="grid" style={{ gridTemplateColumns: 'minmax(300px, 1fr) minmax(0, 1.6fr)', gap: 24, alignItems: 'start' }}>
              <form
                onSubmit={handleCreatePromo}
                className="card card-offwhite"
                style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
              >
                <h2 className="display-md" style={{ fontSize: '1.15rem' }}>
                  Nouveau code promo
                </h2>
                <label className="field">
                  <span className="field-label">Code</span>
                  <input
                    className="input font-mono"
                    required
                    placeholder="PASSSPORT2026"
                    value={promoForm.code}
                    onChange={(e) => setPromoForm((p) => ({ ...p, code: e.target.value }))}
                  />
                </label>
                <label className="field">
                  <span className="field-label">Type d’aide</span>
                  <select
                    className="select"
                    value={promoForm.kind}
                    onChange={(e) => setPromoForm((p) => ({ ...p, kind: e.target.value }))}
                  >
                    <option value="promo">Code Promo</option>
                    <option value="pass_sport">Pass’Sport</option>
                    <option value="coup_de_pouce">Coup de Pouce Jeune</option>
                  </select>
                </label>
                <div className="grid grid-2" style={{ gap: 10 }}>
                  <label className="field">
                    <span className="field-label">Mode</span>
                    <select
                      className="select"
                      value={promoForm.discount_type}
                      onChange={(e) =>
                        setPromoForm((p) => ({ ...p, discount_type: e.target.value }))
                      }
                    >
                      <option value="fixed">Montant (centimes)</option>
                      <option value="percent">Pourcentage (%)</option>
                    </select>
                  </label>
                  <label className="field">
                    <span className="field-label">Valeur</span>
                    <input
                      type="number"
                      min={1}
                      max={promoForm.discount_type === 'percent' ? 100 : undefined}
                      className="input font-mono"
                      required
                      value={promoForm.discount_value}
                      onChange={(e) =>
                        setPromoForm((p) => ({ ...p, discount_value: e.target.value }))
                      }
                    />
                  </label>
                </div>
                <label className="field">
                  <span className="field-label">Utilisations max (optionnel)</span>
                  <input
                    type="number"
                    min={1}
                    className="input font-mono"
                    placeholder="Illimité"
                    value={promoForm.max_uses}
                    onChange={(e) => setPromoForm((p) => ({ ...p, max_uses: e.target.value }))}
                  />
                </label>
                <div className="grid grid-2" style={{ gap: 10 }}>
                  <label className="field">
                    <span className="field-label">Valide du</span>
                    <input
                      type="date"
                      className="input font-mono"
                      value={promoForm.valid_from}
                      onChange={(e) => setPromoForm((p) => ({ ...p, valid_from: e.target.value }))}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">Expire le</span>
                    <input
                      type="date"
                      className="input font-mono"
                      value={promoForm.expires_at}
                      onChange={(e) => setPromoForm((p) => ({ ...p, expires_at: e.target.value }))}
                    />
                  </label>
                </div>
                <label className="flex-row" style={{ gap: 8, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={promoForm.active}
                    onChange={(e) => setPromoForm((p) => ({ ...p, active: e.target.checked }))}
                  />
                  <span style={{ fontSize: '0.88rem', fontWeight: 600 }}>Code actif immédiatement</span>
                </label>
                <button type="submit" className="btn btn-primary">
                  <Plus size={15} />
                  <span>Créer le code</span>
                </button>
              </form>

              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Code</th>
                      <th>Type</th>
                      <th>Réduction</th>
                      <th>Validité</th>
                      <th>Utilisations</th>
                      <th>Statut</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {promos.map((pr) => (
                      <tr key={pr.id}>
                        <td className="font-mono">
                          <strong>{pr.code}</strong>
                        </td>
                        <td>{pr.kind}</td>
                        <td className="font-mono">
                          {pr.discount_type === 'percent'
                            ? `${pr.discount_value} %`
                            : formatEuros(pr.discount_value)}
                        </td>
                        <td className="font-mono" style={{ fontSize: '0.78rem' }}>
                          {pr.valid_from || pr.expires_at
                            ? `${pr.valid_from ? pr.valid_from.slice(0, 10) : '...'} -> ${
                                pr.expires_at ? pr.expires_at.slice(0, 10) : '...'
                              }`
                            : 'Permanente'}
                        </td>
                        <td className="font-mono">
                          {pr.uses_count} / {pr.max_uses ?? '∞'}
                        </td>
                        <td>
                          <button
                            type="button"
                            onClick={() => handleTogglePromo(pr)}
                            className={`btn btn-sm ${
                              pr.active ? 'btn-dark' : 'btn-outline-light'
                            }`}
                          >
                            {pr.active ? 'Actif' : 'Inactif'}
                          </button>
                        </td>
                        <td>
                          <button
                            type="button"
                            onClick={() => handleDeletePromo(pr.id)}
                            className="btn btn-sm btn-outline-light"
                            style={{ color: 'var(--status-danger)' }}
                            title="Supprimer le code promo"
                          >
                            <Trash2 size={14} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB: BREVO & RGPD */}
          {activeTab === 'brevo' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
              <div className="grid grid-2">
                <div className="card card-offwhite">
                  <h2 className="display-md" style={{ fontSize: '1.15rem' }}>
                    Synchronisation Contacts Brevo
                  </h2>
                  <p className="text-muted-light mt-1" style={{ fontSize: '0.9rem' }}>
                    Synchronise les membres et adhérents actifs vers vos listes Brevo (ou en mode
                    dry-run si aucune clé API n’est configurée).
                  </p>
                  <button type="button" onClick={handleBrevoSync} className="btn btn-primary mt-2">
                    <RefreshCw size={15} />
                    <span>Synchroniser vers Brevo</span>
                  </button>
                </div>

                <div className="card card-dark">
                  <div className="flex-row">
                    <ShieldAlert size={18} className="text-accent" />
                    <h2 className="display-md" style={{ fontSize: '1.15rem' }}>
                      Purge RGPD des Pièces Sensibles
                    </h2>
                  </div>
                  <p className="text-muted-dark mt-1" style={{ fontSize: '0.88rem' }}>
                    Supprime définitivement les certificats médicaux et photos d’identité en fin de
                    saison (base + fichiers sur disque).
                  </p>
                  <div className="flex-row mt-2">
                    <input
                      className="input"
                      style={{ maxWidth: 180 }}
                      placeholder="Saison (optionnel)"
                      value={rgpdSeason}
                      onChange={(e) => setRgpdSeason(e.target.value)}
                    />
                    {role === 'super_admin' ? (
                      <button
                        type="button"
                        onClick={handleRgpdPurge}
                        className="btn btn-primary btn-sm"
                      >
                        <Trash2 size={14} />
                        <span>Purger ({rgpdTypes.join(', ')})</span>
                      </button>
                    ) : (
                      <span className="badge badge-neutral-dark">Réservé Super Admin</span>
                    )}
                  </div>
                </div>
              </div>

              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Destinataire</th>
                      <th>Sujet</th>
                      <th>Template</th>
                      <th>Statut</th>
                    </tr>
                  </thead>
                  <tbody>
                    {emailLogs.map((log) => (
                      <tr key={log.id}>
                        <td className="font-mono" style={{ fontSize: '0.8rem' }}>
                          {log.created_at}
                        </td>
                        <td>{log.recipient}</td>
                        <td>{log.subject}</td>
                        <td className="font-mono">{log.template_code}</td>
                        <td>
                          <span
                            className={`badge ${
                              log.status === 'sent' ? 'badge-success' : 'badge-neutral-light'
                            }`}
                          >
                            {log.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

      {/* Attendance Modal */}
      {attendanceModal && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-panel" style={{ maxWidth: 680 }}>
            <div className="flex-between mb-2">
              <span className="badge badge-accent-light">Feuille d’appel</span>
              <button
                type="button"
                className="btn btn-sm btn-outline-light"
                onClick={() => setAttendanceModal(null)}
              >
                Fermer
              </button>
            </div>
            <h2 className="display-md">{attendanceModal.session?.title}</h2>
            <p className="text-muted-light font-mono mt-1" style={{ fontSize: '0.85rem' }}>
              {attendanceModal.session?.session_date} • {attendanceModal.session?.meeting_point}
            </p>

            <div className="mt-3" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {(attendanceModal.roster || []).length === 0 ? (
                <div className="card card-offwhite">Aucun inscrit dans ce groupe.</div>
              ) : (
                attendanceModal.roster.map((r) => {
                  const key = r.minor_id ? `minor-${r.minor_id}` : `user-${r.user_id}`;
                  const label = r.minor_first_name
                    ? `${r.minor_first_name} ${r.minor_last_name} (Mineur)`
                    : `${r.user_first_name} ${r.user_last_name}`;
                  const current = attendanceDraft[key] || '';

                  return (
                    <div key={key} className="card card-offwhite flex-between" style={{ padding: 12 }}>
                      <div>
                        <strong>{label}</strong>
                        <div className="font-mono text-muted-light" style={{ fontSize: '0.75rem' }}>
                          Statut adhésion : {r.membership_status}
                        </div>
                      </div>
                      <div className="flex-row" style={{ gap: 6 }}>
                        {[
                          { val: 'present', txt: 'Présent' },
                          { val: 'excused', txt: 'Excusé' },
                          { val: 'absent', txt: 'Absent' },
                        ].map((opt) => (
                          <button
                            key={opt.val}
                            type="button"
                            onClick={() =>
                              setAttendanceDraft((p) => ({ ...p, [key]: opt.val }))
                            }
                            className={`btn btn-sm ${
                              current === opt.val ? 'btn-primary' : 'btn-outline-light'
                            }`}
                          >
                            {opt.txt}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

        {(attendanceModal.roster || []).length > 0 && (
              <div className="mt-3 flex-between">
                <span className="text-muted-light" style={{ fontSize: '0.85rem' }}>
                  Cliquez sur Enregistrer pour valider l’appel.
                </span>
                <button type="button" onClick={handleSaveAttendance} className="btn btn-primary">
                  <CheckCircle2 size={16} />
                  <span>Enregistrer l’appel</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </AppShell>
  );
}
