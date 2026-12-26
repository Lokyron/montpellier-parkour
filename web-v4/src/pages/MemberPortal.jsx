import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useSearchParams } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  FileCheck2,
  Calendar,
  Ticket,
  ShoppingBag,
  ShieldCheck,
  MapPin,
  Clock,
  AlertCircle,
  CheckCircle2,
  Upload,
  Plus,
  Pencil,
  Trash2,
  CreditCard,
  ExternalLink,
  Lock,
  Unlock,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Award,
  Camera,
  Mail,
  Download,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { api } from '../lib/api';
import { useRealtimeTopic } from '../lib/realtime';
import { useAuth } from '../context/AuthContext';
import AppShell from '../components/AppShell';
import { useToast } from '../components/Toast';
import { MemberPortalSkeleton } from '../components/Skeleton';
import { RELATIONSHIP_OPTIONS } from '../data/ampData';
import StripeEmbeddedModal from '../components/StripeEmbeddedModal';

const MEMBER_TABS = [
  { id: 'overview', label: 'Tableau de bord', icon: LayoutDashboard, group: 'Mon Espace' },
  { id: 'membership', label: 'Mon Adhésion & Aides', icon: FileCheck2, group: 'Mon Espace' },
  { id: 'minors', label: 'Mes Mineurs', icon: Users, group: 'Mon Espace' },
  { id: 'calendar', label: 'Calendrier & Entraînements', icon: Calendar, group: 'Activités & Boutique' },
  { id: 'tickets', label: 'Mes Inscriptions (QR)', icon: Ticket, group: 'Activités & Boutique' },
  { id: 'orders', label: 'Mes Commandes', icon: ShoppingBag, group: 'Activités & Boutique' },
  { id: 'security', label: 'Sécurité (2FA)', icon: ShieldCheck, group: 'Compte' },
];

const LEGACY_TAB_MAP = {
  dashboard: 'overview',
  planning: 'calendar',
  dossiers: 'membership',
};

const BASE_DOC_TYPES = [
  { key: 'reglement', label: 'Règlement intérieur signé' },
  { key: 'rc', label: 'Attestation Responsabilité Civile' },
  { key: 'photo', label: 'Photo d’identité' },
];

function getRequiredDocTypes(membership) {
  const docs = [...BASE_DOC_TYPES];
  if (membership?.medical_cert_required || membership?.is_adult_practitioner) {
    docs.push({ key: 'medical', label: 'Certificat médical / Questionnaire santé' });
  }
  if (membership?.pass_sport_code || membership?.promo_code) {
    docs.push({ key: 'pass_sport', label: 'Justificatif Pass’Sport / Aide' });
  }
  return docs;
}

const MEMBERSHIP_STATUS_BADGE = {
  active: { cls: 'badge-success', label: 'Active' },
  pending_docs: { cls: 'badge-warning', label: 'Pièces requises' },
  pending_payment: { cls: 'badge-accent-light', label: 'Paiement attendu' },
  draft: { cls: 'badge-neutral-light', label: 'Brouillon' },
  rejected: { cls: 'badge-danger', label: 'Refusée' },
};

const DOC_STATUS_BADGE = {
  approved: { cls: 'badge-success', label: 'Validée' },
  pending: { cls: 'badge-warning', label: 'En attente' },
  rejected: { cls: 'badge-danger', label: 'Refusée' },
};

const ORDER_STATUS_BADGE = {
  pending_payment: { cls: 'badge-warning', label: 'Paiement en attente' },
  paid: { cls: 'badge-accent-light', label: 'Payée - En préparation' },
  ready_pickup: { cls: 'badge-success', label: 'Prête au retrait (cours)' },
  picked_up: { cls: 'badge-neutral-light', label: 'Retirée' },
  cancelled: { cls: 'badge-danger', label: 'Annulée' },
};

function formatEuros(cents) {
  return `${((Number(cents) || 0) / 100).toFixed(2).replace('.', ',')} €`;
}

function getMondayOfWeek(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d;
}

