import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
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
  Image,
  Upload,
  ChevronLeft,
  ChevronRight,
  ArrowUp,
  ArrowDown,
  Copy,
  X,
  Search,
  ArrowLeft,
  UserCheck,
  MessageSquare,
  Send,
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import AppShell from '../components/AppShell';
import { useToast } from '../components/Toast';

const ADMIN_TABS = [
  {
    id: 'overview',
    label: 'Tableau de bord',
    icon: BarChart3,
    group: 'Opérations',
    roles: ['super_admin', 'secretaire', 'tresoriere'],
  },
  {
    id: 'calendar',
    label: 'Calendrier & Événements',
    icon: Calendar,
    group: 'Opérations',
    roles: ['super_admin', 'secretaire', 'tresoriere', 'encadrant'],
  },
  {
    id: 'dossiers',
    label: 'Dossiers & Pièces',
    icon: FileCheck2,
    group: 'Adhérents',
    roles: ['super_admin', 'secretaire'],
  },
  {
    id: 'members',
    label: 'Membres & Rôles',
    icon: Users,
    group: 'Adhérents',
    roles: ['super_admin', 'secretaire', 'tresoriere'],
  },
  {
    id: 'pricing',
    label: 'Tarifs & Réglages',
    icon: Sliders,
    group: 'Offre & Boutique',
    roles: ['super_admin', 'secretaire', 'tresoriere'],
  },
  {
    id: 'shop',
    label: 'Boutique & Commandes',
    icon: ShoppingBag,
    group: 'Offre & Boutique',
    roles: ['super_admin', 'secretaire', 'tresoriere'],
  },
  {
    id: 'promos',
    label: "Promos & Pass'Sport",
    icon: Tag,
    group: 'Offre & Boutique',
    roles: ['super_admin', 'secretaire', 'tresoriere'],
  },
  {
    id: 'content',
    label: 'Contenu & Photos',
    icon: Image,
    group: 'Contenu & Système',
    roles: ['super_admin', 'secretaire'],
  },
  {
    id: 'brevo',
    label: 'Brevo & RGPD',
    icon: Mail,
    group: 'Contenu & Système',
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

function getMondayOfWeek(baseDate) {
  const d = new Date(baseDate);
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

const CALENDAR_TYPE_META = {
  cours: {
    label: 'Cours',
    color: '#E14D2A',
    bg: 'rgba(225, 77, 42, 0.14)',
    border: 'rgba(225, 77, 42, 0.42)',
  },
  sortie: {
    label: 'Sortie',
    color: '#0284C7',
    bg: 'rgba(2, 132, 199, 0.14)',
    border: 'rgba(2, 132, 199, 0.42)',
  },
  stage: {
    label: 'Stage',
    color: '#16A34A',
    bg: 'rgba(22, 163, 74, 0.14)',
    border: 'rgba(22, 163, 74, 0.42)',
  },
  evenement_special: {
    label: 'Événement spécial',
    color: '#9333EA',
    bg: 'rgba(147, 51, 234, 0.14)',
    border: 'rgba(147, 51, 234, 0.42)',
  },
};

function getCalendarTypeMeta(eventType) {
  if (CALENDAR_TYPE_META[eventType]) return CALENDAR_TYPE_META[eventType];
  return {
    ...CALENDAR_TYPE_META.evenement_special,
    label: eventType ? eventType.charAt(0).toUpperCase() + eventType.slice(1) : 'Événement',
  };
}

function getCalendarTypeDefaults(eventType) {
  if (eventType === 'cours') {
    return {
      is_public: false,
      registration_mode: 'none',
      enable_attendance: true,
      start_time: '18:30',
      end_time: '20:00',
      location_type: 'outdoor',
    };
  }
  if (eventType === 'sortie') {
    return {
      is_public: false,
      registration_mode: 'rsvp',
      enable_attendance: true,
      start_time: '14:00',
      end_time: '17:00',
      location_type: 'outdoor',
    };
  }
  if (eventType === 'stage') {
    return {
      is_public: true,
      registration_mode: 'ticket',
      enable_attendance: false,
      start_time: '10:00',
      end_time: '16:00',
      location_type: 'indoor',
    };
  }
  return {
    is_public: true,
    registration_mode: 'ticket',
    enable_attendance: false,
    start_time: '14:00',
    end_time: '18:00',
    location_type: 'outdoor',
  };
}

export default function AdminCockpit() {
  const { user } = useAuth();
  const toast = useToast();
  const role = user?.role || 'membre';
  const [searchParams, setSearchParams] = useSearchParams();

  const allowedTabs = useMemo(
    () => ADMIN_TABS.filter((t) => t.roles.includes(role)),
    [role]
  );

  const [activeTab, setActiveTab] = useState(() => {
    const raw = searchParams.get('tab');
    const requested = raw === 'planning' || raw === 'events' ? 'calendar' : raw;
    if (requested && allowedTabs.some((t) => t.id === requested)) {
      return requested;
    }
    return allowedTabs[0]?.id || 'calendar';
  });
  const [feedback, setFeedbackState] = useState({ type: '', text: '' });
  const setFeedback = useCallback(
    (next) => {
      setFeedbackState(next);
      if (!next?.text) return;
      if (next.type === 'success') toast.ok(next.text);
      else if (next.type === 'danger') toast.error(next.text);
      else if (next.type === 'warning') toast.warn(next.text);
      else toast.info(next.text);
    },
    [toast]
  );
  const [loading, setLoading] = useState(false);

  // Data states
  const [stats, setStats] = useState(null);
  const [members, setMembers] = useState([]);
  const [memberSearch, setMemberSearch] = useState('');
  const [memberGroupFilter, setMemberGroupFilter] = useState('all');
  const [memberRoleFilter, setMemberRoleFilter] = useState('all');
  const [memberQuickFilter, setMemberQuickFilter] = useState('all');
  const [memberSort, setMemberSort] = useState('name_asc');
  const [selectedMemberId, setSelectedMemberId] = useState(null);
  const [memberDetailTab, setMemberDetailTab] = useState('profile');
  const [memberDraft, setMemberDraft] = useState({
    first_name: '',
    last_name: '',
    phone: '',
    role: 'membre',
    assigned_group_id: '',
    is_group_admin: false,
  });
  const [savingMemberProfile, setSavingMemberProfile] = useState(false);
  const [dossiers, setDossiers] = useState([]);
  const [dossierFilter, setDossierFilter] = useState('');
  const [reviewNotes, setReviewNotes] = useState({});

  const [courseGroups, setCourseGroups] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [calendarItems, setCalendarItems] = useState([]);
  const [calendarStats, setCalendarStats] = useState(null);
  const [calendarTypeFilter, setCalendarTypeFilter] = useState('all');
  const [calendarViewMode, setCalendarViewMode] = useState('month'); // 'month' | 'week'
  const [calendarCursorDate, setCalendarCursorDate] = useState(() => new Date());
  const [calendarModalOpen, setCalendarModalOpen] = useState(false);
  const [calendarModalTab, setCalendarModalTab] = useState('settings'); // 'settings' | 'attendance' | 'registrations' | 'chat'
  const [calendarSaving, setCalendarSaving] = useState(false);
  const [calendarForm, setCalendarForm] = useState({
    id: null,
    linked_session_id: null,
    event_type: 'cours',
    title: '',
    start_date: '',
    end_date: '',
    start_time: '18:30',
    end_time: '20:00',
    location: '',
    location_type: 'outdoor',
    description: '',
    target_group_ids: [],
    group_id: '',
    is_public: false,
    registration_mode: 'none',
    price_member_eur: 15,
    price_non_member_eur: 25,
    capacity: 30,
    family_discount_percent: 20,
    requires_authorization: true,
    enable_attendance: true,
    notify_email: false,
    image_url: '/assets/official/activite-demo.jpg',
    registrations_count: 0,
    present_count: 0,
    absent_count: 0,
    excused_count: 0,
  });
  const [calendarChatContent, setCalendarChatContent] = useState('');
  const [sendingCalendarChat, setSendingCalendarChat] = useState(false);

  const [attendanceModal, setAttendanceModal] = useState(null);
  const [attendanceDraft, setAttendanceDraft] = useState({});

  const [events, setEvents] = useState([]);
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
    image_url: '',
  });
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [editProductModal, setEditProductModal] = useState(null);
  const [savingProduct, setSavingProduct] = useState(false);
  const [deletingProductId, setDeletingProductId] = useState(null);

  const [promos, setPromos] = useState([]);
  const [promoForm, setPromoForm] = useState({
    code: '',
    kind: 'promo',
    discount_type: 'fixed',
    discount_value: 10,
    max_uses: '',
    max_uses_per_user: '',
    applicable_age_category: '',
    applicable_group_ids: [],
    applicable_event_ids: [],
    applicable_user_ids: [],
    valid_from: '',
    expires_at: '',
    active: true,
  });

  // Manual membership modal state
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [manualForm, setManualForm] = useState({
    user_id: '',
    group_id: '',
    promo_code: '',
  });
  const [manualResult, setManualResult] = useState(null);
  const [creatingManual, setCreatingManual] = useState(false);
  const [copiedCheckout, setCopiedCheckout] = useState(false);

  // Site Content & Photos state
  const [siteContentDraft, setSiteContentDraft] = useState({
    hero_title: '',
    hero_slogan: '',
    hero_subtitle: '',
    hero_slides: [],
    cours_img: '',
    demo_img: '',
    initiation_img: '',
    histoire_img: '',
  });
  const [newSlideUrl, setNewSlideUrl] = useState('');
  const [savingContent, setSavingContent] = useState(false);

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
    const raw = searchParams.get('tab');
    const requested = raw === 'planning' || raw === 'events' ? 'calendar' : raw;
    if (requested && allowedTabs.some((t) => t.id === requested)) {
      if (requested !== activeTab) {
        setActiveTab(requested);
      }
      return;
    }
    if (!allowedTabs.some((t) => t.id === activeTab) && allowedTabs.length > 0) {
      setActiveTab(allowedTabs[0].id);
    }
  }, [allowedTabs, activeTab, searchParams]);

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
        const [res, ov] = await Promise.all([
          api.get('/api/admin/members'),
          api.get('/api/public/overview').catch(() => ({ course_groups: [] })),
        ]);
        setMembers(res?.members || []);
        if (ov?.course_groups) setCourseGroups(ov.course_groups);
      } else if (tabId === 'dossiers') {
        const q = dossierFilter ? `?status=${encodeURIComponent(dossierFilter)}` : '';
        const res = await api.get(`/api/admin/dossiers${q}`);
        setDossiers(res?.dossiers || []);
      } else if (tabId === 'calendar' || tabId === 'planning' || tabId === 'events') {
        const [calRes, ov] = await Promise.all([
          api.get('/api/admin/calendar'),
          api.get('/api/public/overview').catch(() => ({ course_groups: [] })),
        ]);
        const groups = ov?.course_groups || [];
        setCourseGroups(groups);
        setCalendarItems(calRes?.items || []);
        setCalendarStats(calRes?.stats || null);
      } else if (tabId === 'shop') {
        const [prodRes, ordRes] = await Promise.all([
          api.get('/api/shop/products'),
          api.get('/api/admin/orders'),
        ]);
        setProducts(prodRes?.products || []);
        setOrders(ordRes?.orders || []);
      } else if (tabId === 'promos') {
        const [res, ov, evRes, memRes] = await Promise.all([
          api.get('/api/admin/promos'),
          api.get('/api/public/overview').catch(() => ({ course_groups: [] })),
          api.get('/api/events?all=1').catch(() => ({ events: [] })),
          api.get('/api/admin/members').catch(() => ({ members: [] })),
        ]);
        setPromos(res?.promos || []);
        if (ov?.course_groups) setCourseGroups(ov.course_groups);
        if (evRes?.events) setEvents(evRes.events);
        if (memRes?.members) setMembers(memRes.members);
      } else if (tabId === 'brevo') {
        const res = await api.get('/api/admin/email-logs');
        setEmailLogs(res?.logs || []);
      } else if (tabId === 'content') {
        const res = await api.get('/api/public/site-content');
        const c = res?.content || {};
        const slides = Array.isArray(c.hero_slides)
          ? c.hero_slides
          : Array.isArray(c.hero_carousel)
          ? c.hero_carousel
          : [];
        setSiteContentDraft({
          hero_title: c.hero_title || '',
          hero_slogan: c.hero_slogan || '',
          hero_subtitle: c.hero_subtitle || '',
          hero_slides: slides,
          cours_img: c.cours_img || '',
          demo_img: c.demo_img || '',
          initiation_img: c.initiation_img || '',
          histoire_img: c.histoire_img || '',
        });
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

  const openMemberSheet = (m) => {
    setSelectedMemberId(m.id);
    setMemberDetailTab('profile');
    setMemberDraft({
      first_name: m.first_name || '',
      last_name: m.last_name || '',
      phone: m.phone || '',
      role: m.role || 'membre',
      assigned_group_id: m.assigned_group_id ? String(m.assigned_group_id) : (m.primary_group_id ? String(m.primary_group_id) : ''),
      is_group_admin: Boolean(m.is_group_admin),
    });
  };

  const handleSaveMemberProfile = async (e) => {
    e.preventDefault();
    if (!selectedMemberId) return;
    setSavingMemberProfile(true);
    try {
      await api.put(`/api/admin/members/${selectedMemberId}/profile`, {
        first_name: memberDraft.first_name,
        last_name: memberDraft.last_name,
        phone: memberDraft.phone,
        assigned_group_id: memberDraft.assigned_group_id ? Number(memberDraft.assigned_group_id) : null,
        is_group_admin: memberDraft.is_group_admin,
      });
      const currentMember = members.find((m) => m.id === selectedMemberId);
      if (role === 'super_admin' && currentMember && memberDraft.role !== currentMember.role) {
        await api.put(`/api/admin/members/${selectedMemberId}/role`, { role: memberDraft.role });
      }
      setFeedback({ type: 'success', text: 'Fiche membre enregistrée.' });
      await loadTabData('members');
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message || 'Erreur lors de la sauvegarde.' });
    } finally {
      setSavingMemberProfile(false);
    }
  };

  const selectedMember = useMemo(
    () => members.find((m) => m.id === selectedMemberId) || null,
    [members, selectedMemberId]
  );

  const filteredSortedMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    const list = members.filter((m) => {
      if (memberQuickFilter === 'active' && m.active_memberships_count <= 0) return false;
      if (memberQuickFilter === 'staff' && m.role === 'membre') return false;
      if (memberQuickFilter === 'group_admin' && !m.is_group_admin) return false;

      if (memberRoleFilter !== 'all' && m.role !== memberRoleFilter) return false;
      if (memberGroupFilter === 'none' && m.primary_group_id) return false;
      if (
        memberGroupFilter !== 'all' &&
        memberGroupFilter !== 'none' &&
        String(m.primary_group_id || '') !== String(memberGroupFilter)
      ) {
        return false;
      }
      if (q) {
        const hay = `${m.first_name || ''} ${m.last_name || ''} ${m.email || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (memberSort === 'name_asc') {
        return `${a.last_name} ${a.first_name}`.localeCompare(`${b.last_name} ${b.first_name}`, 'fr');
      }
      if (memberSort === 'name_desc') {
        return `${b.last_name} ${b.first_name}`.localeCompare(`${a.last_name} ${a.first_name}`, 'fr');
      }
      if (memberSort === 'age_asc') {
        return (a.age ?? 999) - (b.age ?? 999);
      }
      if (memberSort === 'age_desc') {
        return (b.age ?? -1) - (a.age ?? -1);
      }
      if (memberSort === 'group') {
        return (a.primary_group_name || 'zzz').localeCompare(b.primary_group_name || 'zzz', 'fr');
      }
      if (memberSort === 'role') {
        return (a.role || '').localeCompare(b.role || '', 'fr');
      }
      return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
    });
    return list;
  }, [members, memberSearch, memberGroupFilter, memberRoleFilter, memberQuickFilter, memberSort]);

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

  const uploadMediaFile = async (file) => {
    setUploadingMedia(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await api.upload('/api/admin/media/upload', fd);
      return res?.url || '';
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message || 'Erreur lors de l’envoi de l’image.' });
      return '';
    } finally {
      setUploadingMedia(false);
    }
  };

  const openCreateCalendarModal = (dateIso = '', defaultType = 'cours') => {
    const defaults = getCalendarTypeDefaults(defaultType);
    const targetDate = dateIso || toLocalIso(new Date());
    setCalendarForm({
      id: null,
      linked_session_id: null,
      event_type: defaultType,
      title: '',
      start_date: targetDate,
      end_date: targetDate,
      start_time: defaults.start_time,
      end_time: defaults.end_time,
      location: '',
      location_type: defaults.location_type,
      description: '',
      target_group_ids: courseGroups[0] && defaultType === 'cours' ? [courseGroups[0].id] : [],
      group_id: courseGroups[0] ? String(courseGroups[0].id) : '',
      is_public: defaults.is_public,
      registration_mode: defaults.registration_mode,
      price_member_eur: 15,
      price_non_member_eur: 25,
      capacity: 30,
      family_discount_percent: 20,
      requires_authorization: true,
      enable_attendance: defaults.enable_attendance,
      notify_email: false,
      image_url: '/assets/official/activite-demo.jpg',
      registrations_count: 0,
      present_count: 0,
      absent_count: 0,
      excused_count: 0,
    });
    setAttendanceModal(null);
    setAttendanceDraft({});
    setCheckinCode('');
    setCheckinResult(null);
    setCalendarChatContent('');
    setCalendarModalTab('settings');
    setCalendarModalOpen(true);
  };

  const openEditCalendarModal = async (item) => {
    const targetIds = Array.isArray(item.target_group_ids) ? item.target_group_ids : [];
    setCalendarForm({
      id: item.id,
      linked_session_id: item.linked_session_id || null,
      event_type: item.event_type || 'stage',
      title: item.title || '',
      start_date: (item.start_date || '').slice(0, 10),
      end_date: (item.end_date || item.start_date || '').slice(0, 10),
      start_time: item.start_time || '18:30',
      end_time: item.end_time || '20:00',
      location: item.location || '',
      location_type: item.location_type || 'outdoor',
      description: item.description || '',
      target_group_ids: targetIds,
      group_id: item.group_id ? String(item.group_id) : targetIds[0] ? String(targetIds[0]) : '',
      is_public: Boolean(item.is_public),
      registration_mode: item.registration_mode || 'none',
      price_member_eur: (Number(item.price_member_cents) || 0) / 100,
      price_non_member_eur: (Number(item.price_non_member_cents) || 0) / 100,
      capacity: Number(item.capacity || 30),
      family_discount_percent: Number(item.family_discount_percent || 0),
      requires_authorization: Boolean(item.requires_authorization),
      enable_attendance: Boolean(item.enable_attendance),
      notify_email: false,
      image_url: item.image_url || '/assets/official/activite-demo.jpg',
      registrations_count: Number(item.registrations_count || 0),
      present_count: Number(item.present_count || 0),
      absent_count: Number(item.absent_count || 0),
      excused_count: Number(item.excused_count || 0),
    });
    setAttendanceModal(null);
    setAttendanceDraft({});
    setCheckinCode('');
    setCheckinResult(null);
    setCalendarChatContent('');
    setCalendarModalTab('settings');
    setCalendarModalOpen(true);

    if (item.enable_attendance && item.linked_session_id) {
      try {
        const res = await api.get(`/api/planning/sessions/${item.linked_session_id}/attendance`);
        const draft = {};
        for (const a of res.attendance || []) {
          const key = a.minor_id ? `minor-${a.minor_id}` : `user-${a.user_id}`;
          draft[key] = a.status;
        }
        setAttendanceDraft(draft);
        setAttendanceModal(res);
      } catch {
        setAttendanceModal(null);
      }
    }
  };

  const handleCalendarTypeChange = (nextType) => {
    if (!calendarForm.id) {
      const defaults = getCalendarTypeDefaults(nextType);
      setCalendarForm((p) => ({
        ...p,
        event_type: nextType,
        is_public: defaults.is_public,
        registration_mode: defaults.registration_mode,
        enable_attendance: defaults.enable_attendance,
        start_time: defaults.start_time,
        end_time: defaults.end_time,
        location_type: defaults.location_type,
      }));
    } else {
      setCalendarForm((p) => ({ ...p, event_type: nextType }));
    }
  };

  const handleSaveCalendarItem = async (e) => {
    e.preventDefault();
    if (calendarSaving) return;
    setCalendarSaving(true);
    try {
      const isTicket = calendarForm.registration_mode === 'ticket';
      const payload = {
        title: calendarForm.title.trim(),
        event_type: calendarForm.event_type,
        description: calendarForm.description?.trim() || null,
        start_date: calendarForm.start_date,
        end_date: calendarForm.end_date || calendarForm.start_date,
        start_time: calendarForm.start_time || null,
        end_time: calendarForm.end_time || null,
        location: calendarForm.location.trim(),
        location_type: calendarForm.location_type || 'outdoor',
        is_public: Boolean(calendarForm.is_public),
        registration_mode: calendarForm.registration_mode || 'none',
        enable_attendance: Boolean(calendarForm.enable_attendance),
        target_group_ids: calendarForm.target_group_ids,
        group_id: calendarForm.group_id
          ? Number(calendarForm.group_id)
          : calendarForm.target_group_ids[0] || null,
        capacity: Math.max(1, Number(calendarForm.capacity || 30)),
        price_member_cents: isTicket ? Math.round(Number(calendarForm.price_member_eur || 0) * 100) : 0,
        price_non_member_cents: isTicket
          ? Math.round(Number(calendarForm.price_non_member_eur || 0) * 100)
          : 0,
        family_discount_percent: isTicket ? Number(calendarForm.family_discount_percent || 0) : 0,
        requires_authorization: Boolean(calendarForm.requires_authorization),
        image_url: calendarForm.image_url?.trim() || null,
        notify_email: !calendarForm.id ? Boolean(calendarForm.notify_email) : false,
      };

      if (calendarForm.id) {
        await api.put(`/api/admin/calendar/${calendarForm.id}`, payload);
        setFeedback({ type: 'success', text: 'Événement mis à jour.' });
      } else {
        await api.post('/api/admin/calendar', payload);
        setFeedback({ type: 'success', text: 'Événement créé au calendrier.' });
      }
      setCalendarModalOpen(false);
      await loadTabData('calendar');
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message });
    } finally {
      setCalendarSaving(false);
    }
  };

  const handleDeleteCalendarItem = async (id) => {
    try {
      await api.del(`/api/admin/calendar/${id}`);
      setCalendarModalOpen(false);
      setAttendanceModal(null);
      setFeedback({ type: 'success', text: 'Événement supprimé.' });
      await loadTabData('calendar');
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
      setCalendarModalOpen(false);
      setAttendanceModal(null);
      setFeedback({ type: 'success', text: 'Feuille d’appel enregistrée.' });
      await loadTabData('calendar');
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message });
    }
  };

  const handleCalendarCheckin = async (e) => {
    e.preventDefault();
    if (!calendarForm.id) return;
    setCheckinResult(null);
    try {
      const res = await api.post(`/api/events/${calendarForm.id}/checkin`, {
        ticket_code: checkinCode.trim().toUpperCase(),
      });
      setCheckinResult(res);
      setCheckinCode('');
      toast.ok('Check-in billet validé.');
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message });
    }
  };

  const handleSendCalendarChat = async (e) => {
    e.preventDefault();
    const trimmed = calendarChatContent.trim();
    if (!trimmed || sendingCalendarChat || !calendarForm.id) return;
    setSendingCalendarChat(true);
    try {
      if (calendarForm.event_type === 'cours' && calendarForm.linked_session_id) {
        await api.post(`/api/chat/sessions/${calendarForm.linked_session_id}/message`, {
          content: trimmed,
        });
      } else {
        await api.post(`/api/chat/events/${calendarForm.id}/message`, {
          content: trimmed,
        });
      }
      toast.ok('Message publié dans le fil de discussion et participants notifiés.');
      setCalendarChatContent('');
    } catch (err) {
      toast.error(err?.message || "Impossible d'envoyer le message.");
    } finally {
      setSendingCalendarChat(false);
    }
  };

  const handleCreateProduct = async (e) => {
    e.preventDefault();
    try {
      await api.post('/api/admin/products', {
        name: productForm.name,
        category: productForm.category,
        description: productForm.description || null,
        image_url: productForm.image_url?.trim() || null,
        price_cents: Math.round(Number(productForm.price_eur) * 100),
        variants: [
          {
            label: productForm.variant_label,
            stock: Number(productForm.variant_stock),
          },
        ],
      });
      setFeedback({ type: 'success', text: 'Produit ajouté au catalogue.' });
      setProductForm((p) => ({ ...p, name: '', description: '', image_url: '' }));
      await loadTabData('shop');
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message });
    }
  };

  const openEditProductModal = (product) => {
    setEditProductModal({
      id: product.id,
      name: product.name || '',
      description: product.description || '',
      price_eur: ((Number(product.price_cents) || 0) / 100).toFixed(2),
      image_url: product.image_url || '',
      active: Number(product.active) !== 0,
      variants: (product.variants || []).map((v) => ({
        id: v.id,
        label: v.label || '',
        stock: Number(v.stock ?? 0),
      })),
    });
  };

  const handleSaveProductEdit = async (e) => {
    e.preventDefault();
    if (!editProductModal) return;
    setSavingProduct(true);
    try {
      await api.put(`/api/admin/products/${editProductModal.id}`, {
        name: editProductModal.name.trim(),
        description: editProductModal.description?.trim() || null,
        price_cents: Math.max(0, Math.round(Number(editProductModal.price_eur || 0) * 100)),
        image_url: editProductModal.image_url?.trim() || null,
        active: Boolean(editProductModal.active),
        variants: editProductModal.variants
          .filter((v) => v.id || v.label.trim())
          .map((v) => ({
            ...(v.id ? { id: v.id } : {}),
            label: v.label.trim(),
            stock: Math.max(0, Math.round(Number(v.stock ?? 0))),
          })),
      });
      setFeedback({ type: 'success', text: `Produit "${editProductModal.name}" mis à jour.` });
      setEditProductModal(null);
      await loadTabData('shop');
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message });
    } finally {
      setSavingProduct(false);
    }
  };

  const handleDeleteProduct = async (productId, productName) => {
    if (!window.confirm(`Supprimer le produit "${productName}" du catalogue ?`)) return;
    setDeletingProductId(productId);
    try {
      const res = await api.delete(`/api/admin/products/${productId}`);
      setFeedback({
        type: 'success',
        text: res?.archived
          ? `Produit "${productName}" archivé (des commandes y sont liées).`
          : `Produit "${productName}" supprimé définitivement.`,
      });
      await loadTabData('shop');
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message });
    } finally {
      setDeletingProductId(null);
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
      const rawVal = Number(promoForm.discount_value);
      const discountValue =
        promoForm.discount_type === 'fixed' ? Math.round(rawVal * 100) : Math.round(rawVal);
      await api.post('/api/admin/promos', {
        code: promoForm.code.trim().toUpperCase(),
        kind: promoForm.kind,
        discount_type: promoForm.discount_type,
        discount_value: discountValue,
        max_uses: promoForm.max_uses ? Number(promoForm.max_uses) : null,
        max_uses_per_user: promoForm.max_uses_per_user
          ? Number(promoForm.max_uses_per_user)
          : null,
        applicable_age_category: promoForm.applicable_age_category || null,
        applicable_group_ids_json:
          promoForm.applicable_group_ids.length > 0 ? promoForm.applicable_group_ids : null,
        applicable_event_ids_json:
          promoForm.applicable_event_ids.length > 0 ? promoForm.applicable_event_ids : null,
        applicable_user_ids_json:
          promoForm.applicable_user_ids.length > 0 ? promoForm.applicable_user_ids : null,
        valid_from: promoForm.valid_from || null,
        expires_at: promoForm.expires_at || null,
        active: promoForm.active,
      });
      setFeedback({ type: 'success', text: 'Code promo créé.' });
      setPromoForm((p) => ({
        ...p,
        code: '',
        max_uses: '',
        max_uses_per_user: '',
        applicable_age_category: '',
        applicable_group_ids: [],
        applicable_event_ids: [],
        applicable_user_ids: [],
        valid_from: '',
        expires_at: '',
        active: true,
      }));
      await loadTabData('promos');
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message });
    }
  };

  const handleCreateManualMembership = async (e) => {
    e.preventDefault();
    setCreatingManual(true);
    setManualResult(null);
    setCopiedCheckout(false);
    try {
      const res = await api.post('/api/admin/memberships/manual', {
        user_id: Number(manualForm.user_id),
        group_id: Number(manualForm.group_id),
        promo_code: manualForm.promo_code.trim() || null,
      });
      setManualResult(res);
      setFeedback({ type: 'success', text: 'Adhésion manuelle créée avec lien de paiement.' });
      await loadTabData('members');
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message });
    } finally {
      setCreatingManual(false);
    }
  };

  const handleSaveSiteContent = async (e) => {
    e.preventDefault();
    setSavingContent(true);
    try {
      const res = await api.put('/api/admin/site-content', siteContentDraft);
      if (res?.content) {
        setSiteContentDraft((prev) => ({
          ...prev,
          ...res.content,
          hero_slides: Array.isArray(res.content.hero_slides)
            ? res.content.hero_slides
            : prev.hero_slides,
        }));
      }
      setFeedback({ type: 'success', text: 'Contenu & photos du site enregistrés.' });
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message });
    } finally {
      setSavingContent(false);
    }
  };

  const moveHeroSlide = (index, delta) => {
    setSiteContentDraft((prev) => {
      const list = [...prev.hero_slides];
      const target = index + delta;
      if (target < 0 || target >= list.length) return prev;
      [list[index], list[target]] = [list[target], list[index]];
      return { ...prev, hero_slides: list };
    });
  };

  const removeHeroSlide = (index) => {
    setSiteContentDraft((prev) => ({
      ...prev,
      hero_slides: prev.hero_slides.filter((_, idx) => idx !== index),
    }));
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

  const calendarGridMeta = useMemo(() => {
    const todayIso = toLocalIso(new Date());
    const filtered = calendarItems.filter((item) => {
      if (calendarTypeFilter === 'all') return true;
      if (calendarTypeFilter === 'evenement_special') {
        return ['evenement_special', 'interclub', 'voyage', 'ag', 'autre'].includes(item.event_type);
      }
      return item.event_type === calendarTypeFilter;
    });

    const byDate = new Map();
    for (const item of filtered) {
      const key = (item.start_date || '').slice(0, 10);
      if (!key) continue;
      if (!byDate.has(key)) byDate.set(key, []);
      byDate.get(key).push(item);
    }

    const dayNames = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
    let days = [];
    let periodLabel = '';

    if (calendarViewMode === 'week') {
      const weekStart = getMondayOfWeek(calendarCursorDate);
      for (let i = 0; i < 7; i += 1) {
        const d = new Date(weekStart);
        d.setDate(weekStart.getDate() + i);
        const iso = toLocalIso(d);
        days.push({
          iso,
          dayShort: dayNames[i],
          dayNum: d.getDate(),
          monthShort: d.toLocaleDateString('fr-FR', { month: 'short' }),
          isCurrentMonth: true,
          isToday: iso === todayIso,
          items: byDate.get(iso) || [],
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
      periodLabel = `Semaine du ${startLabel} au ${endLabel}`;
    } else {
      const year = calendarCursorDate.getFullYear();
      const month = calendarCursorDate.getMonth();
      const firstOfMonth = new Date(year, month, 1);
      const lastOfMonth = new Date(year, month + 1, 0);
      const gridStart = getMondayOfWeek(firstOfMonth);
      const endMonday = getMondayOfWeek(lastOfMonth);
      const gridEnd = new Date(endMonday);
      gridEnd.setDate(endMonday.getDate() + 6);

      const cursor = new Date(gridStart);
      while (cursor <= gridEnd) {
        const iso = toLocalIso(cursor);
        const jsDay = cursor.getDay();
        const dayIdx = jsDay === 0 ? 6 : jsDay - 1;
        days.push({
          iso,
          dayShort: dayNames[dayIdx],
          dayNum: cursor.getDate(),
          monthShort: cursor.toLocaleDateString('fr-FR', { month: 'short' }),
          isCurrentMonth: cursor.getMonth() === month,
          isToday: iso === todayIso,
          items: byDate.get(iso) || [],
        });
        cursor.setDate(cursor.getDate() + 1);
      }
      const rawMonth = firstOfMonth.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
      periodLabel = rawMonth.charAt(0).toUpperCase() + rawMonth.slice(1);
    }

    const upcomingItems = filtered
      .filter((item) => (item.start_date || '').slice(0, 10) >= todayIso)
      .slice(0, 12);

    return {
      dayNames,
      days,
      periodLabel,
      upcomingItems,
    };
  }, [calendarItems, calendarTypeFilter, calendarViewMode, calendarCursorDate]);

  return (
    <AppShell
      mode="admin"
      tabs={allowedTabs}
      activeTab={activeTab}
      onTabChange={(tabId) => {
        setActiveTab(tabId);
        setSearchParams({ tab: tabId }, { replace: true });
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
                    {allowedTabs.some((t) => t.id === 'calendar') && (
                      <button
                        type="button"
                        onClick={() => setActiveTab('calendar')}
                        className="btn btn-outline-light btn-sm"
                        style={{ padding: '4px 10px', fontSize: '0.75rem' }}
                      >
                        Calendrier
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

          {/* TAB: MEMBERS & ROLES (Cazalia-inspired Directory + Modal Member Sheet) */}
          {activeTab === 'members' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                  <div className="flex-between" style={{ flexWrap: 'wrap', gap: 12 }}>
                    <div>
                      <h2 className="display-md" style={{ fontSize: '1.22rem' }}>
                        Membres &amp; Rôles ({members.length})
                      </h2>
                      <p className="text-muted-light" style={{ margin: '2px 0 0', fontSize: '0.86rem' }}>
                        Annuaire triable par groupe, âge et rôle. Cliquez sur un membre pour ouvrir sa fiche complète.
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => {
                        setManualForm({
                          user_id: members[0] ? String(members[0].id) : '',
                          group_id: courseGroups[0] ? String(courseGroups[0].id) : '',
                          promo_code: '',
                        });
                        setManualResult(null);
                        setCopiedCheckout(false);
                        setManualModalOpen(true);
                      }}
                    >
                      <Plus size={15} />
                      <span>Créer une adhésion manuelle</span>
                    </button>
                  </div>

                  {/* KPIs cliquables */}
                  <div className="grid grid-4" style={{ gap: 12 }}>
                    <button
                      type="button"
                      onClick={() => setMemberQuickFilter('all')}
                      className="card card-offwhite"
                      style={{
                        textAlign: 'left',
                        cursor: 'pointer',
                        borderColor: memberQuickFilter === 'all' ? 'var(--accent)' : undefined,
                      }}
                    >
                      <div className="text-muted-light" style={{ fontSize: '0.78rem', fontWeight: 600 }}>
                        Total comptes
                      </div>
                      <div className="display-md" style={{ fontSize: '1.45rem', marginTop: 2 }}>
                        {members.length}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setMemberQuickFilter('active')}
                      className="card card-offwhite"
                      style={{
                        textAlign: 'left',
                        cursor: 'pointer',
                        borderColor: memberQuickFilter === 'active' ? 'var(--accent)' : undefined,
                      }}
                    >
                      <div className="text-muted-light" style={{ fontSize: '0.78rem', fontWeight: 600 }}>
                        Adhésions actives
                      </div>
                      <div className="display-md" style={{ fontSize: '1.45rem', marginTop: 2 }}>
                        {members.filter((m) => m.active_memberships_count > 0).length}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setMemberQuickFilter('staff')}
                      className="card card-offwhite"
                      style={{
                        textAlign: 'left',
                        cursor: 'pointer',
                        borderColor: memberQuickFilter === 'staff' ? 'var(--accent)' : undefined,
                      }}
                    >
                      <div className="text-muted-light" style={{ fontSize: '0.78rem', fontWeight: 600 }}>
                        Encadrants &amp; Bureau
                      </div>
                      <div className="display-md" style={{ fontSize: '1.45rem', marginTop: 2 }}>
                        {members.filter((m) => m.role !== 'membre').length}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setMemberQuickFilter('group_admin')}
                      className="card card-offwhite"
                      style={{
                        textAlign: 'left',
                        cursor: 'pointer',
                        borderColor: memberQuickFilter === 'group_admin' ? 'var(--accent)' : undefined,
                      }}
                    >
                      <div className="text-muted-light" style={{ fontSize: '0.78rem', fontWeight: 600 }}>
                        Admins de groupe
                      </div>
                      <div className="display-md" style={{ fontSize: '1.45rem', marginTop: 2 }}>
                        {members.filter((m) => m.is_group_admin).length}
                      </div>
                    </button>
                  </div>

                  {/* Barre de recherche, filtres & tri */}
                  <div className="card card-offwhite" style={{ padding: 14, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                    <div style={{ flex: '1 1 240px', position: 'relative' }}>
                      <Search
                        size={15}
                        style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-on-light-muted)' }}
                      />
                      <input
                        type="search"
                        className="input"
                        style={{ paddingLeft: 34 }}
                        placeholder="Rechercher par nom, prénom ou e-mail..."
                        value={memberSearch}
                        onChange={(e) => setMemberSearch(e.target.value)}
                      />
                    </div>
                    <select
                      className="select"
                      style={{ flex: '0 1 200px' }}
                      value={memberGroupFilter}
                      onChange={(e) => setMemberGroupFilter(e.target.value)}
                    >
                      <option value="all">Tous les groupes</option>
                      {courseGroups.map((g) => (
                        <option key={g.id} value={String(g.id)}>
                          {g.name}
                        </option>
                      ))}
                      <option value="none">Sans groupe attribué</option>
                    </select>
                    <select
                      className="select"
                      style={{ flex: '0 1 170px' }}
                      value={memberRoleFilter}
                      onChange={(e) => setMemberRoleFilter(e.target.value)}
                    >
                      <option value="all">Tous les rôles</option>
                      {ROLES_LIST.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                    <select
                      className="select"
                      style={{ flex: '0 1 190px' }}
                      value={memberSort}
                      onChange={(e) => setMemberSort(e.target.value)}
                    >
                      <option value="name_asc">Tri : Nom A → Z</option>
                      <option value="name_desc">Tri : Nom Z → A</option>
                      <option value="age_asc">Tri : Âge croissant</option>
                      <option value="age_desc">Tri : Âge décroissant</option>
                      <option value="group">Tri : Groupe</option>
                      <option value="role">Tri : Rôle</option>
                      <option value="recent">Tri : Inscription récente</option>
                    </select>
                  </div>

                  {/* Tableau annuaire */}
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Membre</th>
                          <th>Âge / Mineurs</th>
                          <th>Groupe</th>
                          <th>Rôle</th>
                          <th>Adhésion</th>
                          <th style={{ textAlign: 'right' }}>Fiche</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredSortedMembers.map((m) => (
                          <tr
                            key={m.id}
                            onClick={() => openMemberSheet(m)}
                            style={{ cursor: 'pointer' }}
                          >
                            <td>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                <div
                                  style={{
                                    width: 34,
                                    height: 34,
                                    borderRadius: '50%',
                                    background: 'var(--bg-navy)',
                                    color: '#fff',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    fontFamily: 'var(--font-display)',
                                    fontWeight: 700,
                                    fontSize: '0.78rem',
                                    flexShrink: 0,
                                  }}
                                >
                                  {`${(m.first_name || '')[0] || ''}${(m.last_name || '')[0] || ''}`.toUpperCase() || 'MP'}
                                </div>
                                <div>
                                  <strong>
                                    {m.first_name} {m.last_name}
                                  </strong>
                                  <div className="text-muted-light" style={{ fontSize: '0.78rem' }}>
                                    {m.email}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="font-mono" style={{ fontSize: '0.84rem' }}>
                              {m.age !== null && m.age !== undefined ? `${m.age} ans` : '-'}
                              {m.minors_count > 0 && (
                                <div className="text-muted-light" style={{ fontSize: '0.74rem' }}>
                                  +{m.minors_count} mineur(s)
                                </div>
                              )}
                            </td>
                            <td>
                              {m.primary_group_name ? (
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                                  <span className="badge badge-accent-light">{m.primary_group_name}</span>
                                  {m.is_group_admin && (
                                    <span className="badge badge-success">Admin groupe</span>
                                  )}
                                </div>
                              ) : (
                                <span className="text-muted-light" style={{ fontSize: '0.82rem' }}>
                                  Non attribué
                                </span>
                              )}
                            </td>
                            <td onClick={(e) => e.stopPropagation()}>
                              {role === 'super_admin' ? (
                                <select
                                  className="select"
                                  style={{ padding: '6px 10px', minWidth: 135 }}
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
                            <td className="font-mono">
                              <span className={`badge ${m.active_memberships_count > 0 ? 'badge-success' : 'badge-neutral-light'}`}>
                                {m.active_memberships_count > 0 ? 'Active' : `${m.total_memberships_count} dossier(s)`}
                              </span>
                            </td>
                            <td style={{ textAlign: 'right' }}>
                              <button
                                type="button"
                                className="btn btn-sm btn-outline-light"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openMemberSheet(m);
                                }}
                              >
                                Ouvrir
                              </button>
                            </td>
                          </tr>
                        ))}
                        {filteredSortedMembers.length === 0 && (
                          <tr>
                            <td colSpan={6} style={{ textAlign: 'center', padding: 24 }} className="text-muted-light">
                              Aucun membre ne correspond à ces critères.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>

              {/* ══════════ FICHE MEMBRE EN SUPERPOSITION ══════════ */}
              {selectedMember && (
                <div
                  className="shop-overlay-backdrop"
                  onClick={() => setSelectedMemberId(null)}
                  role="presentation"
                >
                  <div
                    className="shop-overlay-card"
                    style={{
                      maxWidth: 860,
                      maxHeight: '90vh',
                      overflowY: 'auto',
                      padding: 24,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 16,
                    }}
                    onClick={(e) => e.stopPropagation()}
                    role="dialog"
                    aria-modal="true"
                    aria-label={`Fiche de ${selectedMember.first_name} ${selectedMember.last_name}`}
                  >
                    <button
                      type="button"
                      className="shop-overlay-close"
                      onClick={() => setSelectedMemberId(null)}
                      aria-label="Fermer la fiche membre"
                    >
                      <X size={18} />
                    </button>

                  {/* En-tête fiche membre */}
                  <div className="card card-offwhite">
                    <div className="flex-between" style={{ flexWrap: 'wrap', gap: 16 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                        <div
                          style={{
                            width: 56,
                            height: 56,
                            borderRadius: 16,
                            background: 'linear-gradient(135deg, var(--bg-navy), var(--accent-hover))',
                            color: '#fff',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontFamily: 'var(--font-display)',
                            fontWeight: 700,
                            fontSize: '1.25rem',
                          }}
                        >
                          {`${(selectedMember.first_name || '')[0] || ''}${(selectedMember.last_name || '')[0] || ''}`.toUpperCase() || 'MP'}
                        </div>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <h2 className="display-md" style={{ margin: 0 }}>
                              {selectedMember.first_name} {selectedMember.last_name}
                            </h2>
                            <span className="badge badge-accent-light font-mono">{selectedMember.role}</span>
                            {selectedMember.is_group_admin && (
                              <span className="badge badge-success">Admin de groupe</span>
                            )}
                            {selectedMember.totp_enabled && (
                              <span className="badge badge-neutral-light">2FA active</span>
                            )}
                          </div>
                          <div className="text-muted-light" style={{ fontSize: '0.86rem', marginTop: 4 }}>
                            {selectedMember.email}
                            {selectedMember.phone ? ` · ${selectedMember.phone}` : ''}
                            {selectedMember.age !== null && selectedMember.age !== undefined
                              ? ` · ${selectedMember.age} ans`
                              : ''}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-4 mt-3" style={{ gap: 12 }}>
                      <div className="card card-light" style={{ padding: 12 }}>
                        <div className="text-muted-light" style={{ fontSize: '0.76rem' }}>Groupe attribué</div>
                        <strong style={{ fontSize: '0.94rem' }}>
                          {selectedMember.primary_group_name || 'Aucun'}
                        </strong>
                      </div>
                      <div className="card card-light" style={{ padding: 12 }}>
                        <div className="text-muted-light" style={{ fontSize: '0.76rem' }}>Rôle plateforme</div>
                        <strong className="font-mono" style={{ fontSize: '0.94rem' }}>{selectedMember.role}</strong>
                      </div>
                      <div className="card card-light" style={{ padding: 12 }}>
                        <div className="text-muted-light" style={{ fontSize: '0.76rem' }}>Adhésions actives</div>
                        <strong className="font-mono" style={{ fontSize: '0.94rem' }}>
                          {selectedMember.active_memberships_count} / {selectedMember.total_memberships_count}
                        </strong>
                      </div>
                      <div className="card card-light" style={{ padding: 12 }}>
                        <div className="text-muted-light" style={{ fontSize: '0.76rem' }}>Mineurs rattachés</div>
                        <strong className="font-mono" style={{ fontSize: '0.94rem' }}>
                          {selectedMember.minors_count}
                        </strong>
                      </div>
                    </div>
                  </div>

                  {/* Onglets fiche membre */}
                  <div className="flex-row" style={{ gap: 8, borderBottom: '1px solid var(--border-light)', paddingBottom: 10 }}>
                    <button
                      type="button"
                      className={`btn btn-sm ${memberDetailTab === 'profile' ? 'btn-primary' : 'btn-outline-light'}`}
                      onClick={() => setMemberDetailTab('profile')}
                    >
                      <UserCheck size={14} />
                      <span>Rôle, Groupe &amp; Profil</span>
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${memberDetailTab === 'memberships' ? 'btn-primary' : 'btn-outline-light'}`}
                      onClick={() => setMemberDetailTab('memberships')}
                    >
                      <span>Adhésions ({selectedMember.memberships?.length || 0})</span>
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${memberDetailTab === 'minors' ? 'btn-primary' : 'btn-outline-light'}`}
                      onClick={() => setMemberDetailTab('minors')}
                    >
                      <span>Mineurs ({selectedMember.minors?.length || 0})</span>
                    </button>
                  </div>

                  {memberDetailTab === 'profile' && (
                    <form onSubmit={handleSaveMemberProfile} className="card card-offwhite" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                      <div className="grid grid-2" style={{ gap: 14 }}>
                        <label className="field">
                          <span className="field-label">Prénom</span>
                          <input
                            className="input"
                            required
                            value={memberDraft.first_name}
                            onChange={(e) => setMemberDraft((p) => ({ ...p, first_name: e.target.value }))}
                          />
                        </label>
                        <label className="field">
                          <span className="field-label">Nom</span>
                          <input
                            className="input"
                            required
                            value={memberDraft.last_name}
                            onChange={(e) => setMemberDraft((p) => ({ ...p, last_name: e.target.value }))}
                          />
                        </label>
                        <label className="field">
                          <span className="field-label">Téléphone</span>
                          <input
                            className="input"
                            value={memberDraft.phone}
                            onChange={(e) => setMemberDraft((p) => ({ ...p, phone: e.target.value }))}
                          />
                        </label>
                        <label className="field">
                          <span className="field-label">Rôle sur la plateforme</span>
                          <select
                            className="select"
                            disabled={role !== 'super_admin'}
                            value={memberDraft.role}
                            onChange={(e) => setMemberDraft((p) => ({ ...p, role: e.target.value }))}
                          >
                            {ROLES_LIST.map((r) => (
                              <option key={r} value={r}>
                                {r}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>

                      <div className="card card-light" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
                        <div className="field-label" style={{ marginBottom: 0 }}>
                          Attribution de groupe &amp; responsabilité
                        </div>
                        <div className="grid grid-2" style={{ gap: 14, alignItems: 'center' }}>
                          <label className="field">
                            <span className="field-label">Groupe attribué</span>
                            <select
                              className="select"
                              value={memberDraft.assigned_group_id}
                              onChange={(e) =>
                                setMemberDraft((p) => ({
                                  ...p,
                                  assigned_group_id: e.target.value,
                                  is_group_admin: e.target.value ? p.is_group_admin : false,
                                }))
                              }
                            >
                              <option value="">Aucun groupe attribué</option>
                              {courseGroups.map((g) => (
                                <option key={g.id} value={String(g.id)}>
                                  {g.name}
                                </option>
                              ))}
                            </select>
                          </label>

                          <label
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 10,
                              cursor: memberDraft.assigned_group_id ? 'pointer' : 'not-allowed',
                              opacity: memberDraft.assigned_group_id ? 1 : 0.6,
                              paddingTop: 18,
                            }}
                          >
                            <input
                              type="checkbox"
                              disabled={!memberDraft.assigned_group_id}
                              checked={memberDraft.is_group_admin}
                              onChange={(e) =>
                                setMemberDraft((p) => ({ ...p, is_group_admin: e.target.checked }))
                              }
                            />
                            <span>
                              <strong>Administrateur de ce groupe</strong>
                            </span>
                          </label>
                        </div>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                        <button
                          type="submit"
                          disabled={savingMemberProfile}
                          className="btn btn-primary"
                        >
                          <Save size={15} />
                          <span>{savingMemberProfile ? 'Enregistrement...' : 'Enregistrer la fiche'}</span>
                        </button>
                      </div>
                    </form>
                  )}

                  {memberDetailTab === 'memberships' && (
                    <div className="card card-offwhite" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {(selectedMember.memberships || []).length === 0 ? (
                        <p className="text-muted-light" style={{ margin: 0 }}>Aucune adhésion enregistrée.</p>
                      ) : (
                        selectedMember.memberships.map((ms) => (
                          <div key={ms.id} className="card card-light flex-between" style={{ padding: 12 }}>
                            <div>
                              <strong>{ms.group_name || `Groupe #${ms.group_id}`}</strong>
                              <div className="text-muted-light" style={{ fontSize: '0.8rem' }}>
                                Saison {ms.season} · {(ms.final_price_cents / 100).toFixed(2)} €
                              </div>
                            </div>
                            <span className={`badge ${ms.status === 'active' ? 'badge-success' : 'badge-neutral-light'}`}>
                              {ms.status}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {memberDetailTab === 'minors' && (
                    <div className="card card-offwhite" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {(selectedMember.minors || []).length === 0 ? (
                        <p className="text-muted-light" style={{ margin: 0 }}>Aucun mineur rattaché à ce compte.</p>
                      ) : (
                        selectedMember.minors.map((mi) => (
                          <div key={mi.id} className="card card-light flex-between" style={{ padding: 12 }}>
                            <div>
                              <strong>{mi.first_name} {mi.last_name}</strong>
                              <div className="text-muted-light" style={{ fontSize: '0.8rem' }}>
                                Né(e) le {mi.birth_date || '-'}
                              </div>
                            </div>
                            {mi.age !== null && mi.age !== undefined && (
                              <span className="badge badge-accent-light font-mono">{mi.age} ans</span>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  )}
                  </div>
                </div>
              )}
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

          {/* TAB: CALENDRIER & ÉVÉNEMENTS */}
          {activeTab === 'calendar' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              {/* Bandeau KPI (4 cartes) */}
              <div className="grid grid-4" style={{ gap: 12 }}>
                <div className="card">
                  <div className="font-mono text-muted-light" style={{ fontSize: '0.72rem' }}>
                    ÉVÉNEMENTS À VENIR
                  </div>
                  <div className="font-mono mt-1" style={{ fontSize: '1.8rem', fontWeight: 700 }}>
                    {calendarStats?.upcoming_count ?? 0}
                  </div>
                  <div className="text-muted-light" style={{ fontSize: '0.78rem' }}>
                    Programmés dès aujourd’hui
                  </div>
                </div>
                <div className="card">
                  <div className="font-mono text-muted-light" style={{ fontSize: '0.72rem' }}>
                    TAUX DE PRÉSENCE
                  </div>
                  <div
                    className="font-mono mt-1"
                    style={{ fontSize: '1.8rem', fontWeight: 700, color: 'var(--status-success, #16a34a)' }}
                  >
                    {calendarStats?.attendance_rate ?? 0} %
                  </div>
                  <div className="text-muted-light" style={{ fontSize: '0.78rem' }}>
                    {calendarStats?.present_total ?? 0} présence(s) enregistrée(s)
                  </div>
                </div>
                <div className="card">
                  <div className="font-mono text-muted-light" style={{ fontSize: '0.72rem' }}>
                    TAUX D’ABSENCE
                  </div>
                  <div
                    className="font-mono mt-1"
                    style={{ fontSize: '1.8rem', fontWeight: 700, color: 'var(--status-danger, #dc2626)' }}
                  >
                    {calendarStats?.absence_rate ?? 0} %
                  </div>
                  <div className="text-muted-light" style={{ fontSize: '0.78rem' }}>
                    {calendarStats?.absent_total ?? 0} absence(s) non excusée(s)
                  </div>
                </div>
                <div className="card">
                  <div className="font-mono text-muted-light" style={{ fontSize: '0.72rem' }}>
                    TOTAL CRÉNEAUX &amp; ÉVÉNEMENTS
                  </div>
                  <div className="font-mono mt-1" style={{ fontSize: '1.8rem', fontWeight: 700 }}>
                    {calendarStats?.total_items ?? calendarItems.length}
                  </div>
                  <div className="text-muted-light" style={{ fontSize: '0.78rem' }}>
                    Cours, sorties, stages &amp; spéciaux
                  </div>
                </div>
              </div>

              {/* Barre d'actions & filtres */}
              <div
                className="card"
                style={{
                  padding: '12px 16px',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                }}
              >
                <div className="flex-row" style={{ flexWrap: 'wrap', gap: 6 }}>
                  {[
                    { id: 'all', label: 'Tous' },
                    { id: 'cours', label: 'Cours' },
                    { id: 'sortie', label: 'Sortie' },
                    { id: 'stage', label: 'Stage' },
                    { id: 'evenement_special', label: 'Événement spécial' },
                  ].map((f) => {
                    const active = calendarTypeFilter === f.id;
                    const meta = f.id !== 'all' ? getCalendarTypeMeta(f.id) : null;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setCalendarTypeFilter(f.id)}
                        className={`btn btn-sm ${active ? 'btn-dark' : 'btn-outline-light'}`}
                        style={{ gap: 6 }}
                      >
                        {meta && (
                          <span
                            style={{
                              width: 8,
                              height: 8,
                              borderRadius: '50%',
                              backgroundColor: meta.color,
                              display: 'inline-block',
                            }}
                          />
                        )}
                        <span>{f.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex-row" style={{ flexWrap: 'wrap', gap: 8 }}>
                  <div className="flex-row" style={{ gap: 4 }}>
                    <button
                      type="button"
                      className={`btn btn-sm ${calendarViewMode === 'month' ? 'btn-dark' : 'btn-outline-light'}`}
                      onClick={() => setCalendarViewMode('month')}
                    >
                      Mois
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${calendarViewMode === 'week' ? 'btn-dark' : 'btn-outline-light'}`}
                      onClick={() => setCalendarViewMode('week')}
                    >
                      Semaine
                    </button>
                  </div>

                  <div className="flex-row" style={{ gap: 4 }}>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-light"
                      title="Période précédente"
                      onClick={() =>
                        setCalendarCursorDate((prev) => {
                          const next = new Date(prev);
                          if (calendarViewMode === 'month') {
                            next.setMonth(prev.getMonth() - 1);
                          } else {
                            next.setDate(prev.getDate() - 7);
                          }
                          return next;
                        })
                      }
                    >
                      <ChevronLeft size={15} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-light"
                      onClick={() => setCalendarCursorDate(new Date())}
                    >
                      Aujourd’hui
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-light"
                      title="Période suivante"
                      onClick={() =>
                        setCalendarCursorDate((prev) => {
                          const next = new Date(prev);
                          if (calendarViewMode === 'month') {
                            next.setMonth(prev.getMonth() + 1);
                          } else {
                            next.setDate(prev.getDate() + 7);
                          }
                          return next;
                        })
                      }
                    >
                      <ChevronRight size={15} />
                    </button>
                  </div>

                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => openCreateCalendarModal()}
                  >
                    <Plus size={15} />
                    <span>+ Nouvel événement</span>
                  </button>
                </div>
              </div>

              {/* Grille Dashboard 2 colonnes */}
              <div
                className="grid"
                style={{
                  gridTemplateColumns: 'minmax(0, 2fr) minmax(290px, 1fr)',
                  gap: 20,
                  alignItems: 'start',
                }}
              >
                {/* Colonne principale (gauche): Calendrier */}
                <div className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div className="flex-between" style={{ flexWrap: 'wrap', gap: 8 }}>
                    <h2 className="display-md" style={{ fontSize: '1.15rem', margin: 0 }}>
                      {calendarGridMeta.periodLabel}
                    </h2>
                    <span className="text-muted-light" style={{ fontSize: '0.78rem' }}>
                      Cliquez sur un événement pour ouvrir sa fiche, ou sur une case pour créer.
                    </span>
                  </div>

                  {calendarViewMode === 'month' ? (
                    <div>
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
                          gap: 6,
                          marginBottom: 6,
                        }}
                      >
                        {calendarGridMeta.dayNames.map((dn) => (
                          <div
                            key={dn}
                            className="font-mono text-muted-light"
                            style={{
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              textAlign: 'center',
                              padding: '4px 0',
                            }}
                          >
                            {dn}
                          </div>
                        ))}
                      </div>
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
                          gap: 6,
                        }}
                      >
                        {calendarGridMeta.days.map((day) => (
                          <div
                            key={day.iso}
                            onClick={() => openCreateCalendarModal(day.iso)}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                openCreateCalendarModal(day.iso);
                              }
                            }}
                            style={{
                              minHeight: 92,
                              padding: 6,
                              borderRadius: 'var(--radius)',
                              border: day.isToday
                                ? '2px solid var(--accent, #E14D2A)'
                                : '1px solid var(--border-light)',
                              backgroundColor: day.isCurrentMonth
                                ? 'var(--bg-white, #fff)'
                                : 'var(--bg-offwhite, #f7f6f4)',
                              opacity: day.isCurrentMonth ? 1 : 0.62,
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 4,
                              cursor: 'pointer',
                            }}
                          >
                            <div className="flex-between" style={{ alignItems: 'center' }}>
                              <span
                                className="font-mono"
                                style={{
                                  fontSize: '0.75rem',
                                  fontWeight: day.isToday ? 700 : 600,
                                  color: day.isToday ? 'var(--accent, #E14D2A)' : 'inherit',
                                }}
                              >
                                {day.dayNum}
                              </span>
                              <span
                                className="text-muted-light"
                                style={{ fontSize: '0.68rem', lineHeight: 1 }}
                                title={`Créer le ${day.iso}`}
                              >
                                +
                              </span>
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                              {day.items.slice(0, 3).map((item) => {
                                const meta = getCalendarTypeMeta(item.event_type);
                                return (
                                  <button
                                    key={item.id}
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openEditCalendarModal(item);
                                    }}
                                    title={`${meta.label} — ${item.title}${item.start_time ? ` (${item.start_time})` : ''}`}
                                    style={{
                                      textAlign: 'left',
                                      padding: '2px 5px',
                                      borderRadius: 4,
                                      border: `1px solid ${meta.border}`,
                                      backgroundColor: meta.bg,
                                      color: 'var(--text-dark, #111)',
                                      fontSize: '0.68rem',
                                      fontWeight: 600,
                                      lineHeight: 1.25,
                                      overflow: 'hidden',
                                      textOverflow: 'ellipsis',
                                      whiteSpace: 'nowrap',
                                      cursor: 'pointer',
                                    }}
                                  >
                                    {item.start_time ? `${item.start_time.slice(0, 5)} ` : ''}
                                    {item.title}
                                  </button>
                                );
                              })}
                              {day.items.length > 3 && (
                                <span
                                  className="font-mono text-muted-light"
                                  style={{ fontSize: '0.65rem', paddingLeft: 2 }}
                                >
                                  +{day.items.length - 3} autre(s)
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="week-grid">
                      {calendarGridMeta.days.map((day) => (
                        <div
                          key={day.iso}
                          className={`week-day ${day.isToday ? 'week-day--today' : ''}`}
                        >
                          <div className="week-day__head">
                            <div>
                              <span className="week-day__name">{day.dayShort}</span>{' '}
                              <span className="week-day__num">
                                {day.dayNum}{' '}
                                <span style={{ fontSize: '0.72rem', fontWeight: 500 }}>
                                  {day.monthShort}
                                </span>
                              </span>
                            </div>
                            <button
                              type="button"
                              className="week-day__add-btn"
                              title={`Ajouter le ${day.iso}`}
                              onClick={() => openCreateCalendarModal(day.iso)}
                            >
                              <Plus size={13} />
                            </button>
                          </div>
                          <div className="week-day__body">
                            {day.items.length === 0 ? (
                              <div
                                className="week-day__empty"
                                style={{ cursor: 'pointer' }}
                                onClick={() => openCreateCalendarModal(day.iso)}
                              >
                                Aucun événement
                              </div>
                            ) : (
                              day.items.map((item) => {
                                const meta = getCalendarTypeMeta(item.event_type);
                                const attTotal =
                                  (item.present_count || 0) +
                                  (item.absent_count || 0) +
                                  (item.excused_count || 0);
                                return (
                                  <div
                                    key={item.id}
                                    role="button"
                                    tabIndex={0}
                                    onClick={() => openEditCalendarModal(item)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        openEditCalendarModal(item);
                                      }
                                    }}
                                    className="week-session week-session--interactive"
                                    style={{ borderLeft: `3px solid ${meta.color}` }}
                                  >
                                    <div className="flex-between" style={{ gap: 4 }}>
                                      <span
                                        className="badge"
                                        style={{
                                          fontSize: '0.64rem',
                                          padding: '2px 6px',
                                          backgroundColor: meta.bg,
                                          color: meta.color,
                                          border: `1px solid ${meta.border}`,
                                        }}
                                      >
                                        {meta.label}
                                      </span>
                                      {item.start_time && (
                                        <span className="week-session__time">
                                          {item.start_time}
                                          {item.end_time ? ` - ${item.end_time}` : ''}
                                        </span>
                                      )}
                                    </div>
                                    <div className="week-session__title">{item.title}</div>
                                    <div className="week-session__meta">
                                      <MapPin size={12} className="text-accent-light" style={{ flexShrink: 0, marginTop: 2 }} />
                                      <span>{item.location}</span>
                                    </div>
                                    {item.enable_attendance && attTotal > 0 && (
                                      <div className="font-mono text-muted-light" style={{ fontSize: '0.68rem', marginTop: 2 }}>
                                        Présence : {Math.round(((item.present_count || 0) / attTotal) * 100)}%
                                      </div>
                                    )}
                                    {item.registration_mode !== 'none' && (
                                      <div className="font-mono text-muted-light" style={{ fontSize: '0.68rem', marginTop: 2 }}>
                                        Inscrits : {item.registrations_count || 0} / {item.capacity}
                                      </div>
                                    )}
                                  </div>
                                );
                              })
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Colonne résumé (droite): Événements qui approchent */}
                <div className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div className="flex-between">
                    <h2 className="display-md" style={{ fontSize: '1.08rem', margin: 0 }}>
                      Événements qui approchent
                    </h2>
                    <span className="badge badge-neutral-light font-mono" style={{ fontSize: '0.72rem' }}>
                      {calendarGridMeta.upcomingItems.length}
                    </span>
                  </div>

                  {calendarGridMeta.upcomingItems.length === 0 ? (
                    <div className="card card-offwhite" style={{ padding: 14, fontSize: '0.86rem' }}>
                      Aucun événement à venir pour ce filtre.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {calendarGridMeta.upcomingItems.map((item) => {
                        const meta = getCalendarTypeMeta(item.event_type);
                        const attTotal =
                          (item.present_count || 0) +
                          (item.absent_count || 0) +
                          (item.excused_count || 0);
                        const attPct =
                          attTotal > 0 ? Math.round(((item.present_count || 0) / attTotal) * 100) : null;

                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => openEditCalendarModal(item)}
                            className="card card-offwhite"
                            style={{
                              textAlign: 'left',
                              padding: 12,
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 6,
                              cursor: 'pointer',
                              borderLeft: `4px solid ${meta.color}`,
                            }}
                          >
                            <div className="flex-between" style={{ gap: 6 }}>
                              <span
                                className="badge"
                                style={{
                                  fontSize: '0.66rem',
                                  padding: '2px 7px',
                                  backgroundColor: meta.bg,
                                  color: meta.color,
                                  border: `1px solid ${meta.border}`,
                                }}
                              >
                                {meta.label}
                              </span>
                              <span className="font-mono text-muted-light" style={{ fontSize: '0.74rem' }}>
                                {item.start_date}
                                {item.start_time ? ` • ${item.start_time.slice(0, 5)}` : ''}
                              </span>
                            </div>
                            <strong style={{ fontSize: '0.92rem' }}>{item.title}</strong>
                            <div className="flex-between" style={{ gap: 6, fontSize: '0.76rem' }}>
                              <span className="text-muted-light" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                <MapPin size={12} />
                                {item.location}
                              </span>
                              {item.registration_mode !== 'none' ? (
                                <span className="font-mono" style={{ fontWeight: 600 }}>
                                  {item.registrations_count || 0} / {item.capacity} inscrits
                                </span>
                              ) : attPct !== null ? (
                                <span className="font-mono" style={{ fontWeight: 600, color: 'var(--status-success, #16a34a)' }}>
                                  Présence {attPct}%
                                </span>
                              ) : (
                                <span className="font-mono text-muted-light">
                                  {item.is_public ? 'Public' : 'Privé'}
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB: SHOP & ORDERS */}
          {activeTab === 'shop' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
              <div className="grid split-admin-grid" style={{ gap: 24, alignItems: 'start' }}>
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
                  <div className="field">
                    <span className="field-label">Photo témoin (URL ou Upload)</span>
                    <div className="flex-row" style={{ gap: 8 }}>
                      <input
                        className="input font-mono"
                        placeholder="/api/public/media/... ou /assets/..."
                        value={productForm.image_url}
                        onChange={(e) =>
                          setProductForm((p) => ({ ...p, image_url: e.target.value }))
                        }
                      />
                      <label className="btn btn-sm btn-outline-light" style={{ cursor: 'pointer', whiteSpace: 'nowrap' }}>
                        <Upload size={14} />
                        <span>{uploadingMedia ? '...' : 'Upload'}</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          style={{ display: 'none' }}
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            const url = await uploadMediaFile(file);
                            if (url) setProductForm((p) => ({ ...p, image_url: url }));
                            e.target.value = '';
                          }}
                        />
                      </label>
                    </div>
                    {productForm.image_url && (
                      <div
                        className="mt-1"
                        style={{
                          height: 84,
                          borderRadius: 'var(--radius)',
                          overflow: 'hidden',
                          border: '1px solid var(--border-light)',
                        }}
                      >
                        <img
                          src={productForm.image_url}
                          alt="Aperçu produit"
                          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                        />
                      </div>
                    )}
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
                    <div key={p.id} className="card card-light" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
                      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                        {p.image_url ? (
                          <img
                            src={p.image_url}
                            alt={p.name}
                            style={{
                              width: 52,
                              height: 52,
                              objectFit: 'cover',
                              borderRadius: 'var(--radius)',
                              border: '1px solid var(--border-light)',
                              flexShrink: 0,
                            }}
                          />
                        ) : (
                          <div
                            style={{
                              width: 52,
                              height: 52,
                              borderRadius: 'var(--radius)',
                              border: '1px solid var(--border-light)',
                              backgroundColor: 'var(--bg-offwhite)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                            }}
                          >
                            <ShoppingBag size={18} className="text-muted-light" />
                          </div>
                        )}
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div className="flex-between" style={{ gap: 6 }}>
                            <strong style={{ fontSize: '0.95rem' }}>{p.name}</strong>
                            <span className="font-mono" style={{ fontWeight: 700 }}>{formatEuros(p.price_cents)}</span>
                          </div>
                          <div className="font-mono text-muted-light" style={{ fontSize: '0.72rem' }}>
                            {p.category} {Number(p.active) === 0 ? '• Inactif' : ''}
                          </div>
                        </div>
                      </div>
                      <div className="flex-row" style={{ gap: 6, flexWrap: 'wrap' }}>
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
                      <div className="flex-row" style={{ gap: 8, marginTop: 'auto', paddingTop: 4 }}>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-light"
                          onClick={() => openEditProductModal(p)}
                        >
                          <Pencil size={13} />
                          <span>Modifier</span>
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-light"
                          style={{ color: 'var(--danger)' }}
                          disabled={deletingProductId === p.id}
                          onClick={() => handleDeleteProduct(p.id, p.name)}
                        >
                          <Trash2 size={13} />
                          <span>{deletingProductId === p.id ? '...' : 'Supprimer'}</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB: PROMOS & PASS'SPORT */}
          {activeTab === 'promos' && (
            <div className="grid split-admin-grid" style={{ gap: 24, alignItems: 'start' }}>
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
                      <option value="fixed">Montant (€)</option>
                      <option value="percent">Pourcentage (%)</option>
                    </select>
                  </label>
                  <label className="field">
                    <span className="field-label">
                      {promoForm.discount_type === 'fixed' ? 'Montant (€)' : 'Pourcentage (%)'}
                    </span>
                    <input
                      type="number"
                      min={promoForm.discount_type === 'fixed' ? 0.5 : 1}
                      step={promoForm.discount_type === 'fixed' ? '0.5' : '1'}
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
                <div className="grid grid-2" style={{ gap: 10 }}>
                  <label className="field">
                    <span className="field-label">Max global</span>
                    <input
                      type="number"
                      min={1}
                      className="input font-mono"
                      placeholder="Illimité"
                      value={promoForm.max_uses}
                      onChange={(e) => setPromoForm((p) => ({ ...p, max_uses: e.target.value }))}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">Max / personne</span>
                    <input
                      type="number"
                      min={1}
                      className="input font-mono"
                      placeholder="Illimité"
                      value={promoForm.max_uses_per_user}
                      onChange={(e) =>
                        setPromoForm((p) => ({ ...p, max_uses_per_user: e.target.value }))
                      }
                    />
                  </label>
                </div>
                <label className="field">
                  <span className="field-label">Catégorie d’âge ciblée</span>
                  <select
                    className="select"
                    value={promoForm.applicable_age_category}
                    onChange={(e) =>
                      setPromoForm((p) => ({ ...p, applicable_age_category: e.target.value }))
                    }
                  >
                    <option value="">Toutes catégories</option>
                    <option value="10-14">10-14 ans</option>
                    <option value="15+">15+ ans</option>
                  </select>
                </label>
                {courseGroups.length > 0 && (
                  <div className="field">
                    <span className="field-label">Groupes ciblés (optionnel)</span>
                    <div
                      style={{
                        maxHeight: 110,
                        overflowY: 'auto',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 4,
                        padding: 8,
                        border: '1px solid var(--border-light)',
                        borderRadius: 'var(--radius)',
                        backgroundColor: 'var(--bg-white)',
                      }}
                    >
                      {courseGroups.map((g) => {
                        const checked = promoForm.applicable_group_ids.includes(g.id);
                        return (
                          <label key={g.id} className="flex-row" style={{ gap: 6, fontSize: '0.8rem', cursor: 'pointer' }}>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setPromoForm((p) => ({
                                  ...p,
                                  applicable_group_ids: checked
                                    ? p.applicable_group_ids.filter((id) => id !== g.id)
                                    : [...p.applicable_group_ids, g.id],
                                }))
                              }
                            />
                            <span>{g.name}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
                {events.length > 0 && (
                  <div className="field">
                    <span className="field-label">Événements ciblés (optionnel)</span>
                    <div
                      style={{
                        maxHeight: 110,
                        overflowY: 'auto',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 4,
                        padding: 8,
                        border: '1px solid var(--border-light)',
                        borderRadius: 'var(--radius)',
                        backgroundColor: 'var(--bg-white)',
                      }}
                    >
                      {events.map((ev) => {
                        const checked = promoForm.applicable_event_ids.includes(ev.id);
                        return (
                          <label key={ev.id} className="flex-row" style={{ gap: 6, fontSize: '0.8rem', cursor: 'pointer' }}>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setPromoForm((p) => ({
                                  ...p,
                                  applicable_event_ids: checked
                                    ? p.applicable_event_ids.filter((id) => id !== ev.id)
                                    : [...p.applicable_event_ids, ev.id],
                                }))
                              }
                            />
                            <span>{ev.title}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
                {members.length > 0 && (
                  <div className="field">
                    <span className="field-label">Membres ciblés (optionnel)</span>
                    <div
                      style={{
                        maxHeight: 110,
                        overflowY: 'auto',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 4,
                        padding: 8,
                        border: '1px solid var(--border-light)',
                        borderRadius: 'var(--radius)',
                        backgroundColor: 'var(--bg-white)',
                      }}
                    >
                      {members.map((m) => {
                        const checked = promoForm.applicable_user_ids.includes(m.id);
                        return (
                          <label key={m.id} className="flex-row" style={{ gap: 6, fontSize: '0.8rem', cursor: 'pointer' }}>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setPromoForm((p) => ({
                                  ...p,
                                  applicable_user_ids: checked
                                    ? p.applicable_user_ids.filter((id) => id !== m.id)
                                    : [...p.applicable_user_ids, m.id],
                                }))
                              }
                            />
                            <span>
                              {m.first_name} {m.last_name} ({m.email})
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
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

      {/* TAB: CONTENT & PHOTOS (super_admin & secretaire) */}
      {activeTab === 'content' && (
        <form
          onSubmit={handleSaveSiteContent}
          style={{ display: 'flex', flexDirection: 'column', gap: 24 }}
        >
          <div className="flex-between" style={{ flexWrap: 'wrap', gap: 12 }}>
            <div>
              <h2 className="display-md" style={{ fontSize: '1.2rem' }}>
                Contenu &amp; Photos de la Vitrine
              </h2>
              <p className="text-muted-light" style={{ margin: '2px 0 0', fontSize: '0.86rem' }}>
                Modifiez les textes d’accroche, le carrousel Hero et les photos des sections publiques.
              </p>
            </div>
            <button type="submit" className="btn btn-primary" disabled={savingContent}>
              <Save size={15} />
              <span>{savingContent ? 'Enregistrement...' : 'Enregistrer les modifications'}</span>
            </button>
          </div>

          <div className="grid grid-2" style={{ gap: 24, alignItems: 'start' }}>
            {/* Textes Hero */}
            <div className="card card-offwhite" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <h3 className="display-md" style={{ fontSize: '1.08rem' }}>
                Textes Hero
              </h3>
              <label className="field">
                <span className="field-label">Titre principal (hero_title)</span>
                <input
                  className="input"
                  placeholder="Association Montpellier Parkour"
                  value={siteContentDraft.hero_title}
                  onChange={(e) =>
                    setSiteContentDraft((p) => ({ ...p, hero_title: e.target.value }))
                  }
                />
              </label>
              <label className="field">
                <span className="field-label">Slogan (hero_slogan)</span>
                <input
                  className="input"
                  placeholder="Construis ta confiance, maîtrise ton mouvement."
                  value={siteContentDraft.hero_slogan}
                  onChange={(e) =>
                    setSiteContentDraft((p) => ({ ...p, hero_slogan: e.target.value }))
                  }
                />
              </label>
              <label className="field">
                <span className="field-label">Sous-titre (hero_subtitle)</span>
                <textarea
                  rows={3}
                  className="textarea"
                  placeholder="Club affilié à la Fédération de Parkour..."
                  value={siteContentDraft.hero_subtitle}
                  onChange={(e) =>
                    setSiteContentDraft((p) => ({ ...p, hero_subtitle: e.target.value }))
                  }
                />
              </label>
            </div>

            {/* Carrousel Hero */}
            <div className="card card-offwhite" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="flex-between">
                <h3 className="display-md" style={{ fontSize: '1.08rem' }}>
                  Carrousel Hero ({siteContentDraft.hero_slides.length} photo(s))
                </h3>
                <label className="btn btn-sm btn-dark" style={{ cursor: 'pointer' }}>
                  <Upload size={14} />
                  <span>{uploadingMedia ? 'Envoi...' : 'Uploader une photo'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    style={{ display: 'none' }}
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const url = await uploadMediaFile(file);
                      if (url) {
                        setSiteContentDraft((p) => ({
                          ...p,
                          hero_slides: [...p.hero_slides, url],
                        }));
                      }
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>

              <div className="flex-row" style={{ gap: 8 }}>
                <input
                  className="input font-mono"
                  placeholder="Ajouter une URL (ex: /assets/official/hero-parkour.jpg)"
                  value={newSlideUrl}
                  onChange={(e) => setNewSlideUrl(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-sm btn-outline-light"
                  onClick={() => {
                    const trimmed = newSlideUrl.trim();
                    if (!trimmed) return;
                    setSiteContentDraft((p) => ({
                      ...p,
                      hero_slides: [...p.hero_slides, trimmed],
                    }));
                    setNewSlideUrl('');
                  }}
                >
                  <Plus size={14} />
                  <span>Ajouter</span>
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {siteContentDraft.hero_slides.length === 0 ? (
                  <div className="text-muted-light" style={{ fontSize: '0.84rem' }}>
                    Aucune slide configurée.
                  </div>
                ) : (
                  siteContentDraft.hero_slides.map((slideUrl, idx) => (
                    <div
                      key={`${slideUrl}-${idx}`}
                      className="card card-light flex-between"
                      style={{ padding: 8, gap: 10 }}
                    >
                      <div className="flex-row" style={{ gap: 10, minWidth: 0, flex: 1 }}>
                        <img
                          src={slideUrl}
                          alt={`Slide ${idx + 1}`}
                          style={{
                            width: 64,
                            height: 40,
                            objectFit: 'cover',
                            borderRadius: 'var(--radius)',
                            border: '1px solid var(--border-light)',
                            flexShrink: 0,
                          }}
                        />
                        <span
                          className="font-mono"
                          style={{
                            fontSize: '0.76rem',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {slideUrl}
                        </span>
                      </div>
                      <div className="flex-row" style={{ gap: 4 }}>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-light"
                          disabled={idx === 0}
                          onClick={() => moveHeroSlide(idx, -1)}
                          title="Monter"
                        >
                          <ArrowUp size={13} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-light"
                          disabled={idx === siteContentDraft.hero_slides.length - 1}
                          onClick={() => moveHeroSlide(idx, 1)}
                          title="Descendre"
                        >
                          <ArrowDown size={13} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-light"
                          style={{ color: 'var(--status-danger)' }}
                          onClick={() => removeHeroSlide(idx)}
                          title="Supprimer"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Section Photos */}
          <div className="card card-offwhite">
            <h3 className="display-md mb-2" style={{ fontSize: '1.08rem' }}>
              Photos des Sections
            </h3>
            <div className="grid grid-2" style={{ gap: 16 }}>
              {[
                { key: 'cours_img', label: 'Cours Hebdomadaires (cours_img)' },
                { key: 'initiation_img', label: 'Stages & Initiations (initiation_img)' },
                { key: 'demo_img', label: 'Démonstrations (demo_img)' },
                { key: 'histoire_img', label: 'Histoire du Parkour (histoire_img)' },
              ].map((item) => (
                <div
                  key={item.key}
                  className="card card-light"
                  style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}
                >
                  <div className="flex-between">
                    <span className="field-label">{item.label}</span>
                    <label className="btn btn-sm btn-outline-light" style={{ cursor: 'pointer' }}>
                      <Upload size={13} />
                      <span>Upload</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        style={{ display: 'none' }}
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const url = await uploadMediaFile(file);
                          if (url) setSiteContentDraft((p) => ({ ...p, [item.key]: url }));
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>
                  <input
                    className="input font-mono"
                    value={siteContentDraft[item.key] || ''}
                    onChange={(e) =>
                      setSiteContentDraft((p) => ({ ...p, [item.key]: e.target.value }))
                    }
                    placeholder="/assets/official/..."
                  />
                  {siteContentDraft[item.key] && (
                    <div
                      style={{
                        height: 110,
                        borderRadius: 'var(--radius)',
                        overflow: 'hidden',
                        border: '1px solid var(--border-light)',
                      }}
                    >
                      <img
                        src={siteContentDraft[item.key]}
                        alt={item.label}
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </form>
      )}

      {/* Manual Membership Modal */}
      {manualModalOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card">
            <div className="modal-card__head">
              <div>
                <span className="badge badge-accent-light">Adhésion manuelle</span>
                <h2 className="display-md mt-1" style={{ fontSize: '1.2rem' }}>
                  Créer une adhésion &amp; lien de paiement
                </h2>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-outline-light"
                onClick={() => setManualModalOpen(false)}
              >
                <X size={15} />
              </button>
            </div>

            <form
              onSubmit={handleCreateManualMembership}
              style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
            >
              <label className="field">
                <span className="field-label">Membre</span>
                <select
                  className="select"
                  required
                  value={manualForm.user_id}
                  onChange={(e) => setManualForm((p) => ({ ...p, user_id: e.target.value }))}
                >
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.first_name} {m.last_name} ({m.email})
                    </option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span className="field-label">Groupe de cours</span>
                <select
                  className="select"
                  required
                  value={manualForm.group_id}
                  onChange={(e) => setManualForm((p) => ({ ...p, group_id: e.target.value }))}
                >
                  {courseGroups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({formatEuros(g.annual_price_cents)})
                    </option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span className="field-label">Code promo / Pass’Sport (optionnel)</span>
                <input
                  className="input font-mono"
                  placeholder="EX: PASSSPORT2026"
                  value={manualForm.promo_code}
                  onChange={(e) => setManualForm((p) => ({ ...p, promo_code: e.target.value }))}
                />
              </label>

              <button type="submit" className="btn btn-primary" disabled={creatingManual}>
                <Plus size={15} />
                <span>{creatingManual ? 'Création...' : 'Générer l’adhésion & le lien'}</span>
              </button>
            </form>

            {manualResult?.checkoutUrl && (
              <div className="card card-offwhite mt-3" style={{ padding: 14 }}>
                <div className="font-mono" style={{ fontSize: '0.78rem', fontWeight: 700 }}>
                  LIEN DE PAIEMENT GÉNÉRÉ ({formatEuros(manualResult.pricing?.final_price_cents)})
                </div>
                <div
                  className="font-mono mt-1"
                  style={{
                    fontSize: '0.78rem',
                    wordBreak: 'break-all',
                    padding: 8,
                    background: 'var(--bg-white)',
                    border: '1px solid var(--border-light)',
                    borderRadius: 'var(--radius)',
                  }}
                >
                  {manualResult.checkoutUrl}
                </div>
                <div className="flex-row mt-2" style={{ gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-sm btn-dark"
                    onClick={() => {
                      navigator.clipboard?.writeText(manualResult.checkoutUrl);
                      setCopiedCheckout(true);
                    }}
                  >
                    <Copy size={14} />
                    <span>
                      {copiedCheckout ? 'Lien copié !' : 'Copier le lien de paiement'}
                    </span>
                  </button>
                  <a
                    href={manualResult.checkoutUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-sm btn-outline-light"
                  >
                    <ExternalLink size={14} />
                    <span>Ouvrir</span>
                  </a>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Unified Calendar & Event Modal */}
      {calendarModalOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !calendarSaving && !sendingCalendarChat) {
              setCalendarModalOpen(false);
              setAttendanceModal(null);
              setCalendarChatContent('');
            }
          }}
        >
          <div className="modal-card modal-card--wide">
            <div className="modal-card__head">
              <div>
                <span
                  className="badge"
                  style={{
                    backgroundColor: getCalendarTypeMeta(calendarForm.event_type).bg,
                    color: getCalendarTypeMeta(calendarForm.event_type).color,
                    border: `1px solid ${getCalendarTypeMeta(calendarForm.event_type).border}`,
                  }}
                >
                  {calendarForm.id
                    ? `${getCalendarTypeMeta(calendarForm.event_type).label} • Fiche`
                    : 'Nouvel événement'}
                </span>
                <h2 className="display-md mt-1" style={{ fontSize: '1.2rem' }}>
                  {calendarForm.id
                    ? calendarForm.title || 'Modifier l’événement'
                    : 'Créer un événement ou créneau'}
                </h2>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-outline-light"
                onClick={() => {
                  setCalendarModalOpen(false);
                  setAttendanceModal(null);
                  setCalendarChatContent('');
                }}
              >
                <X size={15} />
              </button>
            </div>

            {calendarForm.id && (
              <div className="modal-card__tabs">
                <button
                  type="button"
                  className={`btn btn-sm ${calendarModalTab === 'settings' ? 'btn-dark' : 'btn-outline-light'}`}
                  onClick={() => setCalendarModalTab('settings')}
                >
                  <Pencil size={14} />
                  <span>Paramètres</span>
                </button>
                {calendarForm.enable_attendance && calendarForm.linked_session_id && (
                  <button
                    type="button"
                    className={`btn btn-sm ${calendarModalTab === 'attendance' ? 'btn-dark' : 'btn-outline-light'}`}
                    onClick={() => setCalendarModalTab('attendance')}
                  >
                    <Clock size={14} />
                    <span>Appel / Émargement</span>
                  </button>
                )}
                {calendarForm.registration_mode !== 'none' && (
                  <button
                    type="button"
                    className={`btn btn-sm ${calendarModalTab === 'registrations' ? 'btn-dark' : 'btn-outline-light'}`}
                    onClick={() => setCalendarModalTab('registrations')}
                  >
                    <QrCode size={14} />
                    <span>Inscrits &amp; Check-in QR</span>
                  </button>
                )}
                <button
                  type="button"
                  className={`btn btn-sm ${calendarModalTab === 'chat' ? 'btn-dark' : 'btn-outline-light'}`}
                  onClick={() => setCalendarModalTab('chat')}
                >
                  <MessageSquare size={14} />
                  <span>Fil de discussion</span>
                </button>
              </div>
            )}

            {calendarModalTab === 'settings' && (
              <form
                onSubmit={handleSaveCalendarItem}
                style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
              >
                <div className="grid grid-2" style={{ gap: 10 }}>
                  <label className="field">
                    <span className="field-label">Type d’événement</span>
                    <select
                      className="select"
                      value={calendarForm.event_type}
                      onChange={(e) => handleCalendarTypeChange(e.target.value)}
                    >
                      <option value="cours">Cours</option>
                      <option value="sortie">Sortie</option>
                      <option value="stage">Stage</option>
                      <option value="evenement_special">Événement spécial</option>
                    </select>
                  </label>
                  <label className="field">
                    <span className="field-label">Titre</span>
                    <input
                      className="input"
                      required
                      placeholder="Ex: Cours Mardi Antigone ou Stage Printemps"
                      value={calendarForm.title}
                      onChange={(e) => setCalendarForm((p) => ({ ...p, title: e.target.value }))}
                    />
                  </label>
                </div>

                <div className="grid grid-3" style={{ gap: 10 }}>
                  <label className="field">
                    <span className="field-label">Date début</span>
                    <input
                      type="date"
                      className="input"
                      required
                      value={calendarForm.start_date}
                      onChange={(e) =>
                        setCalendarForm((p) => ({
                          ...p,
                          start_date: e.target.value,
                          end_date: !p.end_date || p.end_date === p.start_date ? e.target.value : p.end_date,
                        }))
                      }
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">Heure début</span>
                    <input
                      type="time"
                      className="input"
                      value={calendarForm.start_time}
                      onChange={(e) =>
                        setCalendarForm((p) => ({ ...p, start_time: e.target.value }))
                      }
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">Heure fin</span>
                    <input
                      type="time"
                      className="input"
                      value={calendarForm.end_time}
                      onChange={(e) =>
                        setCalendarForm((p) => ({ ...p, end_time: e.target.value }))
                      }
                    />
                  </label>
                </div>

                <div className="grid grid-2" style={{ gap: 10 }}>
                  <label className="field">
                    <span className="field-label">Type de lieu</span>
                    <select
                      className="select"
                      value={calendarForm.location_type}
                      onChange={(e) =>
                        setCalendarForm((p) => ({ ...p, location_type: e.target.value }))
                      }
                    >
                      <option value="outdoor">Extérieur (Tramway / Spot)</option>
                      <option value="indoor">Gymnase (Indoor)</option>
                    </select>
                  </label>
                  <label className="field">
                    <span className="field-label">Lieu / Arrêt de tram</span>
                    <input
                      className="input"
                      required
                      placeholder="Ex: Arrêt Tram Antigone (L1/L4)"
                      value={calendarForm.location}
                      onChange={(e) =>
                        setCalendarForm((p) => ({ ...p, location: e.target.value }))
                      }
                    />
                  </label>
                </div>

                <label className="field">
                  <span className="field-label">Description / Consignes</span>
                  <textarea
                    rows={2}
                    className="textarea"
                    placeholder="Infos pratiques, matériel, consignes coach..."
                    value={calendarForm.description}
                    onChange={(e) =>
                      setCalendarForm((p) => ({ ...p, description: e.target.value }))
                    }
                  />
                </label>

                <div className="field">
                  <span className="field-label">Groupes ciblés</span>
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: 10,
                      padding: 10,
                      border: '1px solid var(--border-light)',
                      borderRadius: 'var(--radius)',
                      backgroundColor: 'var(--bg-offwhite)',
                    }}
                  >
                    <label className="flex-row" style={{ gap: 6, cursor: 'pointer', fontSize: '0.84rem' }}>
                      <input
                        type="checkbox"
                        checked={calendarForm.target_group_ids.length === 0}
                        onChange={() =>
                          setCalendarForm((p) => ({ ...p, target_group_ids: [], group_id: '' }))
                        }
                      />
                      <span>
                        <strong>Tous les groupes</strong>
                      </span>
                    </label>
                    {courseGroups.map((g) => {
                      const checked = calendarForm.target_group_ids.includes(g.id);
                      return (
                        <label
                          key={g.id}
                          className="flex-row"
                          style={{ gap: 6, cursor: 'pointer', fontSize: '0.84rem' }}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setCalendarForm((p) => {
                                const nextIds = checked
                                  ? p.target_group_ids.filter((id) => id !== g.id)
                                  : [...p.target_group_ids, g.id];
                                return {
                                  ...p,
                                  target_group_ids: nextIds,
                                  group_id: nextIds[0] ? String(nextIds[0]) : '',
                                };
                              })
                            }
                          />
                          <span>{g.name}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* Options paramétrables */}
                <div
                  className="card card-offwhite"
                  style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}
                >
                  <div className="font-mono text-muted-light" style={{ fontSize: '0.72rem', fontWeight: 700 }}>
                    OPTIONS PARAMÉTRABLES
                  </div>

                  <label className="flex-row" style={{ gap: 8, cursor: 'pointer', fontSize: '0.88rem' }}>
                    <input
                      type="checkbox"
                      checked={calendarForm.is_public}
                      onChange={(e) =>
                        setCalendarForm((p) => ({ ...p, is_public: e.target.checked }))
                      }
                    />
                    <span>Visible sur le site public (Stages &amp; Événements)</span>
                  </label>

                  <label className="flex-row" style={{ gap: 8, cursor: 'pointer', fontSize: '0.88rem' }}>
                    <input
                      type="checkbox"
                      checked={calendarForm.enable_attendance}
                      onChange={(e) =>
                        setCalendarForm((p) => ({ ...p, enable_attendance: e.target.checked }))
                      }
                    />
                    <span>Activer la feuille d’appel / émargement</span>
                  </label>

                  <div className="grid grid-2" style={{ gap: 10 }}>
                    <label className="field">
                      <span className="field-label">Inscription &amp; Tarif</span>
                      <select
                        className="select"
                        value={calendarForm.registration_mode}
                        onChange={(e) =>
                          setCalendarForm((p) => ({ ...p, registration_mode: e.target.value }))
                        }
                      >
                        <option value="none">Sans inscription (créneau / libre)</option>
                        <option value="rsvp">Inscription gratuite (RSVP)</option>
                        <option value="ticket">Billetterie QR &amp; Tarif</option>
                      </select>
                    </label>
                    {calendarForm.registration_mode !== 'none' && (
                      <label className="field">
                        <span className="field-label">Capacité max</span>
                        <input
                          type="number"
                          min={1}
                          className="input font-mono"
                          value={calendarForm.capacity}
                          onChange={(e) =>
                            setCalendarForm((p) => ({ ...p, capacity: e.target.value }))
                          }
                        />
                      </label>
                    )}
                  </div>

                  {calendarForm.registration_mode === 'ticket' && (
                    <div className="grid grid-3" style={{ gap: 10 }}>
                      <label className="field">
                        <span className="field-label">Tarif adhérent (€)</span>
                        <input
                          type="number"
                          min={0}
                          step="0.5"
                          className="input font-mono"
                          value={calendarForm.price_member_eur}
                          onChange={(e) =>
                            setCalendarForm((p) => ({ ...p, price_member_eur: e.target.value }))
                          }
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">Tarif non-adhérent (€)</span>
                        <input
                          type="number"
                          min={0}
                          step="0.5"
                          className="input font-mono"
                          value={calendarForm.price_non_member_eur}
                          onChange={(e) =>
                            setCalendarForm((p) => ({ ...p, price_non_member_eur: e.target.value }))
                          }
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">Remise famille (%)</span>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          className="input font-mono"
                          value={calendarForm.family_discount_percent}
                          onChange={(e) =>
                            setCalendarForm((p) => ({
                              ...p,
                              family_discount_percent: e.target.value,
                            }))
                          }
                        />
                      </label>
                    </div>
                  )}

                  {!calendarForm.id && (
                    <label className="flex-row" style={{ gap: 8, cursor: 'pointer', fontSize: '0.88rem' }}>
                      <input
                        type="checkbox"
                        checked={calendarForm.notify_email}
                        onChange={(e) =>
                          setCalendarForm((p) => ({ ...p, notify_email: e.target.checked }))
                        }
                      />
                      <span>Envoyer une invitation par e-mail aux membres ciblés</span>
                    </label>
                  )}
                </div>

                <div className="flex-between mt-2" style={{ gap: 10 }}>
                  {calendarForm.id ? (
                    <button
                      type="button"
                      onClick={() => handleDeleteCalendarItem(calendarForm.id)}
                      className="btn btn-sm btn-outline-light"
                      style={{ color: 'var(--status-danger)' }}
                    >
                      <Trash2 size={14} />
                      <span>Supprimer</span>
                    </button>
                  ) : (
                    <span />
                  )}
                  <button type="submit" className="btn btn-primary" disabled={calendarSaving}>
                    <Save size={15} />
                    <span>
                      {calendarSaving
                        ? 'Enregistrement...'
                        : calendarForm.id
                          ? 'Enregistrer'
                          : 'Créer au calendrier'}
                    </span>
                  </button>
                </div>
              </form>
            )}

            {calendarModalTab === 'attendance' && calendarForm.id && (
              <div>
                {!attendanceModal ? (
                  <div className="card card-offwhite">Chargement de la feuille d’appel...</div>
                ) : (
                  <>
                    <p className="text-muted-light font-mono" style={{ fontSize: '0.84rem', marginTop: 0 }}>
                      {attendanceModal.session?.session_date} • {attendanceModal.session?.meeting_point}
                    </p>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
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
                            <div
                              key={key}
                              className="card card-offwhite flex-between"
                              style={{ padding: 12, flexWrap: 'wrap', gap: 8 }}
                            >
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
                  </>
                )}
              </div>
            )}

            {calendarModalTab === 'registrations' && calendarForm.id && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div className="card card-offwhite flex-between" style={{ padding: 14, flexWrap: 'wrap', gap: 10 }}>
                  <div>
                    <div className="font-mono text-muted-light" style={{ fontSize: '0.72rem' }}>
                      INSCRIPTIONS ACTIVES
                    </div>
                    <div className="font-mono" style={{ fontSize: '1.3rem', fontWeight: 700 }}>
                      {calendarForm.registrations_count} / {calendarForm.capacity} places
                    </div>
                  </div>
                  <div className="font-mono text-muted-light" style={{ fontSize: '0.82rem' }}>
                    {calendarForm.registration_mode === 'ticket'
                      ? `Adhérent ${calendarForm.price_member_eur} € • Non-adhérent ${calendarForm.price_non_member_eur} €`
                      : 'Inscription gratuite (RSVP)'}
                  </div>
                </div>

                <div className="card card-dark">
                  <div className="eyebrow">Pointage Entrée</div>
                  <h3 className="display-md mt-1" style={{ fontSize: '1.1rem' }}>
                    Check-in Billet QR Code
                  </h3>
                  <form onSubmit={handleCalendarCheckin} className="flex-row mt-2">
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
              </div>
            )}

            {calendarModalTab === 'chat' && calendarForm.id && (
              <form
                onSubmit={handleSendCalendarChat}
                style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
              >
                <p className="text-muted-light" style={{ fontSize: '0.86rem', margin: 0 }}>
                  {calendarForm.event_type === 'cours' && calendarForm.linked_session_id
                    ? 'Ce message créera le fil de discussion de la séance si nécessaire et notifiera les membres du groupe.'
                    : 'Ce message créera le canal de l’événement si nécessaire et notifiera les participants inscrits.'}
                </p>
                <label className="field">
                  <span className="field-label">Message aux participants</span>
                  <textarea
                    rows={4}
                    className="textarea"
                    required
                    placeholder="Ex: Changement de point de RDV, matériel à prévoir..."
                    value={calendarChatContent}
                    onChange={(e) => setCalendarChatContent(e.target.value)}
                  />
                </label>
                <div className="flex-between">
                  <button
                    type="button"
                    className="btn btn-outline-light"
                    onClick={() => setCalendarModalTab('settings')}
                  >
                    Retour
                  </button>
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={sendingCalendarChat || !calendarChatContent.trim()}
                  >
                    <Send size={15} />
                    <span>{sendingCalendarChat ? 'Envoi...' : 'Publier dans le fil'}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {editProductModal && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card modal-card--wide">
            <div className="modal-card__head">
              <div>
                <h2 className="display-md" style={{ fontSize: '1.2rem' }}>
                  Modifier le produit #{editProductModal.id}
                </h2>
                <p className="text-muted-light" style={{ margin: '4px 0 0', fontSize: '0.86rem' }}>
                  Mettez à jour la fiche produit, la photo et les stocks par variante.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-outline-light"
                onClick={() => setEditProductModal(null)}
              >
                <X size={15} />
              </button>
            </div>

            <form
              onSubmit={handleSaveProductEdit}
              style={{ display: 'flex', flexDirection: 'column', gap: 14, marginTop: 14 }}
            >
              <div className="grid grid-2" style={{ gap: 12 }}>
                <label className="field">
                  <span className="field-label">Nom du produit</span>
                  <input
                    className="input"
                    required
                    value={editProductModal.name}
                    onChange={(e) =>
                      setEditProductModal((p) => ({ ...p, name: e.target.value }))
                    }
                  />
                </label>
                <label className="field">
                  <span className="field-label">Prix (€)</span>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    className="input"
                    required
                    value={editProductModal.price_eur}
                    onChange={(e) =>
                      setEditProductModal((p) => ({ ...p, price_eur: e.target.value }))
                    }
                  />
                </label>
              </div>

              <label className="field">
                <span className="field-label">Description</span>
                <textarea
                  className="textarea"
                  rows={2}
                  value={editProductModal.description}
                  onChange={(e) =>
                    setEditProductModal((p) => ({ ...p, description: e.target.value }))
                  }
                />
              </label>

              <div className="field">
                <span className="field-label">Photo (URL ou Upload)</span>
                <div className="flex-row" style={{ gap: 8 }}>
                  <input
                    className="input font-mono"
                    placeholder="/api/public/media/... ou /assets/..."
                    value={editProductModal.image_url}
                    onChange={(e) =>
                      setEditProductModal((p) => ({ ...p, image_url: e.target.value }))
                    }
                  />
                  <label className="btn btn-sm btn-outline-light" style={{ cursor: 'pointer', whiteSpace: 'nowrap' }}>
                    <Upload size={14} />
                    <span>{uploadingMedia ? '...' : 'Upload'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      style={{ display: 'none' }}
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const url = await uploadMediaFile(file);
                        if (url) setEditProductModal((p) => ({ ...p, image_url: url }));
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
                {editProductModal.image_url && (
                  <div
                    className="mt-1"
                    style={{
                      height: 96,
                      borderRadius: 'var(--radius)',
                      overflow: 'hidden',
                      border: '1px solid var(--border-light)',
                    }}
                  >
                    <img
                      src={editProductModal.image_url}
                      alt={editProductModal.name}
                      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                    />
                  </div>
                )}
              </div>

              <label className="flex-row" style={{ gap: 8, cursor: 'pointer', fontSize: '0.9rem' }}>
                <input
                  type="checkbox"
                  checked={editProductModal.active}
                  onChange={(e) =>
                    setEditProductModal((p) => ({ ...p, active: e.target.checked }))
                  }
                />
                <span>Produit actif (visible dans la boutique publique)</span>
              </label>

              <div className="card card-offwhite" style={{ padding: 12 }}>
                <div className="flex-between mb-2">
                  <span className="field-label" style={{ marginBottom: 0 }}>
                    Variantes & Stocks
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-light"
                    onClick={() =>
                      setEditProductModal((p) => ({
                        ...p,
                        variants: [...p.variants, { label: '', stock: 0 }],
                      }))
                    }
                  >
                    <Plus size={13} />
                    <span>Ajouter une variante</span>
                  </button>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {editProductModal.variants.map((v, idx) => (
                    <div
                      key={v.id || `new-${idx}`}
                      className="grid"
                      style={{ gridTemplateColumns: '1fr 120px', gap: 8, alignItems: 'center' }}
                    >
                      <input
                        className="input"
                        placeholder="Libellé (ex: M, L, Unique)"
                        value={v.label}
                        onChange={(e) => {
                          const val = e.target.value;
                          setEditProductModal((p) => ({
                            ...p,
                            variants: p.variants.map((item, i) =>
                              i === idx ? { ...item, label: val } : item
                            ),
                          }));
                        }}
                      />
                      <input
                        type="number"
                        min={0}
                        className="input font-mono"
                        value={v.stock}
                        onChange={(e) => {
                          const val = e.target.value;
                          setEditProductModal((p) => ({
                            ...p,
                            variants: p.variants.map((item, i) =>
                              i === idx ? { ...item, stock: val } : item
                            ),
                          }));
                        }}
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex-between mt-1">
                <button
                  type="button"
                  className="btn btn-outline-light"
                  onClick={() => setEditProductModal(null)}
                >
                  Annuler
                </button>
                <button type="submit" className="btn btn-primary" disabled={savingProduct}>
                  <Save size={15} />
                  <span>{savingProduct ? 'Enregistrement...' : 'Enregistrer'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </AppShell>
  );
}