function toLocalIso(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function MemberPortal() {
  const { user, refresh: refreshAuth } = useAuth();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab') || 'overview';
  const mappedTab = LEGACY_TAB_MAP[rawTab] || rawTab;
  const [activeTab, setActiveTab] = useState(
    MEMBER_TABS.some((t) => t.id === mappedTab) ? mappedTab : 'overview'
  );
  const [weekStart, setWeekStart] = useState(() => getMondayOfWeek(new Date()));
  const [groupFilter, setGroupFilter] = useState('all');
  const [membershipSeasonFilter, setMembershipSeasonFilter] = useState('all');
  const [membershipAgeFilter, setMembershipAgeFilter] = useState('all');
  const [membershipGroupFilter, setMembershipGroupFilter] = useState('all');
  const [membershipSort, setMembershipSort] = useState('season_desc');
  const [expandedDocsIds, setExpandedDocsIds] = useState({});
  const [miniCalOpen, setMiniCalOpen] = useState(false);
  const [miniCalMonth, setMiniCalMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const miniCalRef = useRef(null);

  const [minors, setMinors] = useState([]);
  const [memberships, setMemberships] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [invitedEvents, setInvitedEvents] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [profileForm, setProfileForm] = useState({
    first_name: '',
    last_name: '',
    phone: '',
    birth_date: '',
    gender: '',
  });
  const [profileBusy, setProfileBusy] = useState(false);
  const [pwForm, setPwForm] = useState({ current: '', next: '', confirm: '' });
  const [pwBusy, setPwBusy] = useState(false);
  const [resendingVerification, setResendingVerification] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', text: '' });
  const [embeddedStripe, setEmbeddedStripe] = useState(null);

  const handleResendVerification = async () => {
    setResendingVerification(true);
    try {
      const res = await api.post('/api/auth/resend-verification');
      if (res?.alreadyVerified) {
        notify({ type: 'success', text: 'Votre adresse e-mail est déjà vérifiée.' });
        await refreshAuth();
      } else {
        notify({ type: 'success', text: `E-mail de confirmation envoyé à ${res?.email || user?.email}.` });
      }
    } catch (err) {
      notify({ type: 'danger', text: err.message || 'Impossible d’envoyer l’e-mail de confirmation.' });
    } finally {
      setResendingVerification(false);
    }
  };

  useEffect(() => {
    if (user) {
      setProfileForm({
        first_name: user.first_name ?? user.firstName ?? '',
        last_name: user.last_name ?? user.lastName ?? '',
        phone: user.phone ?? '',
        birth_date: user.birth_date ?? '',
        gender: user.gender ?? '',
      });
    }
  }, [user]);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setProfileBusy(true);
    try {
      await api.put('/api/auth/profile', {
        first_name: profileForm.first_name.trim(),
        last_name: profileForm.last_name.trim(),
        phone: profileForm.phone.trim() || null,
        birth_date: profileForm.birth_date || null,
        gender: profileForm.gender || null,
      });
      await refreshAuth();
      toast?.success?.('Informations personnelles enregistrées.');
    } catch (err) {
      toast?.error?.(err.message || 'Impossible de mettre à jour le profil.');
    } finally {
      setProfileBusy(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (pwForm.next.length < 8) {
      toast?.error?.('Le nouveau mot de passe doit contenir au moins 8 caractères.');
      return;
    }
    if (pwForm.next !== pwForm.confirm) {
      toast?.error?.('Les deux nouveaux mots de passe ne correspondent pas.');
      return;
    }
    setPwBusy(true);
    try {
      await api.put('/api/auth/password', {
        current_password: pwForm.current,
        new_password: pwForm.next,
      });
      setPwForm({ current: '', next: '', confirm: '' });
      toast?.success?.('Mot de passe mis à jour avec succès.');
    } catch (err) {
      toast?.error?.(err.message || 'Impossible de modifier le mot de passe.');
    } finally {
      setPwBusy(false);
    }
  };

  const handleAvatarUpload = async (file) => {
    if (!file) return;
    setAvatarBusy(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      await api.upload('/api/auth/avatar', formData);
      await refreshAuth();
      toast?.success?.('Photo de profil mise à jour.');
    } catch (err) {
      toast?.error?.(err.message || 'Impossible de téléverser la photo.');
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleAvatarRemove = async () => {
    setAvatarBusy(true);
    try {
      await api.del('/api/auth/avatar');
      await refreshAuth();
      toast?.success?.('Photo de profil supprimée.');
    } catch (err) {
      toast?.error?.(err.message || 'Impossible de supprimer la photo.');
    } finally {
      setAvatarBusy(false);
    }
  };

  const notify = useCallback(
    (next) => {
      setFeedback(next);
      if (!next?.text) return;
      if (next.type === 'success') toast.ok(next.text);
      else if (next.type === 'danger') toast.error(next.text);
      else if (next.type === 'warning') toast.warn(next.text);
      else toast.info(next.text);
    },
    [toast]
  );

  // Minor form state
  const [minorModalOpen, setMinorModalOpen] = useState(false);
  const [editingMinor, setEditingMinor] = useState(null);
  const [minorForm, setMinorForm] = useState({
    first_name: '',
    last_name: '',
    birth_date: '',
    gender: '',
    parent_relationship: '',
    emergency_contact_name: '',
    emergency_contact_phone: '',
    emergency_contact_relationship: '',
  });
  const [savingMinor, setSavingMinor] = useState(false);

  // Document upload & checkout state
  const [uploadingKey, setUploadingKey] = useState('');
  const [checkoutBusyId, setCheckoutBusyId] = useState(null);
  const [demoPendingPayment, setDemoPendingPayment] = useState(null);

  // 2FA state
  const [twoFaSetup, setTwoFaSetup] = useState(null);
  const [twoFaCode, setTwoFaCode] = useState('');
  const [disablePassword, setDisablePassword] = useState('');
  const [disableCode, setDisableCode] = useState('');
  const [twoFaBusy, setTwoFaBusy] = useState(false);

  const EVENT_TYPE_LABELS = {
    cours: 'Cours',
    sortie: 'Sortie',
    stage: 'Stage',
    evenement_special: 'Événement spécial',
  };

  const handleMemberEventRegister = async (ev) => {
    try {
      const fullName = `${user?.first_name || ''} ${user?.last_name || ''}`.trim() || user?.email;
      const res = await api.post(`/api/events/${ev.id}/register`, {
        participant_name: fullName,
        authorization_accepted: true,
      });
      if (res?.clientSecret) {
        setEmbeddedStripe({
          clientSecret: res.clientSecret,
          sessionId: res.sessionId,
          title: ev.title,
          subtitle: `${((ev.price_member_cents || 0) / 100).toFixed(2)} €`,
        });
        return;
      }
      notify({ type: 'success', text: `Inscription confirmée pour « ${ev.title} » !` });
      await loadAll();
    } catch (err) {
      notify({ type: 'danger', text: err.message || 'Impossible de vous inscrire.' });
    }
  };

  const handleMemberEventCancel = async (ev) => {
    try {
      await api.del(`/api/events/${ev.id}/register`);
      notify({ type: 'success', text: `Désinscription effectuée pour « ${ev.title} ».` });
      await loadAll();
    } catch (err) {
      notify({ type: 'danger', text: err.message || 'Impossible d’annuler cette inscription.' });
    }
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [minorsRes, membRes, sessRes, tickRes, ordRes] = await Promise.all([
        api.get('/api/minors').catch(() => ({ minors: [] })),
        api.get('/api/memberships').catch(() => ({ memberships: [] })),
        api.get('/api/planning/sessions?mine=1').catch(() => ({ sessions: [], invited_events: [] })),
        api.get('/api/tickets/mine').catch(() => ({ tickets: [] })),
        api.get('/api/shop/orders/mine').catch(() => ({ orders: [] })),
      ]);
      setMinors(minorsRes?.minors || []);
      setMemberships(membRes?.memberships || []);
      setSessions(sessRes?.sessions || []);
      setInvitedEvents(sessRes?.invited_events || []);
      setTickets(tickRes?.tickets || []);
      setOrders(ordRes?.orders || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useRealtimeTopic(
    ['events', 'event_registrations', 'planning', 'memberships', 'orders', 'minors'],
    () => {
      loadAll();
    }
  );

  useEffect(() => {
    if (!miniCalOpen) return undefined;
    const handleOutside = (e) => {
      if (miniCalRef.current && !miniCalRef.current.contains(e.target)) {
        setMiniCalOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [miniCalOpen]);

  useEffect(() => {
    const paymentParam = searchParams.get('payment');
    const sessionId = searchParams.get('session_id');
    if (paymentParam === 'success') {
      if (sessionId) {
        api
          .get(`/api/payments/session-status?session_id=${encodeURIComponent(sessionId)}`)
          .then(() => {
            notify({ type: 'success', text: 'Paiement confirmé avec succès.' });
            loadAll();
          })
          .catch(() => {
            notify({ type: 'success', text: 'Paiement confirmé avec succès.' });
          });
      } else {
        notify({ type: 'success', text: 'Paiement confirmé avec succès.' });
      }
    } else if (paymentParam === 'cancelled') {
      notify({ type: 'danger', text: 'Le paiement a été annulé.' });
    }
  }, [searchParams, notify, loadAll]);

  const switchTab = (tabId) => {
    setActiveTab(tabId);
    setSearchParams({ tab: tabId }, { replace: true });
    setFeedback({ type: '', text: '' });
  };

  const activeMemberships = useMemo(
    () => memberships.filter((m) => m.status === 'active'),
    [memberships]
  );

  const pendingDocsCount = useMemo(() => {
    let missingOrRejected = 0;
    for (const m of memberships) {
      if (m.status === 'rejected' || m.status === 'draft') continue;
      const docMap = new Map((m.documents || []).map((d) => [d.doc_type, d]));
      for (const dt of getRequiredDocTypes(m)) {
        const doc = docMap.get(dt.key);
        if (!doc || doc.status === 'rejected') missingOrRejected += 1;
      }
    }
    return missingOrRejected;
  }, [memberships]);

  const todayIso = useMemo(() => toLocalIso(new Date()), []);

  const nextSession = useMemo(
    () => sessions.find((s) => (s.session_date || '').slice(0, 10) >= todayIso) || null,
    [sessions, todayIso]
  );

  const availableGroups = useMemo(() => {
    const map = new Map();
    for (const s of sessions) {
      if (s.group_id && s.group_name && !map.has(String(s.group_id))) {
        map.set(String(s.group_id), s.group_name);
      }
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [sessions]);

  const sessionsByDate = useMemo(() => {
    const map = new Map();
    for (const s of sessions) {
      if (groupFilter !== 'all' && String(s.group_id) !== groupFilter) continue;
      const key = (s.session_date || '').slice(0, 10);
      if (!key) continue;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(s);
    }
    return map;
  }, [sessions, groupFilter]);

  const weekMeta = useMemo(() => {
    const dayNames = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
    const days = [];
    for (let i = 0; i < 7; i += 1) {
      const d = new Date(weekStart);
      d.setDate(weekStart.getDate() + i);
      const iso = toLocalIso(d);
      days.push({
        iso,
        dayShort: dayNames[i],
        dayNum: d.getDate(),
        monthShort: d.toLocaleDateString('fr-FR', { month: 'short' }),
        isToday: iso === todayIso,
        sessions: sessionsByDate.get(iso) || [],
      });
    }
    const endDay = new Date(weekStart);
    endDay.setDate(weekStart.getDate() + 6);
    const startLabel = weekStart.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
    const endLabel = endDay.toLocaleDateString('fr-FR', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
    return {
      days,
      rangeLabel: `Semaine du ${startLabel} au ${endLabel}`,
    };
  }, [weekStart, sessionsByDate, todayIso]);

  const shiftWeek = (deltaDays) => {
    setWeekStart((prev) => {
      const next = new Date(prev);
      next.setDate(prev.getDate() + deltaDays);
      return next;
    });
  };

  const memberActiveGroups = useMemo(() => {
    const map = new Map();
    for (const m of memberships) {
      if (!['active', 'pending_docs', 'pending_payment'].includes(m.status)) continue;
      if (m.group_id && m.group_name && !map.has(String(m.group_id))) {
        map.set(String(m.group_id), { id: String(m.group_id), name: m.group_name, status: m.status });
      }
    }
    return Array.from(map.values());
  }, [memberships]);

  const membershipFilterOptions = useMemo(() => {
    const seasons = [...new Set(memberships.map((m) => m.season).filter(Boolean))].sort((a, b) =>
      String(b).localeCompare(String(a))
    );
    const ageCategories = [...new Set(memberships.map((m) => m.age_category).filter(Boolean))].sort();
    const groups = [...new Set(memberships.map((m) => m.group_name).filter(Boolean))].sort((a, b) =>
      String(a).localeCompare(String(b), 'fr')
    );
    return { seasons, ageCategories, groups };
  }, [memberships]);

  const filteredMemberships = useMemo(() => {
    const list = memberships.filter((m) => {
      if (membershipSeasonFilter !== 'all' && m.season !== membershipSeasonFilter) return false;
      if (membershipAgeFilter !== 'all' && m.age_category !== membershipAgeFilter) return false;
      if (membershipGroupFilter !== 'all' && m.group_name !== membershipGroupFilter) return false;
      return true;
    });

    return [...list].sort((a, b) => {
      if (membershipSort === 'season_asc') {
        return String(a.season || '').localeCompare(String(b.season || '')) || b.id - a.id;
      }
      if (membershipSort === 'group_asc') {
        return String(a.group_name || '').localeCompare(String(b.group_name || ''), 'fr');
      }
      if (membershipSort === 'age_asc') {
        return String(a.age_category || '').localeCompare(String(b.age_category || ''), 'fr');
      }
      if (membershipSort === 'person_asc') {
        const nameA = a.minor_first_name
          ? `${a.minor_first_name} ${a.minor_last_name}`
          : `${user?.firstName || user?.first_name || ''} ${user?.lastName || user?.last_name || ''}`;
        const nameB = b.minor_first_name
          ? `${b.minor_first_name} ${b.minor_last_name}`
          : `${user?.firstName || user?.first_name || ''} ${user?.lastName || user?.last_name || ''}`;
        return nameA.localeCompare(nameB, 'fr');
      }
      return String(b.season || '').localeCompare(String(a.season || '')) || b.id - a.id;
    });
  }, [
    memberships,
    membershipSeasonFilter,
    membershipAgeFilter,
    membershipGroupFilter,
    membershipSort,
    user,
  ]);

  const miniCalCells = useMemo(() => {
    const year = miniCalMonth.getFullYear();
    const month = miniCalMonth.getMonth();
    const firstOfMonth = new Date(year, month, 1);
    const startOffset = (firstOfMonth.getDay() + 6) % 7; // Monday = 0
    const gridStart = new Date(year, month, 1 - startOffset);

    const weekStartIso = toLocalIso(weekStart);
    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekStart.getDate() + 6);
    const weekEndIso = toLocalIso(weekEnd);

    const cells = [];
    for (let i = 0; i < 42; i += 1) {
      const d = new Date(gridStart);
      d.setDate(gridStart.getDate() + i);
      const iso = toLocalIso(d);
      cells.push({
        iso,
        dayNum: d.getDate(),
        inMonth: d.getMonth() === month,
        isToday: iso === todayIso,
        inWeek: iso >= weekStartIso && iso <= weekEndIso,
        dateObj: d,
      });
    }
    return cells;
  }, [miniCalMonth, weekStart, todayIso]);

  const shellTabs = useMemo(
    () =>
      MEMBER_TABS.map((t) =>
        t.id === 'membership' && pendingDocsCount > 0
          ? { ...t, badge: pendingDocsCount }
          : t
      ),
    [pendingDocsCount]
  );

  // Minors handlers
  const openAddMinor = () => {
    setEditingMinor(null);
    setMinorForm({
      first_name: '',
      last_name: '',
      birth_date: '',
      gender: '',
      parent_relationship: '',
      emergency_contact_name: '',
      emergency_contact_phone: '',
      emergency_contact_relationship: '',
    });
    setMinorModalOpen(true);
  };

  const openEditMinor = (minor) => {
    setEditingMinor(minor);
    setMinorForm({
      first_name: minor.first_name || '',
      last_name: minor.last_name || '',
      birth_date: minor.birth_date || '',
      gender: minor.gender || '',
      parent_relationship: minor.parent_relationship || '',
      emergency_contact_name: minor.emergency_contact_name || '',
      emergency_contact_phone: minor.emergency_contact_phone || '',
      emergency_contact_relationship: minor.emergency_contact_relationship || '',
    });
    setMinorModalOpen(true);
  };

  const handleSaveMinor = async (e) => {
    e.preventDefault();
    setSavingMinor(true);
    setFeedback({ type: '', text: '' });
    try {
      if (editingMinor) {
        await api.put(`/api/minors/${editingMinor.id}`, minorForm);
        notify({ type: 'success', text: 'Profil mineur mis à jour.' });
      } else {
        await api.post('/api/minors', minorForm);
        notify({ type: 'success', text: 'Profil mineur ajouté.' });
      }
      setMinorModalOpen(false);
      await loadAll();
    } catch (err) {
      notify({ type: 'danger', text: err.message || 'Erreur lors de l’enregistrement.' });
    } finally {
      setSavingMinor(false);
    }
  };

  const handleDeleteMinor = async (minorId) => {
    setFeedback({ type: '', text: '' });
    try {
      await api.del(`/api/minors/${minorId}`);
      notify({ type: 'success', text: 'Profil mineur supprimé.' });
      await loadAll();
    } catch (err) {
      notify({ type: 'danger', text: err.message || 'Suppression impossible.' });
    }
  };

  // Document upload handler
  const handleUploadDoc = async (membershipId, docType, file) => {
    if (!file) return;
    const key = `${membershipId}-${docType}`;
    setUploadingKey(key);
    setFeedback({ type: '', text: '' });
    try {
      const formData = new FormData();
      formData.append('membership_id', String(membershipId));
      formData.append('doc_type', docType);
      formData.append('file', file);
      await api.post('/api/documents/upload', formData);
      notify({ type: 'success', text: 'Document transmis et en attente de validation.' });
      await loadAll();
    } catch (err) {
      notify({ type: 'danger', text: err.message || 'Échec de l’envoi du document.' });
    } finally {
      setUploadingKey('');
    }
  };

  // Membership checkout & demo confirm
  const handleMembershipCheckout = async (membership) => {
    setCheckoutBusyId(membership.id);
    setFeedback({ type: '', text: '' });
    try {
      const res = await api.post(`/api/memberships/${membership.id}/checkout`);
      if (res?.activated || res?.mode === 'free') {
        notify({ type: 'success', text: 'Adhésion activée !' });
        await loadAll();
        return;
      }
      if (res?.sessionId?.startsWith('cs_demo_')) {
        setDemoPendingPayment({
          type: 'membership',
          entityId: membership.id,
          sessionId: res.sessionId,
          label: `Adhésion ${membership.group_name} (${formatEuros(membership.final_price_cents)})`,
        });
        return;
      }
      if (res?.clientSecret) {
        setEmbeddedStripe({
          clientSecret: res.clientSecret,
          sessionId: res.sessionId,
          title: `Adhésion ${membership.group_name}`,
          subtitle: membership.capture_status === 'pending_auth' || membership.discount_cents > 0
            ? 'Empreinte bancaire sécurisée (aucun débit immédiat)'
            : `${formatEuros(membership.final_price_cents)}`,
        });
        return;
      }
      if (res?.checkoutUrl) {
        window.location.href = res.checkoutUrl;
      }
    } catch (err) {
      notify({ type: 'danger', text: err.message || 'Erreur lors du paiement.' });
    } finally {
      setCheckoutBusyId(null);
    }
  };

  const handleConfirmDemoPayment = async (paymentInfo) => {
    setFeedback({ type: '', text: '' });
    try {
      await api.post('/api/payments/demo-confirm', {
        session_id: paymentInfo.sessionId,
        type: paymentInfo.type,
        entity_id: paymentInfo.entityId,
      });
      setDemoPendingPayment(null);
      notify({ type: 'success', text: 'Paiement démo confirmé et validé !' });
      await loadAll();
    } catch (err) {
      notify({ type: 'danger', text: err.message || 'Erreur lors de la confirmation démo.' });
    }
  };

  // 2FA handlers
  const handleSetup2FA = async () => {
    setTwoFaBusy(true);
    setFeedback({ type: '', text: '' });
    try {
      const res = await api.post('/api/auth/2fa/setup');
      setTwoFaSetup(res);
      setTwoFaCode('');
    } catch (err) {
      notify({ type: 'danger', text: err.message || 'Erreur initialisation 2FA.' });
    } finally {
      setTwoFaBusy(false);
    }
  };

  const handleVerify2FASetup = async (e) => {
    e.preventDefault();
    setTwoFaBusy(true);
    setFeedback({ type: '', text: '' });
    try {
      await api.post('/api/auth/2fa/verify', { code: twoFaCode.trim() });
      setTwoFaSetup(null);
      setTwoFaCode('');
      await refreshAuth();
      notify({ type: 'success', text: 'Double authentification (2FA) activée.' });
    } catch (err) {
      notify({ type: 'danger', text: err.message || 'Code TOTP invalide.' });
    } finally {
      setTwoFaBusy(false);
    }
  };

  const handleDisable2FA = async (e) => {
    e.preventDefault();
    setTwoFaBusy(true);
    setFeedback({ type: '', text: '' });
    try {
      await api.post('/api/auth/2fa/disable', {
        password: disablePassword || undefined,
        code: disableCode.trim() || undefined,
      });
      setDisablePassword('');
      setDisableCode('');
      await refreshAuth();
      notify({ type: 'success', text: 'Double authentification désactivée.' });
    } catch (err) {
      notify({ type: 'danger', text: err.message || 'Impossible de désactiver la 2FA.' });
    } finally {
      setTwoFaBusy(false);
    }
  };

  return (
    <AppShell
      mode="member"
      tabs={shellTabs}
      activeTab={activeTab}
      onTabChange={switchTab}
      onUserClick={() => switchTab('security')}
      userCardActive={activeTab === 'security'}
      statusIndicator={
        <div className="flex-row">
          <span className="app-topbar__status-pill">
            <span className="app-topbar__status-dot" />
            <span>{activeMemberships.length} adhésion(s) active(s)</span>
          </span>
          <Link to="/adhesion" className="btn btn-primary btn-sm">
            <Plus size={14} />
            <span>Nouvelle adhésion</span>
          </Link>
        </div>
      }
    >
      {user && !user.email_verified && (
        <div className="alert alert-warning mb-3 flex-between" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div className="flex-row" style={{ gap: 8 }}>
            <Mail size={17} style={{ flexShrink: 0 }} />
            <span>
              Votre adresse e-mail (<strong>{user.email}</strong>) n’est pas encore confirmée.
            </span>
          </div>
          <button
            type="button"
            disabled={resendingVerification}
            onClick={handleResendVerification}
            className="btn btn-sm btn-primary"
          >
            <Mail size={14} />
            <span>{resendingVerification ? 'Envoi...' : 'Renvoyer le mail de confirmation'}</span>
          </button>
        </div>
      )}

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

          {demoPendingPayment && (
            <div className="card card-dark mb-3">
              <div className="flex-between">
                <div>
                  <div className="eyebrow">Paiement Stripe (Mode Démo)</div>
                  <div className="font-display mt-1" style={{ fontSize: '1.1rem' }}>
                    {demoPendingPayment.label}
                  </div>
                  <div className="font-mono text-muted-dark" style={{ fontSize: '0.78rem' }}>
                    Session : {demoPendingPayment.sessionId}
                  </div>
                </div>
                <div className="flex-row">
                  <button
                    type="button"
                    className="btn btn-outline-dark btn-sm"
                    onClick={() => setDemoPendingPayment(null)}
                  >
                    Annuler
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => handleConfirmDemoPayment(demoPendingPayment)}
                  >
                    <CheckCircle2 size={15} />
                    <span>Confirmer le paiement (Mode Démo)</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {loading ? (
            <MemberPortalSkeleton />
          ) : (
            <>
              {/* TAB 1: OVERVIEW */}
              {activeTab === 'overview' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
                  {!user?.avatar_url && (
                    <div className="alert alert-warning flex-between" style={{ gap: 12, flexWrap: 'wrap' }}>
                      <div className="flex-row" style={{ gap: 10 }}>
                        <Camera size={18} />
                        <span>
                          <strong>Photo de profil manquante :</strong> ajoutez une photo de profil
                          pour personnaliser votre compte
                          {user?.role && user.role !== 'membre'
                            ? ' et apparaître avec votre photo sur l’organigramme de l’association'
                            : ''}
                          .
                        </span>
                      </div>
                      <label className="btn btn-sm btn-primary" style={{ cursor: 'pointer', margin: 0 }}>
                        <Upload size={14} />
                        <span>{avatarBusy ? 'Envoi...' : 'Ajouter ma photo'}</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          style={{ display: 'none' }}
                          disabled={avatarBusy}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleAvatarUpload(f);
                            e.target.value = '';
                          }}
                        />
                      </label>
                    </div>
                  )}

                  <div className="card card-offwhite flex-between" style={{ gap: 16, flexWrap: 'wrap', padding: 18 }}>
                    <div className="flex-row" style={{ gap: 14 }}>
                      <div
                        style={{
                          width: 56,
                          height: 56,
                          borderRadius: '50%',
                          overflow: 'hidden',
                          backgroundColor: 'var(--bg-dark, #111)',
                          color: '#fff',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontWeight: 700,
                          fontSize: '1.1rem',
                          border: '2px solid var(--accent)',
                          flexShrink: 0,
                        }}
                      >
                        {user?.avatar_url ? (
                          <img
                            src={user.avatar_url}
                            alt={`${user.firstName} ${user.lastName}`}
                            style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center top' }}
                          />
                        ) : (
                          <span>
                            {(user?.firstName?.[0] || '') + (user?.lastName?.[0] || '')}
                          </span>
                        )}
                      </div>
                      <div>
                        <div className="display-md" style={{ fontSize: '1.05rem', margin: 0 }}>
                          {user?.firstName} {user?.lastName}
                        </div>
                        <div className="text-muted-light" style={{ fontSize: '0.84rem' }}>
                          Photo de profil utilisée sur la plateforme
                          {user?.role && user.role !== 'membre' ? ' et sur l’organigramme public' : ''}
                        </div>
                      </div>
                    </div>
                    <div className="flex-row" style={{ gap: 8 }}>
                      <label className="btn btn-sm btn-outline-light" style={{ cursor: 'pointer', margin: 0 }}>
                        <Camera size={14} />
                        <span>{avatarBusy ? 'Envoi...' : user?.avatar_url ? 'Changer la photo' : 'Ajouter une photo'}</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          style={{ display: 'none' }}
                          disabled={avatarBusy}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleAvatarUpload(f);
                            e.target.value = '';
                          }}
                        />
                      </label>
                      {user?.avatar_url && (
                        <button
                          type="button"
                          className="btn btn-sm btn-ghost"
                          disabled={avatarBusy}
                          onClick={handleAvatarRemove}
                          title="Supprimer la photo"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>

                  {(() => {
                    const draftCount = memberships.filter((m) => m.status === 'draft').length;
                    if (pendingDocsCount === 0 && draftCount === 0) return null;
                    return (
                      <div className="alert alert-warning flex-between" style={{ gap: 12, flexWrap: 'wrap' }}>
                        <div className="flex-row" style={{ gap: 10 }}>
                          <AlertCircle size={18} style={{ flexShrink: 0 }} />
                          <span>
                            <strong>Action requise :</strong>{' '}
                            {draftCount > 0 && `${draftCount} dossier(s) en brouillon en attente de paiement`}
                            {draftCount > 0 && pendingDocsCount > 0 && ' · '}
                            {pendingDocsCount > 0 && `${pendingDocsCount} pièce(s) refusée(s) ou manquante(s) à déposer`}
                            .
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => switchTab('membership')}
                          className="btn btn-sm btn-primary"
                        >
                          <span>Gérer mes dossiers</span>
                        </button>
                      </div>
                    );
                  })()}

                  <div className="workspace-kpi-grid">
                    <button
                      type="button"
                      className="workspace-kpi"
                      onClick={() => switchTab('membership')}
                    >
                      <div className="workspace-kpi__head">
                        <span>Adhésions actives</span>
                        <ShieldCheck size={16} className="text-accent" />
                      </div>
                      <div className="workspace-kpi__value">{activeMemberships.length}</div>
                      <div className="workspace-kpi__sub">sur {memberships.length} dossier(s)</div>
                    </button>

                    <button
                      type="button"
                      className="workspace-kpi"
                      onClick={() => switchTab('membership')}
                    >
                      <div className="workspace-kpi__head">
                        <span>Pièces à corriger</span>
                        <FileCheck2 size={16} style={{ color: pendingDocsCount > 0 ? '#D97706' : '#059669' }} />
                      </div>
                      <div
                        className="workspace-kpi__value"
                        style={{ color: pendingDocsCount > 0 ? '#D97706' : '#059669' }}
                      >
                        {pendingDocsCount}
                      </div>
                      <div className="workspace-kpi__sub">
                        {pendingDocsCount > 0 ? 'justificatif(s) à remplacer' : 'tout est en ordre'}
                      </div>
                    </button>

                    <button
                      type="button"
                      className="workspace-kpi"
                      onClick={() => switchTab('calendar')}
                    >
                      <div className="workspace-kpi__head">
                        <span>Prochain cours</span>
                        <Calendar size={16} className="text-accent" />
                      </div>
                      <div className="workspace-kpi__value" style={{ fontSize: '1.15rem' }}>
                        {nextSession ? `${nextSession.session_date} · ${nextSession.start_time}` : 'Aucun'}
                      </div>
                      <div className="workspace-kpi__sub">
                        {nextSession ? nextSession.group_name : 'Voir le planning'}
                      </div>
                    </button>

                    <button
                      type="button"
                      className="workspace-kpi"
                      onClick={() => switchTab('tickets')}
                    >
                      <div className="workspace-kpi__head">
                        <span>Billets &amp; Commandes</span>
                        <Ticket size={16} className="text-accent" />
                      </div>
                      <div className="workspace-kpi__value">
                        {tickets.length} / {orders.length}
                      </div>
                      <div className="workspace-kpi__sub">billets / commandes boutique</div>
                    </button>
                  </div>

                  {/* Operational 2-column dashboard */}
                  <div className="workspace-split">
                    <div className="workspace-panel">
                      <div className="workspace-panel__head">
                        <h2 className="workspace-panel__title">
                          <Calendar size={16} className="text-accent" />
                          <span>Prochaines séances</span>
                        </h2>
                        <button
                          type="button"
                          onClick={() => switchTab('calendar')}
                          className="btn btn-sm btn-outline-light"
                        >
                          Tout le planning
                        </button>
                      </div>
                      <div className="workspace-list">
                        {sessions.filter((s) => (s.session_date || '').slice(0, 10) >= todayIso).length === 0 ? (
                          <div className="workspace-panel__body text-muted-light" style={{ fontSize: '0.9rem' }}>
                            Aucune séance planifiée prochainement.
                          </div>
                        ) : (
                          sessions
                            .filter((s) => (s.session_date || '').slice(0, 10) >= todayIso)
                            .slice(0, 3)
                            .map((s) => (
                              <div key={s.id} className="workspace-row">
                                <div style={{ minWidth: 0 }}>
                                  <div className="flex-row" style={{ gap: 8, flexWrap: 'wrap' }}>
                                    <span className="badge badge-accent-light">{s.group_name}</span>
                                    <span className="font-mono text-muted-light" style={{ fontSize: '0.78rem' }}>
                                      {s.session_date} · {s.start_time}-{s.end_time}
                                    </span>
                                  </div>
                                  <div style={{ fontWeight: 600, fontSize: '0.94rem', marginTop: 4 }}>
                                    {s.title}
                                  </div>
                                  <div className="flex-row text-muted-light" style={{ gap: 6, fontSize: '0.8rem', marginTop: 2 }}>
                                    <MapPin size={13} />
                                    <span>{s.meeting_point}</span>
                                  </div>
                                </div>
                                <span className="badge badge-neutral-light">
                                  {s.location_type === 'indoor' ? 'Gymnase' : 'Extérieur'}
                                </span>
                              </div>
                            ))
                        )}
                      </div>
                    </div>

                    <div className="workspace-panel">
                      <div className="workspace-panel__head">
                        <h2 className="workspace-panel__title">
                          <FileCheck2 size={16} className="text-accent" />
                          <span>État des dossiers</span>
                        </h2>
                        <button
                          type="button"
                          onClick={() => switchTab('membership')}
                          className="btn btn-sm btn-outline-light"
                        >
                          Gérer
                        </button>
                      </div>
                      <div className="workspace-list">
                        {memberships.length === 0 ? (
                          <div className="workspace-panel__body">
                            <p className="text-muted-light" style={{ margin: '0 0 10px', fontSize: '0.9rem' }}>
                              Aucun dossier d’adhésion pour le moment.
                            </p>
                            <Link to="/adhesion" className="btn btn-sm btn-primary">
                              <Plus size={14} />
                              <span>Démarrer une adhésion</span>
                            </Link>
                          </div>
                        ) : (
                          memberships.map((m) => {
                            const statusMeta = MEMBERSHIP_STATUS_BADGE[m.status] || { label: m.status, cls: 'badge-neutral-light' };
                            const personName = m.minor_first_name
                              ? `${m.minor_first_name} ${m.minor_last_name} (Mineur)`
                              : `${user?.firstName || ''} ${user?.lastName || ''}`.trim() || 'Adhérent';
                            const rejectedCount = (m.documents || []).filter((d) => d.status === 'rejected').length;
                            return (
                              <div key={m.id} className="workspace-row">
                                <div style={{ minWidth: 0 }}>
                                  <div style={{ fontWeight: 600, fontSize: '0.92rem' }}>{personName}</div>
                                  <div className="text-muted-light" style={{ fontSize: '0.78rem' }}>
                                    {m.group_name} · Saison {m.season}
                                  </div>
                                  {rejectedCount > 0 && (
                                    <div style={{ fontSize: '0.76rem', color: '#DC2626', fontWeight: 600, marginTop: 2 }}>
                                      {rejectedCount} pièce(s) refusée(s) à remplacer
                                    </div>
                                  )}
                                </div>
                                <div className="flex-row" style={{ gap: 8 }}>
                                  <span className={`badge ${statusMeta.cls}`}>{statusMeta.label}</span>
                                  {m.status === 'draft' && (
                                    <button
                                      type="button"
                                      onClick={() => handleMembershipCheckout(m)}
                                      disabled={checkoutBusyId === m.id}
                                      className="btn btn-sm btn-primary"
                                    >
                                      Payer
                                    </button>
                                  )}
                                  {rejectedCount > 0 && m.status !== 'draft' && (
                                    <button
                                      type="button"
                                      onClick={() => switchTab('membership')}
                                      className="btn btn-sm btn-outline-light"
                                    >
                                      Corriger
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Personal Info Form */}
                  <form
                    onSubmit={handleSaveProfile}
                    className="card card-offwhite"
                    style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
                  >
                    <div>
                      <div className="eyebrow eyebrow--light">Compte titulaire</div>
                      <h2 className="display-md mt-1">Mes informations personnelles</h2>
                    </div>

                    <div className="grid grid-2" style={{ gap: 12 }}>
                      <label className="field">
                        <span className="field-label">Prénom</span>
                        <input
                          type="text"
                          className="input"
                          required
                          value={profileForm.first_name}
                          onChange={(e) =>
                            setProfileForm((p) => ({ ...p, first_name: e.target.value }))
                          }
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">Nom</span>
                        <input
                          type="text"
                          className="input"
                          required
                          value={profileForm.last_name}
                          onChange={(e) =>
                            setProfileForm((p) => ({ ...p, last_name: e.target.value }))
                          }
                        />
                      </label>
                    </div>

                    <div className="grid grid-3" style={{ gap: 12 }}>
                      <label className="field">
                        <span className="field-label">Téléphone</span>
                        <input
                          type="tel"
                          className="input"
                          placeholder="06 12 34 56 78"
                          value={profileForm.phone}
                          onChange={(e) =>
                            setProfileForm((p) => ({ ...p, phone: e.target.value }))
                          }
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">Date de naissance</span>
                        <input
                          type="date"
                          className="input"
                          value={profileForm.birth_date}
                          onChange={(e) =>
                            setProfileForm((p) => ({ ...p, birth_date: e.target.value }))
                          }
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">Genre</span>
                        <select
                          className="select"
                          value={profileForm.gender}
                          onChange={(e) =>
                            setProfileForm((p) => ({ ...p, gender: e.target.value }))
                          }
                        >
                          <option value="">Non renseigné</option>
                          <option value="homme">Homme</option>
                          <option value="femme">Femme</option>
                          <option value="autre">Autre</option>
                        </select>
                      </label>
                    </div>

                    <div>
                      <button
                        type="submit"
                        disabled={profileBusy}
                        className="btn btn-primary"
                      >
                        <CheckCircle2 size={16} />
                        <span>
                          {profileBusy ? 'Enregistrement...' : 'Enregistrer mes informations'}
                        </span>
                      </button>
                    </div>
                  </form>
                </div>
              )}

              {/* TAB 2: MINORS */}
              {activeTab === 'minors' && (
                <div>
                  <div className="flex-between mb-3">
                    <div>
                      <h2 className="display-md">Mes Mineurs Rattachés</h2>
                      <p className="text-muted-light" style={{ margin: '4px 0 0', fontSize: '0.92rem' }}>
                        Ajoutez vos enfants pour les inscrire aux cours 10-14 ans, +15 ans ou aux stages.
                      </p>
                    </div>
                    <button type="button" onClick={openAddMinor} className="btn btn-primary btn-sm">
                      <Plus size={15} />
                      <span>Ajouter un mineur</span>
                    </button>
                  </div>

                  {minors.length === 0 ? (
                    <div className="card card-offwhite">
                      Aucun profil mineur enregistré pour le moment.
                    </div>
                  ) : (
                    <div className="grid grid-3">
                      {minors.map((m) => (
                        <div key={m.id} className="card card-offwhite">
                          <div className="flex-between">
                            <span className="badge badge-accent-light font-mono">Mineur #{m.id}</span>
                            <span className="font-mono text-muted-light" style={{ fontSize: '0.8rem' }}>
                              {m.birth_date}
                            </span>
                          </div>
                          <h3 className="display-md mt-2" style={{ fontSize: '1.15rem' }}>
                            {m.first_name} {m.last_name}
                          </h3>
                          {m.gender && (
                            <div className="text-muted-light mt-1" style={{ fontSize: '0.84rem' }}>
                              Genre :{' '}
                              <strong style={{ color: 'var(--ink-light)' }}>
                                {m.gender === 'homme'
                                  ? 'Homme'
                                  : m.gender === 'femme'
                                  ? 'Femme'
                                  : m.gender === 'autre'
                                  ? 'Autre'
                                  : m.gender}
                              </strong>
                            </div>
                          )}
                          {m.parent_relationship && (
                            <div className="text-muted-light mt-1" style={{ fontSize: '0.82rem' }}>
                              Vous :{' '}
                              <strong style={{ color: 'var(--ink-light)' }}>
                                {m.parent_relationship}
                              </strong>
                            </div>
                          )}
                          {(m.emergency_contact_name ||
                            m.emergency_contact_phone ||
                            m.emergency_contact_relationship) && (
                            <div
                              className="text-muted-light mt-1"
                              style={{ fontSize: '0.82rem', lineHeight: 1.4 }}
                            >
                              2e contact d&apos;urgence :{' '}
                              <strong style={{ color: 'var(--ink-light)' }}>
                                {m.emergency_contact_name || 'Non renseigné'}
                              </strong>
                              {m.emergency_contact_phone ? ` (${m.emergency_contact_phone})` : ''}
                              {m.emergency_contact_relationship
                                ? ` - ${m.emergency_contact_relationship}`
                                : ''}
                            </div>
                          )}
                          <div className="flex-row mt-3">
                            <button
                              type="button"
                              onClick={() => openEditMinor(m)}
                              className="btn btn-sm btn-outline-light"
                            >
                              <Pencil size={14} />
                              <span>Modifier</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteMinor(m.id)}
                              className="btn btn-sm btn-outline-light"
                              style={{ color: '#DC2626', borderColor: 'rgba(239, 68, 68, 0.35)' }}
                            >
                              <Trash2 size={14} />
                              <span>Supprimer</span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: DOSSIERS & DOCUMENTS */}
              {activeTab === 'membership' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                  <div className="flex-between" style={{ flexWrap: 'wrap', gap: 12 }}>
                    <div>
                      <h2 className="display-md">Mon Adhésion &amp; Aides</h2>
                      <p className="text-muted-light" style={{ margin: '4px 0 0', fontSize: '0.92rem' }}>
                        Vue synthétique de vos adhésions (titulaire et mineurs), aides appliquées et pièces justificatives.
                      </p>
                    </div>
                    <Link to="/adhesion" className="btn btn-sm btn-primary">
                      <Plus size={15} />
                      <span>Nouveau dossier</span>
                    </Link>
                  </div>

                  {memberships.length > 0 && (
                    <div
                      className="card card-offwhite"
                      style={{
                        padding: 14,
                        display: 'flex',
                        flexWrap: 'wrap',
                        gap: 10,
                        alignItems: 'flex-end',
                      }}
                    >
                      <label className="field" style={{ flex: '1 1 150px', margin: 0 }}>
                        <span className="field-label" style={{ fontSize: '0.75rem' }}>Saison / Année</span>
                        <select
                          className="select"
                          value={membershipSeasonFilter}
                          onChange={(e) => setMembershipSeasonFilter(e.target.value)}
                        >
                          <option value="all">Toutes les saisons</option>
                          {membershipFilterOptions.seasons.map((s) => (
                            <option key={s} value={s}>
                              Saison {s}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="field" style={{ flex: '1 1 150px', margin: 0 }}>
                        <span className="field-label" style={{ fontSize: '0.75rem' }}>Tranche d’âge</span>
                        <select
                          className="select"
                          value={membershipAgeFilter}
                          onChange={(e) => setMembershipAgeFilter(e.target.value)}
                        >
                          <option value="all">Toutes les tranches</option>
                          {membershipFilterOptions.ageCategories.map((ageCat) => (
                            <option key={ageCat} value={ageCat}>
                              {ageCat} ans
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="field" style={{ flex: '1 1 180px', margin: 0 }}>
                        <span className="field-label" style={{ fontSize: '0.75rem' }}>Groupe</span>
                        <select
                          className="select"
                          value={membershipGroupFilter}
                          onChange={(e) => setMembershipGroupFilter(e.target.value)}
                        >
                          <option value="all">Tous les groupes</option>
                          {membershipFilterOptions.groups.map((grp) => (
                            <option key={grp} value={grp}>
                              {grp}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="field" style={{ flex: '1 1 170px', margin: 0 }}>
                        <span className="field-label" style={{ fontSize: '0.75rem' }}>Trier par</span>
                        <select
                          className="select"
                          value={membershipSort}
                          onChange={(e) => setMembershipSort(e.target.value)}
                        >
                          <option value="season_desc">Saison (récente → ancienne)</option>
                          <option value="season_asc">Saison (ancienne → récente)</option>
                          <option value="age_asc">Tranche d’âge</option>
                          <option value="group_asc">Groupe (A → Z)</option>
                          <option value="person_asc">Pratiquant (A → Z)</option>
                        </select>
                      </label>

                      {(membershipSeasonFilter !== 'all' ||
                        membershipAgeFilter !== 'all' ||
                        membershipGroupFilter !== 'all') && (
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-light"
                          onClick={() => {
                            setMembershipSeasonFilter('all');
                            setMembershipAgeFilter('all');
                            setMembershipGroupFilter('all');
                          }}
                        >
                          Réinitialiser
                        </button>
                      )}
                    </div>
                  )}

                  {memberships.length === 0 ? (
                    <div className="card">
                      Vous n’avez pas encore de dossier d’adhésion.{' '}
                      <Link to="/adhesion" className="text-accent-light" style={{ fontWeight: 600 }}>
                        Déposer une adhésion
                      </Link>
                    </div>
                  ) : filteredMemberships.length === 0 ? (
                    <div className="card card-offwhite">
                      Aucune adhésion ne correspond aux filtres sélectionnés.
                    </div>
                  ) : (
                    <div className="grid grid-2" style={{ gap: 16, alignItems: 'start' }}>
                      {filteredMemberships.map((m) => {
                        const badge = MEMBERSHIP_STATUS_BADGE[m.status] || {
                          cls: 'badge-neutral-light',
                          label: m.status,
                        };
                        const isMinor = Boolean(m.minor_first_name);
                        const personName = isMinor
                          ? `${m.minor_first_name} ${m.minor_last_name}`
                          : `${user?.firstName || user?.first_name || ''} ${user?.lastName || user?.last_name || ''}`.trim();
                        const requiredDocs = getRequiredDocTypes(m);
                        const docMap = new Map((m.documents || []).map((d) => [d.doc_type, d]));
                        const approvedCount = requiredDocs.filter(
                          (dt) => docMap.get(dt.key)?.status === 'approved'
                        ).length;
                        const missingOrRejectedCount = requiredDocs.filter((dt) => {
                          const doc = docMap.get(dt.key);
                          return !doc || doc.status === 'rejected';
                        }).length;
                        const isDocsExpanded =
                          expandedDocsIds[m.id] !== undefined
                            ? expandedDocsIds[m.id]
                            : missingOrRejectedCount > 0;

                        const basePrice = m.base_price_cents ?? m.final_price_cents ?? 0;
                        const discountCents = m.discount_cents || 0;
                        const hasAids =
                          discountCents > 0 ||
                          Boolean(m.pass_sport_code) ||
                          Boolean(m.promo_code) ||
                          Boolean(m.coup_de_pouce);

                        return (
                          <article
                            key={m.id}
                            className="card accent-bar-top"
                            style={{
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 14,
                              padding: 18,
                            }}
                          >
                            {/* Card Header: Badges + Person + Group */}
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                              <div className="flex-between" style={{ gap: 8, flexWrap: 'wrap' }}>
                                <div className="flex-row" style={{ gap: 6, flexWrap: 'wrap' }}>
                                  <span className="badge badge-neutral-light font-mono">
                                    Saison {m.season}
                                  </span>
                                  {m.age_category && (
                                    <span className="badge badge-neutral-light">
                                      {m.age_category} ans
                                    </span>
                                  )}
                                  <span className="badge badge-neutral-light">
                                    {isMinor ? 'Mineur' : 'Titulaire'}
                                  </span>
                                </div>
                                <span className={`badge ${badge.cls}`}>{badge.label}</span>
                              </div>

                              <div>
                                <h3 className="display-md" style={{ fontSize: '1.15rem', margin: 0 }}>
                                  {personName || 'Adhérent'}
                                </h3>
                                <div
                                  className="text-muted-light"
                                  style={{ fontSize: '0.88rem', fontWeight: 600, marginTop: 2 }}
                                >
                                  {m.group_name}
                                </div>
                              </div>
                            </div>

                            {/* Financial & Aids Strip */}
                            <div
                              className="grid grid-3"
                              style={{
                                gap: 10,
                                padding: 12,
                                backgroundColor: 'var(--bg-offwhite)',
                                border: '1px solid var(--border-light)',
                                borderRadius: 'var(--radius)',
                              }}
                            >
                              <div>
                                <div className="font-mono text-muted-light" style={{ fontSize: '0.68rem' }}>
                                  TARIF DE BASE
                                </div>
                                <div className="font-mono" style={{ fontWeight: 700, fontSize: '0.95rem', marginTop: 2 }}>
                                  {formatEuros(basePrice)}
                                </div>
                              </div>
                              <div>
                                <div className="font-mono text-muted-light" style={{ fontSize: '0.68rem' }}>
                                  AIDES / RÉDUC.
                                </div>
                                <div
                                  className="font-mono"
                                  style={{
                                    fontWeight: 700,
                                    fontSize: '0.95rem',
                                    marginTop: 2,
                                    color: discountCents > 0 ? '#059669' : undefined,
                                  }}
                                >
                                  {discountCents > 0 ? `-${formatEuros(discountCents)}` : '0,00 €'}
                                </div>
                              </div>
                              <div style={{ textAlign: 'right' }}>
                                <div className="font-mono text-muted-light" style={{ fontSize: '0.68rem' }}>
                                  MONTANT NET
                                </div>
                                <div
                                  className="font-mono text-accent-light"
                                  style={{ fontWeight: 800, fontSize: '1.1rem', marginTop: 2 }}
                                >
                                  {formatEuros(m.final_price_cents)}
                                </div>
                              </div>
                            </div>

                            {/* Aids Badges */}
                            {hasAids && (
                              <div className="flex-row" style={{ gap: 6, flexWrap: 'wrap' }}>
                                {m.pass_sport_code && (
                                  <span className="badge badge-accent-light font-mono">
                                    <Award size={12} /> Pass’Sport ({m.pass_sport_code})
                                  </span>
                                )}
                                {m.coup_de_pouce && (
                                  <span className="badge badge-accent-light font-mono">
                                    Coup de Pouce
                                  </span>
                                )}
                                {m.promo_code && (
                                  <span className="badge badge-neutral-light font-mono">
                                    Code {m.promo_code}
                                  </span>
                                )}
                              </div>
                            )}

                            {/* Documents Toggle Header */}
                            <div
                              style={{
                                borderTop: '1px solid var(--border-light)',
                                paddingTop: 12,
                                display: 'flex',
                                flexDirection: 'column',
                                gap: 10,
                              }}
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedDocsIds((prev) => ({
                                    ...prev,
                                    [m.id]: !isDocsExpanded,
                                  }))
                                }
                                className="flex-between"
                                style={{
                                  width: '100%',
                                  background: 'transparent',
                                  border: 'none',
                                  padding: 0,
                                  cursor: 'pointer',
                                  color: 'inherit',
                                  textAlign: 'left',
                                }}
                              >
                                <span style={{ fontSize: '0.86rem', fontWeight: 600 }}>
                                  Pièces justificatives ({approvedCount}/{requiredDocs.length} validées)
                                  {missingOrRejectedCount > 0 && (
                                    <span
                                      className="badge badge-warning"
                                      style={{ marginLeft: 8, fontSize: '0.7rem' }}
                                    >
                                      {missingOrRejectedCount} à compléter
                                    </span>
                                  )}
                                </span>
                                {isDocsExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                              </button>

                              {isDocsExpanded && (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                                  {requiredDocs.map((dt) => {
                                    const doc = docMap.get(dt.key);
                                    const docBadge = doc
                                      ? DOC_STATUS_BADGE[doc.status] || {
                                          cls: 'badge-neutral-light',
                                          label: doc.status,
                                        }
                                      : null;
                                    const isUploading = uploadingKey === `${m.id}-${dt.key}`;

                                    return (
                                      <div
                                        key={dt.key}
                                        className="card card-light"
                                        style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 6 }}
                                      >
                                        <div className="flex-between" style={{ gap: 8 }}>
                                          <strong style={{ fontSize: '0.84rem' }}>{dt.label}</strong>
                                          {docBadge ? (
                                            <span className={`badge ${docBadge.cls}`}>{docBadge.label}</span>
                                          ) : (
                                            <span className="badge badge-neutral-light">Non déposé</span>
                                          )}
                                        </div>

                                        {doc?.review_note && (
                                          <div
                                            className="text-muted-light"
                                            style={{
                                              fontSize: '0.78rem',
                                              color: doc.status === 'rejected' ? '#DC2626' : undefined,
                                            }}
                                          >
                                            Note : {doc.review_note}
                                          </div>
                                        )}

                                        <div className="flex-between" style={{ gap: 8 }}>
                                          {doc?.file_url ? (
                                            <a
                                              href={doc.file_url}
                                              target="_blank"
                                              rel="noreferrer"
                                              className="btn btn-sm btn-outline-light"
                                            >
                                              <ExternalLink size={12} />
                                              <span>Voir</span>
                                            </a>
                                          ) : (
                                            <span className="text-muted-light" style={{ fontSize: '0.78rem' }}>
                                              Aucun fichier
                                            </span>
                                          )}

                                          {!doc || doc.status === 'rejected' ? (
                                            <label
                                              className="btn btn-sm btn-dark"
                                              style={{ cursor: isUploading ? 'wait' : 'pointer' }}
                                            >
                                              <Upload size={12} />
                                              <span>{isUploading ? 'Envoi...' : doc ? 'Remplacer' : 'Déposer'}</span>
                                              <input
                                                type="file"
                                                accept=".pdf,.jpg,.jpeg,.png,.webp"
                                                style={{ display: 'none' }}
                                                disabled={isUploading}
                                                onChange={(e) => {
                                                  const f = e.target.files?.[0];
                                                  if (f) handleUploadDoc(m.id, dt.key, f);
                                                  e.target.value = '';
                                                }}
                                              />
                                            </label>
                                          ) : (
                                            <span
                                              className="flex-row text-muted-light"
                                              style={{ gap: 4, fontSize: '0.75rem' }}
                                              title="Pièce verrouillée après dépôt"
                                            >
                                              <Lock size={12} />
                                              <span>Verrouillée</span>
                                            </span>
                                          )}
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>

                            {/* Card Footer Actions */}
                            {(m.capture_status === 'authorized' ||
                              m.status === 'draft' ||
                              ((m.status === 'pending_payment' || (m.status === 'pending_docs' && !m.paid_at)) &&
                                Number(m.final_price_cents) > 0) ||
                              (m.status === 'active' &&
                                (Number(m.final_price_cents || 0) === 0 ||
                                  m.capture_status === 'captured' ||
                                  (m.paid_at && m.capture_status !== 'authorized')))) && (
                              <div
                                style={{
                                  borderTop: '1px solid var(--border-light)',
                                  paddingTop: 12,
                                  display: 'flex',
                                  justifyContent: 'flex-end',
                                  gap: 8,
                                  flexWrap: 'wrap',
                                }}
                              >
                                {m.capture_status === 'authorized' ? (
                                  <span className="badge badge-accent-light">
                                    Empreinte validée — en attente de capture
                                  </span>
                                ) : (
                                  (m.status === 'draft' ||
                                    ((m.status === 'pending_payment' || (m.status === 'pending_docs' && !m.paid_at)) &&
                                      Number(m.final_price_cents) > 0)) && (
                                    <button
                                      type="button"
                                      disabled={checkoutBusyId === m.id}
                                      onClick={() => handleMembershipCheckout(m)}
                                      className="btn btn-primary btn-sm"
                                    >
                                      <CreditCard size={14} />
                                      <span>
                                        {checkoutBusyId === m.id
                                          ? 'Redirection...'
                                          : m.status === 'draft'
                                          ? 'Finaliser le paiement'
                                          : 'Régler maintenant'}
                                      </span>
                                    </button>
                                  )
                                )}
                                {m.status === 'active' &&
                                  (Number(m.final_price_cents || 0) === 0 ||
                                    m.capture_status === 'captured' ||
                                    (m.paid_at && m.capture_status !== 'authorized')) && (
                                    <a
                                      href={`/api/memberships/${m.id}/card`}
                                      download
                                      className="btn btn-outline-light btn-sm"
                                      style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                                    >
                                      <Download size={14} />
                                      <span>Carte d’adhérent (PDF)</span>
                                    </a>
                                  )}
                              </div>
                            )}
                          </article>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 4: CALENDAR & TRAINING (7-Day Week View) */}
              {activeTab === 'calendar' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                  <div className="flex-between" style={{ flexWrap: 'wrap', gap: 12 }}>
                    <div>
                      <h2 className="display-md">Planning de la Semaine</h2>
                      <p className="text-muted-light" style={{ margin: '4px 0 0', fontSize: '0.92rem' }}>
                        Vos créneaux personnalisés, l’arrêt de tram ou gymnase exact et les notes des encadrants.
                      </p>
                    </div>
                    {memberActiveGroups.length > 0 && (
                      <div className="flex-row" style={{ flexWrap: 'wrap', gap: 6 }}>
                        {memberActiveGroups.map((g) => (
                          <span key={g.id} className="badge badge-accent-light">
                            Groupe actif : {g.name}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Week Navigation Bar */}
                  <div className="week-toolbar">
                    <div className="week-nav-group">
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-light"
                        onClick={() => shiftWeek(-7)}
                      >
                        <ChevronLeft size={15} />
                        <span>Semaine préc.</span>
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-dark"
                        onClick={() => {
                          const now = new Date();
                          setWeekStart(getMondayOfWeek(now));
                          setMiniCalMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                        }}
                      >
                        Aujourd’hui
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-light"
                        onClick={() => shiftWeek(7)}
                      >
                        <span>Semaine suiv.</span>
                        <ChevronRight size={15} />
                      </button>

                      {/* Mini-Calendar Week Picker Popover */}
                      <div className="mini-cal-anchor" ref={miniCalRef}>
                        <button
                          type="button"
                          className={`btn btn-sm ${miniCalOpen ? 'btn-primary' : 'btn-outline-light'}`}
                          onClick={() => {
                            setMiniCalMonth(new Date(weekStart.getFullYear(), weekStart.getMonth(), 1));
                            setMiniCalOpen((o) => !o);
                          }}
                        >
                          <Calendar size={14} />
                          <span>Choisir une semaine</span>
                        </button>

                        {miniCalOpen && (
                          <div className="mini-cal-popover" role="dialog" aria-label="Sélecteur de semaine">
                            <div className="mini-cal-head">
                              <button
                                type="button"
                                className="btn btn-sm btn-outline-light"
                                style={{ padding: '4px 8px' }}
                                onClick={() =>
                                  setMiniCalMonth(
                                    (prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1)
                                  )
                                }
                                aria-label="Mois précédent"
                              >
                                <ChevronLeft size={14} />
                              </button>
                              <span className="mini-cal-title">
                                {miniCalMonth.toLocaleDateString('fr-FR', {
                                  month: 'long',
                                  year: 'numeric',
                                })}
                              </span>
                              <button
                                type="button"
                                className="btn btn-sm btn-outline-light"
                                style={{ padding: '4px 8px' }}
                                onClick={() =>
                                  setMiniCalMonth(
                                    (prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1)
                                  )
                                }
                                aria-label="Mois suivant"
                              >
                                <ChevronRight size={14} />
                              </button>
                            </div>

                            <div className="mini-cal-grid">
                              {['Lu', 'Ma', 'Me', 'Je', 'Ve', 'Sa', 'Di'].map((dow) => (
                                <div key={dow} className="mini-cal-dow">
                                  {dow}
                                </div>
                              ))}
                              {miniCalCells.map((cell) => (
                                <button
                                  key={cell.iso}
                                  type="button"
                                  className={[
                                    'mini-cal-day',
                                    !cell.inMonth ? 'mini-cal-day--muted' : '',
                                    cell.inWeek ? 'mini-cal-day--in-week' : '',
                                    cell.isToday ? 'mini-cal-day--today' : '',
                                  ]
                                    .filter(Boolean)
                                    .join(' ')}
                                  onClick={() => {
                                    setWeekStart(getMondayOfWeek(cell.dateObj));
                                    setMiniCalOpen(false);
                                  }}
                                >
                                  {cell.dayNum}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="week-nav-group">
                      <span className="week-range-label">{weekMeta.rangeLabel}</span>
                      {availableGroups.length > 0 && (
                        <select
                          className="select"
                          style={{ width: 'auto', minWidth: 180, padding: '6px 10px', fontSize: '0.85rem' }}
                          value={groupFilter}
                          onChange={(e) => setGroupFilter(e.target.value)}
                          aria-label="Filtrer par groupe"
                        >
                          <option value="all">Tous les groupes</option>
                          {availableGroups.map((g) => (
                            <option key={g.id} value={g.id}>
                              {g.name}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  </div>

                  {/* 7-Day Columns */}
                  <div className="week-grid">
                    {weekMeta.days.map((day) => (
                      <div
                        key={day.iso}
                        className={`week-day ${day.isToday ? 'week-day--today' : ''}`}
                      >
                        <div className="week-day__head">
                          <span className="week-day__name">{day.dayShort}</span>
                          <span className="week-day__num">
                            {day.dayNum} <span style={{ fontSize: '0.72rem', fontWeight: 500 }}>{day.monthShort}</span>
                          </span>
                        </div>
                        <div className="week-day__body">
                          {day.sessions.length === 0 ? (
                            <div className="week-day__empty">Aucune séance</div>
                          ) : (
                            day.sessions.map((s) => (
                              <div key={s.id} className="week-session">
                                <div className="flex-between" style={{ gap: 6 }}>
                                  <span className="week-session__time">
                                    {s.start_time} - {s.end_time}
                                  </span>
                                  <span className="badge badge-neutral-light font-mono" style={{ fontSize: '0.66rem', padding: '2px 6px' }}>
                                    {s.location_type === 'indoor' ? 'Indoor' : 'Outdoor'}
                                  </span>
                                </div>
                                <span className="badge badge-accent-light" style={{ alignSelf: 'flex-start', fontSize: '0.68rem' }}>
                                  {s.group_name}
                                </span>
                                <div className="week-session__title">{s.title}</div>
                                <div className="week-session__meta">
                                  <MapPin size={13} className="text-accent-light" style={{ flexShrink: 0, marginTop: 2 }} />
                                  <span>
                                    <strong>{s.meeting_point}</strong>
                                  </span>
                                </div>
                                {s.notes && (
                                  <div className="week-session__notes">{s.notes}</div>
                                )}
                                {s.my_attendance?.length > 0 && (
                                  <div className="flex-row" style={{ flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
                                    {s.my_attendance.map((att, idx) => (
                                      <span
                                        key={idx}
                                        className={`badge ${
                                          att.status === 'present'
                                            ? 'badge-success'
                                            : att.status === 'excused'
                                            ? 'badge-warning'
                                            : 'badge-danger'
                                        }`}
                                        style={{ fontSize: '0.65rem' }}
                                      >
                                        {att.minor_first_name ? `${att.minor_first_name} : ` : ''}
                                        {att.status === 'present'
                                          ? 'Présent'
                                          : att.status === 'excused'
                                          ? 'Excusé'
                                          : 'Absent'}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Invited Events below the 7-day grid */}
                  <div className="card card-offwhite">
                    <div className="flex-between mb-2" style={{ flexWrap: 'wrap', gap: 10 }}>
                      <div>
                        <h3 className="display-md" style={{ fontSize: '1.1rem' }}>
                          Événements &amp; Stages pour vos groupes
                        </h3>
                        <p className="text-muted-light" style={{ margin: '2px 0 0', fontSize: '0.84rem' }}>
                          Événements ciblant vos groupes ou auxquels vous êtes inscrit.
                        </p>
                      </div>
                      <Link to="/stages-et-evenements" className="btn btn-sm btn-outline-light">
                        <Ticket size={14} />
                        <span>Tous les événements</span>
                      </Link>
                    </div>

                    {invitedEvents.length === 0 ? (
                      <div className="text-muted-light" style={{ fontSize: '0.88rem' }}>
                        Aucun événement ciblé pour vos groupes actuellement.
                      </div>
                    ) : (
                      <div className="grid grid-2" style={{ gap: 12 }}>
                        {invitedEvents.map((ev) => (
                          <div
                            key={ev.id}
                            className="card"
                            style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 8 }}
                          >
                            <div className="flex-between" style={{ gap: 8 }}>
                              <span className="badge badge-accent-light font-mono">
                                {EVENT_TYPE_LABELS[ev.event_type] || ev.event_type}
                              </span>
                              <span className="font-mono text-muted-light" style={{ fontSize: '0.78rem' }}>
                                {ev.start_date}
                              </span>
                            </div>
                            <strong style={{ fontSize: '0.98rem' }}>{ev.title}</strong>
                            <div className="flex-row text-muted-light" style={{ fontSize: '0.82rem' }}>
                              <MapPin size={13} />
                              <span>{ev.location}</span>
                            </div>
                            <div className="flex-between mt-1" style={{ gap: 8, flexWrap: 'wrap' }}>
                              {ev.registration_mode === 'none' ? (
                                <span className="badge badge-neutral-light">Information</span>
                              ) : ev.is_registered ? (
                                <span className="badge badge-success">Inscrit</span>
                              ) : (
                                <span className="badge badge-neutral-light">
                                  {ev.registration_mode === 'ticket' && Number(ev.price_member_cents) > 0
                                    ? `${(Number(ev.price_member_cents) / 100).toFixed(2)} € (adhérent)`
                                    : 'Gratuit'}
                                </span>
                              )}
                              <div className="flex-row" style={{ gap: 6 }}>
                                {ev.is_registered && ev.registration_mode === 'rsvp' && (
                                  <button
                                    type="button"
                                    className="btn btn-sm btn-outline-light"
                                    onClick={() => handleMemberEventCancel(ev)}
                                  >
                                    <span>Se désinscrire</span>
                                  </button>
                                )}
                                {!ev.is_registered && ev.registration_mode !== 'none' && (
                                  <button
                                    type="button"
                                    className="btn btn-sm btn-primary"
                                    onClick={() => handleMemberEventRegister(ev)}
                                  >
                                    <span>
                                      {ev.registration_mode === 'ticket' && Number(ev.price_member_cents) > 0
                                        ? `S’inscrire (${(Number(ev.price_member_cents) / 100).toFixed(2)} €)`
                                        : 'Je participe'}
                                    </span>
                                  </button>
                                )}
                                {ev.is_public && (
                                  <Link to="/stages-et-evenements" className="btn btn-sm btn-dark">
                                    <span>Détails</span>
                                    <ExternalLink size={13} />
                                  </Link>
                                )}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 5: TICKETS QR */}
              {activeTab === 'tickets' && (
                <div>
                  <div className="flex-between mb-3">
                    <div>
                      <h2 className="display-md">Mes Confirmations d’Inscription (QR)</h2>
                      <p className="text-muted-light" style={{ margin: '4px 0 0', fontSize: '0.92rem' }}>
                        Présentez ce QR Code à l’encadrant lors de l’émargement à l’événement.
                      </p>
                    </div>
                    <Link to="/stages-et-evenements" className="btn btn-sm btn-primary">
                      <Ticket size={15} />
                      <span>Voir les stages</span>
                    </Link>
                  </div>

                  {tickets.filter((t) => t.status === 'confirmed').length === 0 ? (
                    <div className="card card-offwhite">Aucune inscription confirmée pour le moment.</div>
                  ) : (
                    <div className="grid grid-3">
                      {tickets
                        .filter((t) => t.status === 'confirmed')
                        .map((t) => (
                          <div key={t.id} className="card card-offwhite" style={{ textAlign: 'center' }}>
                            <div className="flex-between mb-2">
                              <span className="badge badge-success">Confirmé</span>
                              {t.checked_in_at && (
                                <span className="badge badge-accent-light">Pointé</span>
                              )}
                            </div>

                          <h3 className="display-md" style={{ fontSize: '1.1rem' }}>
                            {t.event_title}
                          </h3>
                          <div className="text-muted-light font-mono mt-1" style={{ fontSize: '0.8rem' }}>
                            {t.start_date} • {t.location}
                          </div>
                          <div className="mt-1" style={{ fontWeight: 600 }}>
                            {t.participant_name}
                          </div>

                          <div
                            style={{
                              display: 'inline-block',
                              padding: 14,
                              marginTop: 14,
                              backgroundColor: '#FFFFFF',
                              border: '1px solid var(--border-light-strong)',
                              borderRadius: 'var(--radius)',
                            }}
                          >
                            <QRCodeSVG value={t.qr_payload || t.ticket_code || ''} size={140} />
                          </div>

                          <div className="font-mono mt-2" style={{ fontWeight: 700, fontSize: '0.9rem' }}>
                            {t.ticket_code}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 6: ORDERS */}
              {activeTab === 'orders' && (
                <div>
                  <div className="flex-between mb-3">
                    <div>
                      <h2 className="display-md">Mes Commandes Boutique</h2>
                      <p className="text-muted-light" style={{ margin: '4px 0 0', fontSize: '0.92rem' }}>
                        Retrait en main propre aux entraînements.
                      </p>
                    </div>
                    <Link to="/boutique" className="btn btn-sm btn-primary">
                      <ShoppingBag size={15} />
                      <span>Aller à la boutique</span>
                    </Link>
                  </div>

                  {orders.length === 0 ? (
                    <div className="card card-offwhite">Aucune commande passée.</div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                      {orders.map((ord) => {
                        const st = ORDER_STATUS_BADGE[ord.status] || {
                          cls: 'badge-neutral-light',
                          label: ord.status,
                        };
                        return (
                          <div key={ord.id} className="card card-offwhite">
                            <div className="flex-between">
                              <div className="flex-row">
                                <span className="font-mono" style={{ fontWeight: 700 }}>
                                  Commande #{ord.id}
                                </span>
                                <span className={`badge ${st.cls}`}>{st.label}</span>
                              </div>
                              <div className="font-mono" style={{ fontWeight: 700, fontSize: '1.1rem' }}>
                                {formatEuros(ord.final_cents)}
                              </div>
                            </div>

                            <div className="mt-2" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                              {(ord.items || []).map((item) => (
                                <div key={item.id} className="flex-between" style={{ fontSize: '0.9rem' }}>
                                  <span>
                                    {item.quantity}× {item.product_name} ({item.variant_label})
                                  </span>
                                  <span className="font-mono">
                                    {formatEuros(item.unit_price_cents * item.quantity)}
                                  </span>
                                </div>
                              ))}
                            </div>

                            {ord.status === 'pending_payment' &&
                              ord.stripe_session_id?.startsWith('cs_demo_') && (
                                <div className="mt-2">
                                  <button
                                    type="button"
                                    className="btn btn-primary btn-sm"
                                    onClick={() =>
                                      handleConfirmDemoPayment({
                                        type: 'order',
                                        entityId: ord.id,
                                        sessionId: ord.stripe_session_id,
                                      })
                                    }
                                  >
                                    <CheckCircle2 size={14} />
                                    <span>Confirmer le paiement (Mode Démo)</span>
                                  </button>
                                </div>
                              )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 7: SECURITY & PASSWORD */}
              {activeTab === 'security' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 20, maxWidth: 620 }}>
                  <div className="card card-offwhite">
                    <div className="flex-between" style={{ flexWrap: 'wrap', gap: 10 }}>
                      <div>
                        <h2 className="display-md mb-1">Adresse e-mail</h2>
                        <div className="text-muted-light" style={{ fontSize: '0.9rem' }}>
                          {user?.email}
                        </div>
                      </div>
                      {user?.email_verified ? (
                        <span className="badge badge-success">E-mail vérifié</span>
                      ) : (
                        <span className="badge badge-warning">En attente de confirmation</span>
                      )}
                    </div>
                    {!user?.email_verified && (
                      <button
                        type="button"
                        disabled={resendingVerification}
                        onClick={handleResendVerification}
                        className="btn btn-primary btn-sm mt-3"
                      >
                        <Mail size={14} />
                        <span>
                          {resendingVerification ? 'Envoi...' : 'Renvoyer le mail de confirmation'}
                        </span>
                      </button>
                    )}
                  </div>

                  <div className="card card-offwhite">
                    <h2 className="display-md mb-1">Changer mon mot de passe</h2>
                    <p className="text-muted-light" style={{ fontSize: '0.9rem', marginTop: 0 }}>
                      Modifiez votre mot de passe à tout moment (minimum 8 caractères).
                    </p>
                    <form
                      onSubmit={handleChangePassword}
                      className="mt-2"
                      style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
                    >
                      <label className="field">
                        <span className="field-label">Mot de passe actuel</span>
                        <input
                          type="password"
                          className="input"
                          required
                          value={pwForm.current}
                          onChange={(e) => setPwForm((p) => ({ ...p, current: e.target.value }))}
                        />
                      </label>
                      <div className="grid grid-2" style={{ gap: 12 }}>
                        <label className="field">
                          <span className="field-label">Nouveau mot de passe</span>
                          <input
                            type="password"
                            className="input"
                            minLength={8}
                            required
                            value={pwForm.next}
                            onChange={(e) => setPwForm((p) => ({ ...p, next: e.target.value }))}
                          />
                        </label>
                        <label className="field">
                          <span className="field-label">Confirmer</span>
                          <input
                            type="password"
                            className="input"
                            minLength={8}
                            required
                            value={pwForm.confirm}
                            onChange={(e) => setPwForm((p) => ({ ...p, confirm: e.target.value }))}
                          />
                        </label>
                      </div>
                      <button type="submit" disabled={pwBusy} className="btn btn-primary btn-sm" style={{ alignSelf: 'flex-start' }}>
                        <Lock size={14} />
                        <span>{pwBusy ? 'Enregistrement...' : 'Mettre à jour le mot de passe'}</span>
                      </button>
                    </form>
                  </div>

                  <div className="card card-offwhite">
                  <div className="flex-between mb-2">
                    <h2 className="display-md">Double Authentification (TOTP)</h2>
                    <span
                      className={`badge ${
                        user?.totpEnabled || user?.totp_enabled ? 'badge-success' : 'badge-neutral-light'
                      }`}
                    >
                      {user?.totpEnabled || user?.totp_enabled ? 'Activée' : 'Désactivée'}
                    </span>
                  </div>
                  <p className="text-muted-light" style={{ fontSize: '0.92rem' }}>
                    Protégez votre compte (fortement recommandé pour les encadrants et le bureau)
                    avec un code temporaire généré par Google Authenticator, Authy ou 1Password.
                  </p>

                  {!(user?.totpEnabled || user?.totp_enabled) ? (
                    <div className="mt-3">
                      {!twoFaSetup ? (
                        <button
                          type="button"
                          disabled={twoFaBusy}
                          onClick={handleSetup2FA}
                          className="btn btn-primary"
                        >
                          <Lock size={16} />
                          <span>{twoFaBusy ? 'Génération...' : 'Configurer la 2FA'}</span>
                        </button>
                      ) : (
                        <form
                          onSubmit={handleVerify2FASetup}
                          style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
                        >
                          <div className="card card-light" style={{ textAlign: 'center' }}>
                            <p style={{ fontSize: '0.88rem', marginTop: 0 }}>
                              Scannez ce QR Code avec votre application d’authentification :
                            </p>
                            {twoFaSetup.qrDataUrl ? (
                              <img
                                src={twoFaSetup.qrDataUrl}
                                alt="QR Code 2FA"
                                style={{ width: 180, height: 180, margin: '0 auto' }}
                              />
                            ) : (
                              <QRCodeSVG value={twoFaSetup.otpauthUrl || ''} size={180} />
                            )}
                            <div className="font-mono text-muted-light mt-2" style={{ fontSize: '0.78rem' }}>
                              Clé manuelle : <strong>{twoFaSetup.secret}</strong>
                            </div>
                          </div>

                          <label className="field">
                            <span className="field-label">Code à 6 chiffres pour confirmer</span>
                            <input
                              type="text"
                              inputMode="numeric"
                              maxLength={6}
                              required
                              className="input font-mono"
                              placeholder="123456"
                              value={twoFaCode}
                              onChange={(e) => setTwoFaCode(e.target.value)}
                            />
                          </label>

                          <div className="flex-row">
                            <button type="submit" disabled={twoFaBusy} className="btn btn-primary">
                              <ShieldCheck size={16} />
                              <span>Activer la 2FA</span>
                            </button>
                            <button
                              type="button"
                              className="btn btn-outline-light"
                              onClick={() => setTwoFaSetup(null)}
                            >
                              Annuler
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  ) : (
                    <form
                      onSubmit={handleDisable2FA}
                      className="mt-3"
                      style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
                    >
                      <div className="alert alert-info">
                        <ShieldCheck size={18} className="text-accent-light" />
                        <span>
                          Pour désactiver la 2FA, saisissez votre mot de passe actuel ou un code TOTP
                          valide.
                        </span>
                      </div>
                      <label className="field">
                        <span className="field-label">Mot de passe actuel</span>
                        <input
                          type="password"
                          className="input"
                          value={disablePassword}
                          onChange={(e) => setDisablePassword(e.target.value)}
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">Ou code TOTP à 6 chiffres</span>
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          className="input font-mono"
                          value={disableCode}
                          onChange={(e) => setDisableCode(e.target.value)}
                        />
                      </label>
                      <button
                        type="submit"
                        disabled={twoFaBusy}
                        className="btn btn-outline-light"
                        style={{ alignSelf: 'flex-start', color: '#DC2626', borderColor: 'rgba(239,68,68,0.4)' }}
                      >
                        <Unlock size={15} />
                        <span>Désactiver la 2FA</span>
                      </button>
                    </form>
                  )}
                  </div>
                </div>
              )}
            </>
          )}

      {/* Minor Modal */}
      {minorModalOpen &&
        createPortal(
          <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-panel">
            <div className="flex-between mb-2">
              <span className="badge badge-accent-light">
                {editingMinor ? 'Modifier le profil' : 'Nouveau profil mineur'}
              </span>
              <button
                type="button"
                className="btn btn-sm btn-outline-light"
                onClick={() => setMinorModalOpen(false)}
              >
                Fermer
              </button>
            </div>
            <h2 className="display-md">
              {editingMinor ? `${editingMinor.first_name} ${editingMinor.last_name}` : 'Ajouter un mineur'}
            </h2>
            <form
              onSubmit={handleSaveMinor}
              className="mt-3"
              style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
            >
              <label className="field">
                <span className="field-label">Prénom</span>
                <input
                  className="input"
                  required
                  value={minorForm.first_name}
                  onChange={(e) => setMinorForm((p) => ({ ...p, first_name: e.target.value }))}
                />
              </label>
              <label className="field">
                <span className="field-label">Nom</span>
                <input
                  className="input"
                  required
                  value={minorForm.last_name}
                  onChange={(e) => setMinorForm((p) => ({ ...p, last_name: e.target.value }))}
                />
              </label>
              <label className="field">
                <span className="field-label">Date de naissance</span>
                <input
                  type="date"
                  className="input"
                  required
                  value={minorForm.birth_date}
                  onChange={(e) => setMinorForm((p) => ({ ...p, birth_date: e.target.value }))}
                />
              </label>
              <label className="field">
                <span className="field-label">Genre</span>
                <select
                  className="select"
                  value={minorForm.gender}
                  onChange={(e) => setMinorForm((p) => ({ ...p, gender: e.target.value }))}
                >
                  <option value="">Non précisé</option>
                  <option value="homme">Homme</option>
                  <option value="femme">Femme</option>
                  <option value="autre">Autre</option>
                </select>
              </label>
              <div
                className="alert alert-info"
                style={{ fontSize: '0.84rem', lineHeight: 1.45, margin: 0 }}
              >
                <div>
                  <strong>1er contact d&apos;urgence automatique :</strong> le titulaire du compte (
                  <strong>
                    {user?.firstName || user?.first_name || ''} {user?.lastName || user?.last_name || ''}
                  </strong>
                  {user?.phone ? ` - ${user.phone}` : ''}).
                  <br />
                  Les champs ci-dessous servent pour le <strong>2e contact d&apos;urgence</strong>.
                </div>
              </div>
              <label className="field">
                <span className="field-label">
                  Votre lien avec l&apos;enfant (1er contact d&apos;urgence)
                </span>
                <select
                  className="select"
                  value={minorForm.parent_relationship}
                  onChange={(e) =>
                    setMinorForm((p) => ({ ...p, parent_relationship: e.target.value }))
                  }
                >
                  <option value="">Non précisé</option>
                  {RELATIONSHIP_OPTIONS.map((rel) => (
                    <option key={rel} value={rel}>
                      {rel}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field-label">2e contact d&apos;urgence - Nom</span>
                <input
                  className="input"
                  placeholder="Nom et prénom du 2e contact"
                  value={minorForm.emergency_contact_name}
                  onChange={(e) =>
                    setMinorForm((p) => ({ ...p, emergency_contact_name: e.target.value }))
                  }
                />
              </label>
              <label className="field">
                <span className="field-label">2e contact d&apos;urgence - Téléphone</span>
                <input
                  type="tel"
                  className="input"
                  placeholder="06 12 34 56 78"
                  value={minorForm.emergency_contact_phone}
                  onChange={(e) =>
                    setMinorForm((p) => ({ ...p, emergency_contact_phone: e.target.value }))
                  }
                />
              </label>
              <label className="field">
                <span className="field-label">Lien du 2e contact avec l&apos;enfant</span>
                <select
                  className="select"
                  value={minorForm.emergency_contact_relationship}
                  onChange={(e) =>
                    setMinorForm((p) => ({
                      ...p,
                      emergency_contact_relationship: e.target.value,
                    }))
                  }
                >
                  <option value="">Non précisé</option>
                  {RELATIONSHIP_OPTIONS.map((rel) => (
                    <option key={rel} value={rel}>
                      {rel}
                    </option>
                  ))}
                </select>
              </label>
              <button type="submit" disabled={savingMinor} className="btn btn-primary">
                <span>{savingMinor ? 'Enregistrement...' : 'Enregistrer'}</span>
              </button>
            </form>
          </div>
        </div>,
        document.body
      )}
      <StripeEmbeddedModal
        isOpen={Boolean(embeddedStripe)}
        clientSecret={embeddedStripe?.clientSecret}
        sessionId={embeddedStripe?.sessionId}
        title={embeddedStripe?.title}
        subtitle={embeddedStripe?.subtitle}
        onClose={() => setEmbeddedStripe(null)}
        onCompleted={async () => {
          setEmbeddedStripe(null);
          notify({ type: 'success', text: 'Paiement / empreinte Stripe enregistré(e) !' });
          await loadAll();
        }}
      />
    </AppShell>
  );
}
