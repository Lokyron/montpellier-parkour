import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { useRealtimeTopic } from '../lib/realtime';
import { generateRecurringDates, SCHOOL_HOLIDAY_ZONES } from '../utils/schoolHolidays';
import {
  BarChart3,
  Award,
  Users,
  FileCheck2,
  Calendar,
  ShoppingBag,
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
  UserCheck,
  MessageSquare,
  Send,
  Crosshair,
  RotateCcw,
  Smartphone,
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import AppShell from '../components/AppShell';
import { useToast } from '../components/Toast';
import SiteContentEditor from '../components/admin/SiteContentEditor';

const ADMIN_TABS = [
  {
    id: 'overview',
    label: 'Tableau de bord',
    icon: BarChart3,
    group: 'Pilotage',
    roles: ['administrateur', 'president', 'tresorier', 'secretaire'],
  },
  {
    id: 'members',
    label: 'Adhérents & Dossiers',
    icon: Users,
    group: 'Adhérents & Cours',
    roles: ['administrateur', 'president', 'tresorier', 'secretaire', 'encadrant'],
  },
  {
    id: 'campaigns',
    label: 'Campagnes & Saisons',
    icon: Award,
    group: 'Adhérents & Cours',
    roles: ['administrateur', 'president', 'tresorier', 'secretaire'],
  },
  {
    id: 'calendar',
    label: 'Calendrier & Événements',
    icon: Calendar,
    group: 'Adhérents & Cours',
    roles: ['administrateur', 'president', 'secretaire', 'encadrant'],
  },
  {
    id: 'finance',
    label: 'Finances, Tarifs & Aides',
    icon: Sliders,
    group: 'Finances & Boutique',
    roles: ['administrateur', 'president', 'tresorier'],
  },
  {
    id: 'shop',
    label: 'Boutique & Commandes',
    icon: ShoppingBag,
    group: 'Finances & Boutique',
    roles: ['administrateur', 'president', 'tresorier', 'secretaire'],
  },
  {
    id: 'brevo',
    label: 'Brevo & RGPD',
    icon: Mail,
    group: 'Communication & Site',
    roles: ['administrateur', 'president', 'secretaire'],
  },
  {
    id: 'spots',
    label: 'Spots & Carte',
    icon: MapPin,
    group: 'Communication & Site',
    roles: ['administrateur', 'president', 'secretaire', 'encadrant'],
  },
  {
    id: 'content',
    label: 'Contenu & Photos',
    icon: Image,
    group: 'Communication & Site',
    roles: ['administrateur', 'president', 'secretaire'],
  },
  {
    id: 'trash',
    label: 'Corbeille',
    icon: Trash2,
    group: 'Communication & Site',
    roles: ['administrateur', 'president', 'tresorier', 'secretaire'],
  },
];

function resolveLegacyTab(raw) {
  if (raw === 'planning' || raw === 'events') return { tab: 'calendar', sub: null };
  if (raw === 'dossiers') return { tab: 'members', sub: 'dossiers' };
  if (raw === 'pricing') return { tab: 'finance', sub: 'groups' };
  if (raw === 'promos') return { tab: 'finance', sub: 'promos' };
  return { tab: raw, sub: null };
}

const ROLES_LIST = ['administrateur', 'president', 'tresorier', 'secretaire', 'encadrant', 'membre'];

const OFFICIAL_EVENT_PHOTOS = [
  { label: 'Stage & Initiation', url: '/assets/official/activite-initiation.webp' },
  { label: 'Démonstration Parkour', url: '/assets/official/activite-demo.webp' },
  { label: 'Cours Collectif', url: '/assets/official/activite-cours.webp' },
  { label: 'Hero Parkour Montpellier', url: '/assets/official/hero-parkour.webp' },
  { label: 'Groupe AMP', url: '/assets/official/groupe-amp.webp' },
  { label: 'Cours 10-14 ans', url: '/assets/official/cours-10-14-1.webp' },
  { label: 'Histoire du Parkour', url: '/assets/official/parkour-histoire.webp' },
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
  const { user, refresh: refreshAuth, hasRole } = useAuth();
  const toast = useToast();
  const role = user?.role || 'membre';
  const [searchParams, setSearchParams] = useSearchParams();

  const [accountProfile, setAccountProfile] = useState({
    first_name: user?.firstName || user?.first_name || '',
    last_name: user?.lastName || user?.last_name || '',
    phone: user?.phone || '',
  });
  const [accountPw, setAccountPw] = useState({ current: '', next: '', confirm: '' });
  const [accountBusy, setAccountBusy] = useState(false);

  useEffect(() => {
    if (user) {
      setAccountProfile({
        first_name: user.firstName || user.first_name || '',
        last_name: user.lastName || user.last_name || '',
        phone: user.phone || '',
      });
    }
  }, [user]);

  const allowedTabs = useMemo(
    () => ADMIN_TABS.filter((t) => hasRole(...t.roles)),
    [hasRole]
  );

  const [activeTab, setActiveTab] = useState(() => {
    const raw = searchParams.get('tab');
    if (raw === 'account') return 'account';
    const resolved = resolveLegacyTab(raw);
    if (resolved.tab && allowedTabs.some((t) => t.id === resolved.tab)) {
      return resolved.tab;
    }
    return allowedTabs[0]?.id || 'calendar';
  });
  const [membersSubTab, setMembersSubTab] = useState(() => {
    const resolved = resolveLegacyTab(searchParams.get('tab'));
    return resolved.tab === 'members' && resolved.sub ? resolved.sub : 'directory';
  });
  const [campaigns, setCampaigns] = useState([]);
  const [selectedCampaignId, setSelectedCampaignId] = useState(null);
  const [campaignBusy, setCampaignBusy] = useState(false);
  const [newCampaignForm, setNewCampaignForm] = useState({
    season: '',
    label: '',
    opens_at: '',
    closes_at: '',
    status: 'draft',
    is_active: false,
  });
  const [selectedDossierId, setSelectedDossierId] = useState(null);
  const [shopSubTab, setShopSubTab] = useState('orders'); // 'orders' | 'catalog'
  const [orderStatusFilter, setOrderStatusFilter] = useState('all');
  const [createProductModalOpen, setCreateProductModalOpen] = useState(false);
  const [financeSubTab, setFinanceSubTab] = useState(() => {
    const resolved = resolveLegacyTab(searchParams.get('tab'));
    return resolved.tab === 'finance' && resolved.sub ? resolved.sub : 'groups';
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
    team_title: '',
    team_pole: '',
    team_bio: '',
    parkour_since: '',
    show_in_team: true,
  });
  const [savingMemberProfile, setSavingMemberProfile] = useState(false);
  const [assignGroupId, setAssignGroupId] = useState('');
  const [assignMinorId, setAssignMinorId] = useState('');
  const [assigningMembership, setAssigningMembership] = useState(false);
  const [sendingMemberEmailType, setSendingMemberEmailType] = useState(null);
  const [selectedMemberIds, setSelectedMemberIds] = useState([]);
  const [bulkActionBusy, setBulkActionBusy] = useState(false);
  const [bulkGroupId, setBulkGroupId] = useState('');
  const [bulkRole, setBulkRole] = useState('membre');
  const [bulkEmailType, setBulkEmailType] = useState('welcome');
  const [trashItems, setTrashItems] = useState([]);
  const [trashFilter, setTrashFilter] = useState('all');
  const [trashShowRestored, setTrashShowRestored] = useState(false);
  const [trashBusyId, setTrashBusyId] = useState(null);
  const [dossiers, setDossiers] = useState([]);
  const [dossierFilter, setDossierFilter] = useState('');
  const [dossierSeasonFilter, setDossierSeasonFilter] = useState('');
  const [reviewNotes, setReviewNotes] = useState({});

  const [courseGroups, setCourseGroups] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [calendarItems, setCalendarItems] = useState([]);
  const [calendarStats, setCalendarStats] = useState(null);
  const [calendarTypeFilter, setCalendarTypeFilter] = useState('all');
  const [calendarViewMode, setCalendarViewMode] = useState('month'); // 'month' | 'week'
  const [calendarCursorDate, setCalendarCursorDate] = useState(() => new Date());
  const [calendarModalOpen, setCalendarModalOpen] = useState(false);
  const [upcomingModalOpen, setUpcomingModalOpen] = useState(false);
  const [upcomingModalClosing, setUpcomingModalClosing] = useState(false);
  const [selectedUpcomingId, setSelectedUpcomingId] = useState(null);
  const [calendarModalTab, setCalendarModalTab] = useState('settings'); // 'settings' | 'attendance' | 'registrations' | 'chat'
  const [calendarEditScope, setCalendarEditScope] = useState('single'); // 'single' | 'following' | 'all'
  const [calendarSaving, setCalendarSaving] = useState(false);
  const [calendarForm, setCalendarForm] = useState({
    id: null,
    series_id: null,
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
    image_url: '/assets/official/activite-demo.webp',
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

  const [pairingPayload, setPairingPayload] = useState(null);
  const [pairingSecondsLeft, setPairingSecondsLeft] = useState(0);
  const [pairingLoading, setPairingLoading] = useState(false);
  const [pairingError, setPairingError] = useState('');
  const [syncConnections, setSyncConnections] = useState([]);
  const [revokingSyncId, setRevokingSyncId] = useState(null);

  const loadSyncConnections = useCallback(async () => {
    if (!hasRole('administrateur', 'president', 'secretaire')) return;
    try {
      const data = await api.get('/api/sync/connections');
      setSyncConnections(data.connections || []);
    } catch {
      // Ignore silent load error
    }
  }, [role]);

  useEffect(() => {
    loadSyncConnections();
  }, [loadSyncConnections]);

  useEffect(() => {
    if (pairingSecondsLeft <= 0) return undefined;
    const timer = setInterval(() => {
      setPairingSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [pairingSecondsLeft]);

  const handleGeneratePairingCode = async () => {
    setPairingLoading(true);
    setPairingError('');
    try {
      const data = await api.post('/api/sync/pairing-code', {});
      setPairingPayload(data);
      setPairingSecondsLeft(300);
    } catch (err) {
      setPairingError(err.message || 'Impossible de générer le QR code.');
    } finally {
      setPairingLoading(false);
    }
  };

  const handleRevokeSyncConnection = async (connectionId) => {
    setRevokingSyncId(connectionId);
    setPairingError('');
    try {
      await api.del(`/api/sync/connections/${connectionId}`);
      setSyncConnections((prev) => prev.filter((c) => c.id !== connectionId));
      setFeedback({ type: 'success', text: 'Application mobile déconnectée.' });
    } catch (err) {
      setPairingError(err.message || 'Impossible de déconnecter cette application.');
    } finally {
      setRevokingSyncId(null);
    }
  };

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
    gallery: [],
  });
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [editProductModal, setEditProductModal] = useState(null);
  const [savingProduct, setSavingProduct] = useState(false);
  const [deletingProductId, setDeletingProductId] = useState(null);
  const [eventRegistrations, setEventRegistrations] = useState([]);
  const [loadingRegistrations, setLoadingRegistrations] = useState(false);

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
    applicable_product_ids: [],
    applicable_surfaces: [],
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
    minor_id: '',
    promo_code: '',
  });
  const [manualResult, setManualResult] = useState(null);
  const [creatingManual, setCreatingManual] = useState(false);
  const [copiedCheckout, setCopiedCheckout] = useState(false);

  // Member export modal state
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportFilters, setExportFilters] = useState({
    season: 'all',
    group_id: 'all',
    status: 'active',
    category: 'all',
    image_rights: 'all',
    sort: 'name',
    preset: 'full',
  });
  const [exportPreviewCount, setExportPreviewCount] = useState(null);
  const [exportPreviewLoading, setExportPreviewLoading] = useState(false);

  useEffect(() => {
    if (!exportModalOpen) return undefined;
    let active = true;
    setExportPreviewLoading(true);
    const params = new URLSearchParams({ ...exportFilters, preview: '1' });
    api
      .get(`/api/admin/members/export?${params.toString()}`)
      .then((res) => {
        if (active) setExportPreviewCount(typeof res?.count === 'number' ? res.count : 0);
      })
      .catch(() => {
        if (active) setExportPreviewCount(null);
      })
      .finally(() => {
        if (active) setExportPreviewLoading(false);
      });
    return () => {
      active = false;
    };
  }, [exportModalOpen, exportFilters]);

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
    aid_reference_season: '2026-2027',
    pass_sport_amount_cents: 5000,
    coup_de_pouce_amount_cents: 5000,
    calculator_options: [
      { id: 'tshirt-amp', label: 'T-shirt officiel AMP', price_cents: 2000, has_sizes: true, active: true },
    ],
  });
  const [calcDraft, setCalcDraft] = useState({
    aid_reference_season: '2026-2027',
    passSportEur: '50',
    coupDePouceEur: '50',
    options: [
      { id: 'tshirt-amp', label: 'T-shirt officiel AMP', price_cents: 2000, has_sizes: true, active: true },
    ],
  });
  const [newOptionForm, setNewOptionForm] = useState({ label: '', priceEur: '15', has_sizes: false });
  const [savingCalcSettings, setSavingCalcSettings] = useState(false);

  // Spots & Carte (GPS quick-add + member proposal review)
  const [adminSpots, setAdminSpots] = useState([]);
  const [spotSearch, setSpotSearch] = useState('');
  const [newSpotForm, setNewSpotForm] = useState({
    name: '',
    category: 'spots',
    activities: '',
    description: '',
    lat: '43.6108',
    lng: '3.8767',
  });
  const [spotGeoLoading, setSpotGeoLoading] = useState(false);
  const [savingNewSpot, setSavingNewSpot] = useState(false);
  const [adminSpotPhotoFile, setAdminSpotPhotoFile] = useState(null);
  const [seasonDraft, setSeasonDraft] = useState('2026-2027');
  const [savingGroupId, setSavingGroupId] = useState(null);
  const [deletingGroupId, setDeletingGroupId] = useState(null);
  const [savingSettings, setSavingSettings] = useState(false);

  useEffect(() => {
    const raw = searchParams.get('tab');
    if (raw === 'account') {
      if (activeTab !== 'account') setActiveTab('account');
      return;
    }
    const resolved = resolveLegacyTab(raw);
    if (resolved.tab && allowedTabs.some((t) => t.id === resolved.tab)) {
      if (resolved.tab !== activeTab) {
        setActiveTab(resolved.tab);
      }
      if (resolved.tab === 'members' && resolved.sub) {
        setMembersSubTab(resolved.sub);
      }
      if (resolved.tab === 'finance' && resolved.sub) {
        setFinanceSubTab(resolved.sub);
      }
      return;
    }
    if (activeTab !== 'account' && !allowedTabs.some((t) => t.id === activeTab) && allowedTabs.length > 0) {
      setActiveTab(allowedTabs[0].id);
    }
  }, [allowedTabs, activeTab, searchParams]);

  useEffect(() => {
    if (!upcomingModalOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [upcomingModalOpen]);

  const loadTabData = useCallback(async (tabId) => {
    setLoading(true);
    try {
      if (tabId === 'overview') {
        const [statsRes, ordRes, prodRes, dosRes, calRes] = await Promise.all([
          api.get('/api/admin/stats'),
          hasRole('administrateur', 'president', 'secretaire', 'tresorier')
            ? api.get('/api/admin/orders').catch(() => ({ orders: [] }))
            : Promise.resolve({ orders: [] }),
          api.get('/api/shop/products').catch(() => ({ products: [] })),
          hasRole('administrateur', 'president', 'secretaire')
            ? api.get('/api/admin/dossiers').catch(() => ({ dossiers: [] }))
            : Promise.resolve({ dossiers: [] }),
          api.get('/api/admin/calendar').catch(() => ({ items: [] })),
        ]);
        setStats(statsRes);
        setOrders(ordRes?.orders || []);
        setProducts(prodRes?.products || []);
        setDossiers(dosRes?.dossiers || []);
        setCalendarItems(calRes?.items || []);
      } else if (tabId === 'finance') {
        const [cgRes, setRes, promoRes, evRes, memRes, prodRes] = await Promise.all([
          api.get('/api/admin/course-groups').catch(() => ({ course_groups: [] })),
          api.get('/api/admin/settings').catch(() => null),
          api.get('/api/admin/promos').catch(() => ({ promos: [] })),
          api.get('/api/events?all=1').catch(() => ({ events: [] })),
          api.get('/api/admin/members').catch(() => ({ members: [] })),
          api.get('/api/shop/products').catch(() => ({ products: [] })),
        ]);
        const groups = cgRes?.course_groups || [];
        setPricingGroups(groups);
        setCourseGroups(groups);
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
          setCalcDraft({
            aid_reference_season: setRes.settings.aid_reference_season || '2026-2027',
            passSportEur: String((Number(setRes.settings.pass_sport_amount_cents ?? 5000)) / 100),
            coupDePouceEur: String((Number(setRes.settings.coup_de_pouce_amount_cents ?? 5000)) / 100),
            options: Array.isArray(setRes.settings.calculator_options)
              ? setRes.settings.calculator_options
              : [{ id: 'tshirt-amp', label: 'T-shirt officiel AMP', price_cents: 2000, has_sizes: true, active: true }],
          });
        }
        setPromos(promoRes?.promos || []);
        if (evRes?.events) setEvents(evRes.events);
        if (memRes?.members) setMembers(memRes.members);
        if (prodRes?.products) setProducts(prodRes.products);
      } else if (tabId === 'campaigns') {
        const campRes = await api.get('/api/admin/campaigns').catch(() => ({ campaigns: [] }));
        const campList = campRes?.campaigns || [];
        setCampaigns(campList);
        if (campList.length > 0 && !selectedCampaignId) {
          const active = campList.find((c) => c.is_active) || campList[0];
          setSelectedCampaignId(active.id);
        }
      } else if (tabId === 'members') {
        const [res, ov, dosRes] = await Promise.all([
          api.get('/api/admin/members'),
          api.get('/api/public/overview').catch(() => ({ course_groups: [] })),
          hasRole('administrateur', 'president', 'secretaire')
            ? api.get('/api/admin/dossiers').catch(() => ({ dossiers: [] }))
            : Promise.resolve({ dossiers: [] }),
        ]);
        setMembers(res?.members || []);
        if (ov?.course_groups) setCourseGroups(ov.course_groups);
        setDossiers(dosRes?.dossiers || []);
      } else if (tabId === 'calendar') {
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
          api.get('/api/shop/products?all=1'),
          api.get('/api/admin/orders'),
        ]);
        setProducts(prodRes?.products || []);
        setOrders(ordRes?.orders || []);
      } else if (tabId === 'brevo') {
        const res = await api.get('/api/admin/email-logs');
        setEmailLogs(res?.logs || []);
      } else if (tabId === 'spots') {
        const res = await api.get('/api/spots/admin');
        setAdminSpots(res?.spots || []);
      } else if (tabId === 'trash') {
        const res = await api.get(`/api/admin/trash?include_restored=${trashShowRestored ? '1' : '0'}`);
        setTrashItems(res.items || []);
      }
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message || 'Erreur de chargement.' });
    } finally {
      setLoading(false);
    }
  }, [role]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    loadTabData(activeTab);
  }, [activeTab, loadTabData]);

  useRealtimeTopic(['events', 'event_registrations', 'planning'], () => {
    if (['calendar', 'overview'].includes(activeTab)) {
      loadTabData(activeTab);
    }
    if (calendarModalOpen && calendarModalTab === 'registrations' && calendarForm.id) {
      api
        .get(`/api/admin/events/${calendarForm.id}/registrations`)
        .then((res) => setEventRegistrations(res.registrations || []))
        .catch(() => {});
    }
  });

  useRealtimeTopic('spots', () => {
    if (['spots', 'overview'].includes(activeTab)) loadTabData(activeTab);
  });

  useRealtimeTopic(['members', 'memberships', 'minors'], () => {
    if (['members', 'overview', 'finance'].includes(activeTab)) loadTabData(activeTab);
  });

  useRealtimeTopic(['shop', 'orders'], () => {
    if (['shop', 'overview', 'finance'].includes(activeTab)) loadTabData(activeTab);
  });

  useRealtimeTopic('promos', () => {
    if (['promos', 'shop'].includes(activeTab)) loadTabData(activeTab);
  });

  useRealtimeTopic('content', () => {
    if (['content', 'calendar'].includes(activeTab)) loadTabData(activeTab);
  });

  const handleEmptyTrash = async () => {
    if (!window.confirm('Vider définitivement toute la corbeille ? Cette action est irréversible.')) {
      return;
    }
    setTrashBusyId('all');
    try {
      const res = await api.del('/api/admin/trash');
      setFeedback({ type: 'success', text: `Corbeille vidée (${res.count || 0} élément(s)).` });
      await loadTabData('trash');
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message });
    } finally {
      setTrashBusyId(null);
    }
  };

  const handleRestoreTrash = async (trashId) => {
    setTrashBusyId(trashId);
    try {
      const res = await api.post(`/api/admin/trash/${trashId}/restore`);
      setFeedback({ type: 'success', text: `Élément restauré : ${res.item?.title || ''}` });
      await loadTabData('trash');
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message || 'Impossible de restaurer cet élément.' });
    } finally {
      setTrashBusyId(null);
    }
  };

  const handlePurgeTrashItem = async (trashId) => {
    if (!window.confirm('Supprimer définitivement cet élément de la corbeille ?')) return;
    setTrashBusyId(trashId);
    try {
      await api.del(`/api/admin/trash/${trashId}`);
      setFeedback({ type: 'success', text: 'Élément supprimé définitivement.' });
      await loadTabData('trash');
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message });
    } finally {
      setTrashBusyId(null);
    }
  };

  // Handlers
  const handleAdminGeolocate = () => {
    if (!navigator.geolocation) {
      setFeedback({ type: 'danger', text: 'La géolocalisation n’est pas supportée par ce navigateur.' });
      return;
    }
    setSpotGeoLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setNewSpotForm((p) => ({
          ...p,
          lat: pos.coords.latitude.toFixed(6),
          lng: pos.coords.longitude.toFixed(6),
        }));
        setSpotGeoLoading(false);
      },
      () => {
        setFeedback({ type: 'danger', text: 'Impossible de récupérer la position GPS.' });
        setSpotGeoLoading(false);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleAdminCreateSpot = async (e) => {
    e.preventDefault();
    setSavingNewSpot(true);
    try {
      let imageUrl = null;
      if (adminSpotPhotoFile) {
        const fd = new FormData();
        fd.append('file', adminSpotPhotoFile);
        const upRes = await api.upload('/api/spots/upload', fd);
        imageUrl = upRes?.url || null;
      }
      await api.post('/api/spots', {
        name: newSpotForm.name,
        category: newSpotForm.category,
        activities: newSpotForm.activities,
        description: newSpotForm.description,
        image_url: imageUrl,
        lat: Number(newSpotForm.lat),
        lng: Number(newSpotForm.lng),
      });
      setFeedback({ type: 'success', text: 'Spot ajouté et publié immédiatement sur la carte.' });
      setNewSpotForm((p) => ({ ...p, name: '', activities: '', description: '' }));
      setAdminSpotPhotoFile(null);
      await loadTabData('spots');
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message });
    } finally {
      setSavingNewSpot(false);
    }
  };

  const handleReviewSpot = async (spotDbId, status) => {
    try {
      await api.put(`/api/spots/${spotDbId}/review`, { status });
      setFeedback({
        type: 'success',
        text: status === 'approved' ? 'Spot approuvé et publié sur la carte !' : 'Proposition refusée.',
      });
      await loadTabData('spots');
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message });
    }
  };

  const handleDeleteSpot = async (spotDbId) => {
    try {
      await api.del(`/api/spots/${spotDbId}`);
      setFeedback({ type: 'success', text: 'Spot supprimé de la carte.' });
      await loadTabData('spots');
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message });
    }
  };

  const handleSaveCalculatorSettings = async (e) => {
    e.preventDefault();
    setSavingCalcSettings(true);
    try {
      const res = await api.put('/api/admin/settings', {
        aid_reference_season: calcDraft.aid_reference_season.trim() || '2026-2027',
        pass_sport_amount_cents: Math.round((Number(calcDraft.passSportEur) || 0) * 100),
        coup_de_pouce_amount_cents: Math.round((Number(calcDraft.coupDePouceEur) || 0) * 100),
        calculator_options: calcDraft.options,
      });
      if (res?.settings) {
        setAdminSettings(res.settings);
      }
      setFeedback({ type: 'success', text: 'Paramètres du calculateur et options enregistrés.' });
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message });
    } finally {
      setSavingCalcSettings(false);
    }
  };

  const handleAddCalculatorOption = () => {
    const label = newOptionForm.label.trim();
    if (!label) return;
    const priceCents = Math.max(0, Math.round((Number(newOptionForm.priceEur) || 0) * 100));
    setCalcDraft((prev) => ({
      ...prev,
      options: [
        ...prev.options,
        {
          id: `opt-${Date.now().toString(36)}`,
          label,
          price_cents: priceCents,
          has_sizes: Boolean(newOptionForm.has_sizes),
          active: true,
        },
      ],
    }));
    setNewOptionForm({ label: '', priceEur: '15', has_sizes: false });
  };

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
      await loadTabData('finance');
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
      await loadTabData('finance');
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
      await loadTabData('finance');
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
      roles: Array.isArray(m.roles) && m.roles.length > 0 ? m.roles : [m.role || 'membre'],
      assigned_group_id: m.assigned_group_id ? String(m.assigned_group_id) : (m.primary_group_id ? String(m.primary_group_id) : ''),
      is_group_admin: false,
      team_title: m.team_title || '',
      team_pole: m.team_pole || '',
      team_bio: m.team_bio || '',
      parkour_since: m.parkour_since || '',
      show_in_team: m.show_in_team === undefined ? true : Boolean(m.show_in_team),
    });
    setAssignGroupId(m.primary_group_id ? String(m.primary_group_id) : (courseGroups[0] ? String(courseGroups[0].id) : ''));
    setAssignMinorId('');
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
        team_title: memberDraft.team_title,
        team_pole: memberDraft.team_pole,
        team_bio: memberDraft.team_bio,
        parkour_since: memberDraft.parkour_since,
        show_in_team: memberDraft.show_in_team,
      });
      const currentMember = members.find((m) => m.id === selectedMemberId);
      const currentRoles = (currentMember?.roles || [currentMember?.role || 'membre']).slice().sort().join(',');
      const nextRoles = (memberDraft.roles || [memberDraft.role || 'membre']).slice().sort().join(',');
      if (hasRole('administrateur') && currentMember && nextRoles !== currentRoles) {
        await api.put(`/api/admin/members/${selectedMemberId}/role`, {
          roles: memberDraft.roles?.length ? memberDraft.roles : [memberDraft.role || 'membre'],
        });
      }
      setFeedback({ type: 'success', text: 'Fiche membre enregistrée.' });
      await loadTabData('members');
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message || 'Erreur lors de la sauvegarde.' });
    } finally {
      setSavingMemberProfile(false);
    }
  };

  const handleDeleteMember = async (member) => {
    if (!member) return;
    if (!window.confirm(`Supprimer définitivement le compte de ${member.first_name} ${member.last_name} ? Cette action le retirera également de l'organigramme.`)) {
      return;
    }
    try {
      await api.del(`/api/admin/members/${member.id}`);
      setSelectedMemberId(null);
      setFeedback({ type: 'success', text: 'Compte membre supprimé.' });
      await loadTabData('members');
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message || 'Impossible de supprimer ce compte.' });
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
      if (memberQuickFilter === 'inactive' && m.active_memberships_count > 0) return false;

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
      await loadTabData('members');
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
      await loadTabData('members');
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message });
    }
  };

  const handleChangeDossierGroup = async (membershipId, groupId) => {
    if (!groupId) return;
    try {
      await api.put(`/api/admin/dossiers/${membershipId}/group`, {
        group_id: Number(groupId),
      });
      setFeedback({ type: 'success', text: 'Groupe du dossier mis à jour (dérogation admin).' });
      await loadTabData('members');
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message || 'Impossible de modifier le groupe.' });
    }
  };

  const handleCaptureHold = async (membershipId, action) => {
    try {
      await api.post(`/api/admin/memberships/${membershipId}/capture`, { action });
      setFeedback({
        type: 'success',
        text:
          action === 'capture_reduced'
            ? 'Aide validée et montant réduit prélevé sur l’empreinte bancaire.'
            : action === 'capture_full'
            ? 'Code refusé : plein tarif prélevé sur l’empreinte bancaire.'
            : 'Empreinte bancaire annulée sans débit.',
      });
      await loadTabData('members');
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message });
    }
  };

  const handleSendMemberEmail = async (memberId, type) => {
    if (!memberId || sendingMemberEmailType) return;
    setSendingMemberEmailType(type);
    try {
      const res = await api.post(`/api/admin/members/${memberId}/send-email`, { type });
      const label =
        type === 'welcome'
          ? 'Mail de bienvenue'
          : type === 'verify_email'
          ? 'Mail de confirmation d’adresse'
          : 'Relance dossier';
      setFeedback({
        type: 'success',
        text: `${label} envoyé à ${res.email}${res.status === 'dry_run' ? ' (mode dry-run)' : ''}.`,
      });
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message || 'Erreur lors de l’envoi du mail.' });
    } finally {
      setSendingMemberEmailType(null);
    }
  };

  const handleAssignMembership = async () => {
    if (!selectedMemberId || !assignGroupId || assigningMembership) return;
    setAssigningMembership(true);
    try {
      await api.post(`/api/admin/members/${selectedMemberId}/assign-membership`, {
        group_id: Number(assignGroupId),
        minor_id: assignMinorId ? Number(assignMinorId) : null,
      });
      setFeedback({ type: 'success', text: 'Adhésion active attribuée avec succès.' });
      await loadTabData('members');
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message || 'Impossible d’attribuer l’adhésion.' });
    } finally {
      setAssigningMembership(false);
    }
  };

  const handleRevokeMembership = async (memberId, membershipId) => {
    if (!memberId || !membershipId || assigningMembership) return;
    if (!window.confirm('Retirer cette adhésion active ? (Restaurable depuis la Corbeille)')) return;
    setAssigningMembership(true);
    try {
      await api.del(`/api/admin/members/${memberId}/memberships/${membershipId}`);
      setFeedback({ type: 'success', text: 'Adhésion retirée (déplacée dans la corbeille).' });
      await loadTabData('members');
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message || 'Impossible de retirer l’adhésion.' });
    } finally {
      setAssigningMembership(false);
    }
  };

  const handleBulkMemberAction = async (action, extra = {}) => {
    if (selectedMemberIds.length === 0 || bulkActionBusy) return;
    if (
      action === 'delete' &&
      !window.confirm(
        `Supprimer définitivement ${selectedMemberIds.length} compte(s) sélectionné(s) ? Cette action est irréversible.`
      )
    ) {
      return;
    }
    if (
      action === 'reset_password' &&
      !window.confirm(
        `Envoyer un lien de réinitialisation de mot de passe à ${selectedMemberIds.length} membre(s) ?`
      )
    ) {
      return;
    }
    setBulkActionBusy(true);
    try {
      const res = await api.post('/api/admin/members/bulk', {
        user_ids: selectedMemberIds,
        action,
        ...extra,
      });
      const skipMsg = res.skippedCount > 0 ? ` (${res.skippedCount} ignoré(s))` : '';
      setFeedback({
        type: 'success',
        text: `Action groupée effectuée sur ${res.affectedCount} membre(s)${skipMsg}.`,
      });
      if (action === 'delete') setSelectedMemberIds([]);
      await loadTabData('members');
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message || 'Erreur lors de l’action groupée.' });
    } finally {
      setBulkActionBusy(false);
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
      is_recurring: false,
      recurrence_frequency: 'weekly',
      recurrence_until: '',
      recurrence_count: 10,
      skip_holidays: true,
      holiday_zone: 'C',
      series_id: null,
      image_url: '/assets/official/activite-demo.webp',
      registrations_count: 0,
      present_count: 0,
      absent_count: 0,
      excused_count: 0,
    });
    setCalendarEditScope('single');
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
      series_id: item.series_id || null,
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
      image_url: item.image_url || '/assets/official/activite-demo.webp',
      registrations_count: Number(item.registrations_count || 0),
      present_count: Number(item.present_count || 0),
      absent_count: Number(item.absent_count || 0),
      excused_count: Number(item.excused_count || 0),
    });
    setCalendarEditScope('single');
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
        ...(calendarForm.event_type === 'cours' && !calendarForm.id && calendarForm.is_recurring
          ? {
              is_recurring: true,
              recurrence_frequency: calendarForm.recurrence_frequency || 'weekly',
              recurrence_until: calendarForm.recurrence_until || undefined,
              recurrence_count: Number(calendarForm.recurrence_count || 10),
              skip_holidays: Boolean(calendarForm.skip_holidays),
              holiday_zone: calendarForm.holiday_zone || 'C',
            }
          : {}),
      };

      if (calendarForm.id) {
        const res = await api.put(`/api/admin/calendar/${calendarForm.id}`, {
          ...payload,
          edit_scope: calendarForm.series_id ? calendarEditScope : 'single',
        });
        const updatedCount = res?.updatedCount || 1;
        setFeedback({
          type: 'success',
          text:
            updatedCount > 1
              ? `${updatedCount} créneaux de la série mis à jour.`
              : 'Événement mis à jour.',
        });
      } else {
        const res = await api.post('/api/admin/calendar', payload);
        const count = res?.createdCount || 1;
        const skippedCount = res?.skippedHolidaysCount || 0;
        setFeedback({
          type: 'success',
          text:
            count > 1
              ? `${count} séances de cours récurrentes créées${skippedCount > 0 ? ` (${skippedCount} date(s) de vacances ignorée(s))` : ''}.`
              : 'Événement créé au calendrier.',
        });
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
      const scope = calendarForm.series_id ? calendarEditScope : 'single';
      const res = await api.del(`/api/admin/calendar/${id}?scope=${encodeURIComponent(scope)}`);
      setCalendarModalOpen(false);
      setAttendanceModal(null);
      const deletedCount = res?.deletedCount || 1;
      setFeedback({
        type: 'success',
        text:
          deletedCount > 1
            ? `${deletedCount} créneaux déplacés dans la corbeille.`
            : 'Événement supprimé.',
      });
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
      if (res?.registration?.id) {
        setEventRegistrations((prev) =>
          prev.map((item) => (item.id === res.registration.id ? { ...item, ...res.registration } : item))
        );
      }
      toast.ok('Présence validée.');
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message });
    }
  };

  const handleToggleRegistrationCheckin = async (reg) => {
    if (!calendarForm.id || !reg?.id) return;
    const nextCheckedIn = !reg.checked_in_at;
    try {
      const res = await api.patch(`/api/events/${calendarForm.id}/registrations/${reg.id}/checkin`, {
        checked_in: nextCheckedIn,
      });
      if (res?.registration) {
        setEventRegistrations((prev) =>
          prev.map((item) => (item.id === reg.id ? { ...item, ...res.registration } : item))
        );
      }
      toast.ok(nextCheckedIn ? `Présence validée pour ${reg.participant_name}.` : `Pointage annulé pour ${reg.participant_name}.`);
    } catch (err) {
      toast.error(err?.message || 'Impossible de mettre à jour la présence.');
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
        gallery: productForm.gallery || [],
        price_cents: Math.round(Number(productForm.price_eur) * 100),
        variants: [
          {
            label: productForm.variant_label,
            stock: Number(productForm.variant_stock),
          },
        ],
      });
      setFeedback({ type: 'success', text: 'Produit ajouté au catalogue.' });
      setProductForm((p) => ({ ...p, name: '', description: '', image_url: '', gallery: [] }));
      setCreateProductModalOpen(false);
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
      gallery: Array.isArray(product.gallery)
        ? product.gallery
        : product.image_url
        ? [product.image_url]
        : [],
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
        gallery: editProductModal.gallery || [],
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
      const res = await api.del(`/api/admin/products/${productId}`);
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
        applicable_product_ids_json:
          promoForm.applicable_product_ids.length > 0 ? promoForm.applicable_product_ids : null,
        applicable_surfaces_json:
          promoForm.applicable_surfaces.length > 0 ? promoForm.applicable_surfaces : null,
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
        applicable_product_ids: [],
        applicable_surfaces: [],
        applicable_user_ids: [],
        valid_from: '',
        expires_at: '',
        active: true,
      }));
      await loadTabData('finance');
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message });
    }
  };

  const handleCreateManualMembership = async (e) => {
    e.preventDefault();
    if (!manualForm.user_id || !manualForm.group_id) {
      setFeedback({ type: 'danger', text: 'Veuillez sélectionner un membre et un groupe.' });
      return;
    }
    setCreatingManual(true);
    setManualResult(null);
    setCopiedCheckout(false);
    try {
      const res = await api.post('/api/admin/memberships/manual', {
        user_id: Number(manualForm.user_id),
        group_id: Number(manualForm.group_id),
        minor_id: manualForm.minor_id ? Number(manualForm.minor_id) : null,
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

  const handleTogglePromo = async (promo) => {
    try {
      await api.put(`/api/admin/promos/${promo.id}`, { active: !promo.active });
      await loadTabData('finance');
    } catch (err) {
      setFeedback({ type: 'danger', text: err.message });
    }
  };

  const handleDeletePromo = async (promoId) => {
    try {
      await api.del(`/api/admin/promos/${promoId}`);
      setFeedback({ type: 'success', text: 'Code promo supprimé.' });
      await loadTabData('finance');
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
    if (!rgpdTypes.length) {
      setFeedback({ type: 'warning', text: 'Sélectionnez au moins un type de pièce à purger.' });
      return;
    }
    const scope = rgpdSeason.trim() ? `pour la saison ${rgpdSeason.trim()}` : 'sur toutes les saisons';
    if (
      !window.confirm(
        `Confirmer la purge RGPD définitive (${rgpdTypes.join(', ')}) ${scope} ? Cette action est irréversible.`
      )
    ) {
      return;
    }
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
      activeTabTitle={activeTab === 'account' ? 'Mon compte & Paramètres' : undefined}
      userCardActive={activeTab === 'account'}
      onUserClick={() => {
        setActiveTab('account');
        setSearchParams({ tab: 'account' }, { replace: true });
        setFeedback({ type: '', text: '' });
      }}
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
          {hasRole('administrateur', 'president', 'tresorier') && (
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
            feedback.type === 'success'
              ? 'alert-success'
              : feedback.type === 'warning'
              ? 'alert-warning'
              : 'alert-danger'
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
          ['pending_docs', 'pending_payment'].includes(d.status)
        );
        const todayIso = toLocalIso(new Date());
        const upcomingAgenda = calendarItems
          .filter((item) => String(item.end_date || item.start_date || '') >= todayIso)
          .map((item) => {
            const meta = getCalendarTypeMeta(item.event_type);
            return {
              id: `cal-${item.id}`,
              kind: meta.label,
              title: item.title,
              date: item.start_date,
              time: item.start_time || '',
              place: item.location || '',
              badge:
                item.registration_mode === 'ticket' && item.price_member_cents > 0
                  ? formatEuros(item.price_member_cents)
                  : item.group_name || 'Calendrier',
              badgeCls: item.event_type === 'cours' ? 'badge-accent-light' : 'badge-neutral-light',
            };
          })
          .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')))
          .slice(0, 6);

  const authorizedHoldsCount = dossiers.filter((d) => d.capture_status === 'authorized').length;

  return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            {authorizedHoldsCount > 0 && allowedTabs.some((t) => t.id === 'members') && (
              <div className="alert alert-warning flex-between" style={{ gap: 12, flexWrap: 'wrap' }}>
                <div className="flex-row" style={{ gap: 10 }}>
                  <ShieldAlert size={18} style={{ flexShrink: 0 }} />
                  <span>
                    <strong>{authorizedHoldsCount} empreinte(s) bancaire(s) Stripe</strong> en attente de capture (validité max 7 jours).
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('members');
                    setMembersSubTab('dossiers');
                    setSearchParams({ tab: 'members' }, { replace: true });
                  }}
                  className="btn btn-sm btn-primary"
                >
                  <span>Examiner et capturer</span>
                </button>
              </div>
            )}

            {/* Top Executive KPI Strip (4 cartes cliquables) */}
            <div className="workspace-kpi-grid">
              <button
                type="button"
                className="workspace-kpi"
                onClick={() => {
                  if (allowedTabs.some((t) => t.id === 'members')) {
                    setActiveTab('members');
                    setMembersSubTab('directory');
                    setSearchParams({ tab: 'members' }, { replace: true });
                  }
                }}
              >
                <div className="workspace-kpi__head">
                  <span>Adhérents actifs</span>
                  <Users size={16} className="text-accent" />
                </div>
                <div className="workspace-kpi__value">{stats.active_memberships}</div>
                <div className="workspace-kpi__sub">{stats.total_users} compte(s) inscrit(s)</div>
              </button>

              <button
                type="button"
                className="workspace-kpi"
                onClick={() => {
                  if (allowedTabs.some((t) => t.id === 'finance')) {
                    setActiveTab('finance');
                    setSearchParams({ tab: 'finance' }, { replace: true });
                  }
                }}
              >
                <div className="workspace-kpi__head">
                  <span>Recettes totales</span>
                  <BarChart3 size={16} className="text-accent" />
                </div>
                <div className="workspace-kpi__value" style={{ color: 'var(--accent)' }}>
                  {formatEuros(stats.revenue?.total_cents)}
                </div>
                <div className="workspace-kpi__sub">Saison {stats.settings?.current_season}</div>
              </button>

              <button
                type="button"
                className="workspace-kpi"
                onClick={() => {
                  if (allowedTabs.some((t) => t.id === 'members')) {
                    setActiveTab('members');
                    setMembersSubTab('dossiers');
                    setSearchParams({ tab: 'members' }, { replace: true });
                  }
                }}
              >
                <div className="workspace-kpi__head">
                  <span>À traiter (Dossiers / Cmd)</span>
                  <FileCheck2
                    size={16}
                    style={{
                      color: stats.pending_dossiers + actionableOrders.length > 0 ? '#D97706' : '#059669',
                    }}
                  />
                </div>
                <div
                  className="workspace-kpi__value"
                  style={{
                    color: stats.pending_dossiers + actionableOrders.length > 0 ? '#D97706' : '#059669',
                  }}
                >
                  {stats.pending_dossiers + actionableOrders.length}
                </div>
                <div className="workspace-kpi__sub">
                  {stats.pending_dossiers} dossier(s) · {actionableOrders.length} commande(s)
                </div>
              </button>

              <button
                type="button"
                className="workspace-kpi"
                onClick={() => {
                  if (allowedTabs.some((t) => t.id === 'calendar')) {
                    setActiveTab('calendar');
                    setSearchParams({ tab: 'calendar' }, { replace: true });
                  }
                }}
              >
                <div className="workspace-kpi__head">
                  <span>Prochains RDV</span>
                  <Calendar size={16} className="text-accent" />
                </div>
                <div className="workspace-kpi__value">
                  {stats.upcoming_sessions_count + stats.active_events_count}
                </div>
                <div className="workspace-kpi__sub">
                  {stats.upcoming_sessions_count} séance(s) · {stats.active_events_count} événement(s)
                </div>
              </button>
            </div>

            {/* Balanced 2-Column Daily Operations Grid */}
            <div className="grid grid-2" style={{ gap: 18, alignItems: 'stretch' }}>
              {/* Col 1: Actions du jour (Dossiers + Commandes + Stocks) */}
              <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div className="flex-between" style={{ gap: 10, flexWrap: 'wrap' }}>
                  <div>
                    <h2 className="display-md" style={{ fontSize: '1.12rem' }}>
                      Actions du jour
                    </h2>
                    <p className="text-muted-light" style={{ margin: '2px 0 0', fontSize: '0.82rem' }}>
                      Dossiers à valider, commandes boutique et alertes stock.
                    </p>
                  </div>
                  <div className="flex-row" style={{ gap: 8 }}>
                    {allowedTabs.some((t) => t.id === 'members') && hasRole('administrateur', 'president', 'secretaire') && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('members');
                          setMembersSubTab('dossiers');
                          setSearchParams({ tab: 'members' }, { replace: true });
                        }}
                        className="btn btn-dark btn-sm"
                      >
                        <FileCheck2 size={14} />
                        <span>Dossiers ({stats.pending_dossiers})</span>
                      </button>
                    )}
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
                    {hasRole('administrateur', 'president', 'secretaire', 'tresorier') && (
                      <button
                        type="button"
                        onClick={() => {
                          if (dossiers.length === 0) {
                            loadTabData('members');
                          }
                          const defaultSeason =
                            campaigns.find((c) => c.is_active)?.season || dossierSeasons[0] || 'all';
                          setExportFilters((prev) => ({
                            ...prev,
                            season: prev.season === 'all' && defaultSeason !== 'all' ? defaultSeason : prev.season,
                          }));
                          setExportModalOpen(true);
                        }}
                        className="btn btn-sm btn-primary"
                      >
                        <Download size={14} />
                        <span>Exporter des adhérents</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Dossiers à contrôler */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div className="font-mono text-muted-light" style={{ fontSize: '0.72rem', fontWeight: 700 }}>
                    DOSSIERS EN ATTENTE
                  </div>
                  {pendingDossiersList.length === 0 ? (
                    <div className="alert alert-success" style={{ margin: 0, padding: '8px 12px' }}>
                      <CheckCircle2 size={15} />
                      <span style={{ fontSize: '0.84rem' }}>Aucun dossier en attente de validation.</span>
                    </div>
                  ) : (
                    pendingDossiersList.slice(0, 3).map((d) => (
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
                          <strong style={{ fontSize: '0.86rem' }}>
                            {d.minor_first_name
                              ? `${d.minor_first_name} ${d.minor_last_name} (Mineur)`
                              : `${d.user_first_name} ${d.user_last_name}`}
                          </strong>
                          <div className="text-muted-light font-mono" style={{ fontSize: '0.74rem' }}>
                            {d.group_name} · {d.status}
                          </div>
                        </div>
                        {allowedTabs.some((t) => t.id === 'members') && hasRole('administrateur', 'president', 'secretaire') && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedDossierId(d.id);
                              setActiveTab('members');
                              setMembersSubTab('dossiers');
                              setSearchParams({ tab: 'members' }, { replace: true });
                            }}
                            className="btn btn-outline-light btn-sm"
                          >
                            Examiner
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>

                {/* Commandes boutique */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, borderTop: '1px solid var(--border-light)', paddingTop: 12 }}>
                  <div className="font-mono text-muted-light" style={{ fontSize: '0.72rem', fontWeight: 700 }}>
                    COMMANDES BOUTIQUE
                  </div>
                  {actionableOrders.length === 0 ? (
                    <div className="alert alert-success" style={{ margin: 0, padding: '8px 12px' }}>
                      <CheckCircle2 size={15} />
                      <span style={{ fontSize: '0.84rem' }}>Aucune commande en attente de préparation ou retrait.</span>
                    </div>
                  ) : (
                    actionableOrders.slice(0, 3).map((o) => (
                      <div
                        key={o.id}
                        style={{
                          padding: '8px 12px',
                          borderRadius: 'var(--radius)',
                          border: '1px solid var(--border-light)',
                          backgroundColor: 'var(--bg-offwhite)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10,
                        }}
                      >
                        <div>
                          <div className="font-mono" style={{ fontSize: '0.82rem', fontWeight: 700 }}>
                            #{o.id} · {o.user_first_name} {o.user_last_name} ({formatEuros(o.final_cents)})
                          </div>
                          <div className="text-muted-light" style={{ fontSize: '0.76rem' }}>
                            {o.status === 'paid' ? 'Payée (à préparer)' : 'Prête au retrait'}
                          </div>
                        </div>
                        {o.status === 'paid' ? (
                          <button type="button" onClick={() => handleOrderStatus(o.id, 'ready_pickup')} className="btn btn-primary btn-sm">
                            Prêt retrait
                          </button>
                        ) : (
                          <button type="button" onClick={() => handleOrderStatus(o.id, 'picked_up')} className="btn btn-dark btn-sm">
                            Retiré
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>

                {lowStockAlerts.length > 0 && (
                  <div style={{ borderTop: '1px solid var(--border-light)', paddingTop: 12 }}>
                    <div className="font-mono text-muted-light mb-2" style={{ fontSize: '0.72rem', fontWeight: 700 }}>
                      ALERTES STOCK FAIBLE (&le; 5)
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {lowStockAlerts.slice(0, 6).map((item) => (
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

              {/* Col 2: Agenda & Prochains RDV unifiés */}
              <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="flex-between" style={{ gap: 10 }}>
                  <div>
                    <h2 className="display-md" style={{ fontSize: '1.12rem' }}>
                      Agenda &amp; Prochains RDV
                    </h2>
                    <p className="text-muted-light" style={{ margin: '2px 0 0', fontSize: '0.82rem' }}>
                      Prochains cours, sorties et événements programmés.
                    </p>
                  </div>
                  {allowedTabs.some((t) => t.id === 'calendar') && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('calendar')}
                      className="btn btn-primary btn-sm"
                    >
                      <Calendar size={14} />
                      <span>Ouvrir le calendrier</span>
                    </button>
                  )}
                </div>

                {upcomingAgenda.length === 0 ? (
                  <p className="text-muted-light" style={{ fontSize: '0.86rem', margin: 0 }}>
                    Aucun rendez-vous programmé prochainement.
                  </p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {upcomingAgenda.map((item) => (
                      <div
                        key={item.id}
                        className="flex-between"
                        style={{
                          padding: '10px 12px',
                          borderRadius: 'var(--radius)',
                          border: '1px solid var(--border-light)',
                          backgroundColor: 'var(--bg-offwhite)',
                          gap: 10,
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <strong style={{ fontSize: '0.88rem' }}>{item.title}</strong>
                          <div className="text-muted-light font-mono" style={{ fontSize: '0.75rem', marginTop: 2 }}>
                            {item.date} {item.time ? `· ${item.time}` : ''} {item.place ? `· ${item.place}` : ''}
                          </div>
                        </div>
                        <span className={`badge ${item.badgeCls}`} style={{ flexShrink: 0 }}>
                          {item.badge}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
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

            {hasRole('administrateur', 'president', 'secretaire') && (
              <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="flex-between" style={{ gap: 12, flexWrap: 'wrap' }}>
                  <div>
                    <h3 className="display-md" style={{ fontSize: '1.1rem', margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                      <Smartphone size={18} />
                      <span>Connecter à l’application mobile</span>
                    </h3>
                    <p className="text-muted-light" style={{ fontSize: '0.88rem', margin: '4px 0 0' }}>
                      Générez un QR code éphémère (valable 5 minutes) à scanner depuis l’écran de connexion de l’application mobile V2.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={pairingLoading}
                    onClick={handleGeneratePairingCode}
                  >
                    <QrCode size={15} />
                    <span>
                      {pairingLoading
                        ? 'Génération...'
                        : pairingPayload
                        ? 'Régénérer le QR code'
                        : 'Connecter à l’application mobile'}
                    </span>
                  </button>
                </div>

                {pairingError && (
                  <div className="text-danger" style={{ fontSize: '0.88rem' }}>
                    {pairingError}
                  </div>
                )}

                {pairingPayload && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 20,
                      flexWrap: 'wrap',
                      padding: 16,
                      borderRadius: 12,
                      backgroundColor: 'var(--bg-surface, #f8f9fa)',
                      border: '1px solid var(--border-subtle, #e2e8f0)',
                    }}
                  >
                    <div
                      style={{
                        backgroundColor: '#fff',
                        padding: 12,
                        borderRadius: 10,
                        border: '1px solid #e2e8f0',
                        opacity: pairingSecondsLeft > 0 ? 1 : 0.35,
                      }}
                    >
                      <QRCodeSVG value={JSON.stringify(pairingPayload)} size={196} level="M" />
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 220 }}>
                      <div className="font-mono" style={{ fontSize: '0.82rem', fontWeight: 600 }}>
                        {pairingPayload.clubName}
                      </div>
                      <div className="text-muted-light font-mono" style={{ fontSize: '0.78rem' }}>
                        URL : {pairingPayload.platformUrl}
                      </div>
                      <div
                        className="font-mono"
                        style={{
                          fontSize: '0.95rem',
                          fontWeight: 700,
                          color: pairingSecondsLeft > 0 ? 'var(--accent, #ea580c)' : 'var(--danger, #dc2626)',
                        }}
                      >
                        {pairingSecondsLeft > 0
                          ? `Expire dans ${String(Math.floor(pairingSecondsLeft / 60)).padStart(2, '0')}:${String(
                              pairingSecondsLeft % 60
                            ).padStart(2, '0')}`
                          : 'QR code expiré - cliquez sur « Régénérer le QR code »'}
                      </div>
                    </div>
                  </div>
                )}

                {syncConnections.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 4 }}>
                    <div className="font-mono text-muted-light" style={{ fontSize: '0.75rem' }}>
                      APPLICATIONS CONNECTÉES ({syncConnections.length})
                    </div>
                    {syncConnections.map((conn) => (
                      <div
                        key={conn.id}
                        className="flex-between"
                        style={{
                          gap: 12,
                          padding: '10px 12px',
                          borderRadius: 8,
                          border: '1px solid var(--border-subtle, #e2e8f0)',
                          flexWrap: 'wrap',
                        }}
                      >
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                          <strong className="font-mono" style={{ fontSize: '0.84rem' }}>
                            {conn.connector_id}
                          </strong>
                          <span className="text-muted-light font-mono" style={{ fontSize: '0.75rem' }}>
                            {conn.webhook_url}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="btn btn-sm btn-ghost"
                          disabled={revokingSyncId === conn.id}
                          onClick={() => handleRevokeSyncConnection(conn.id)}
                        >
                          <Trash2 size={14} />
                          <span>{revokingSyncId === conn.id ? 'Révocation...' : 'Déconnecter'}</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })()}

      {/* TAB: PRICING & SETTINGS */}
      {activeTab === 'finance' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div className="flex-between" style={{ flexWrap: 'wrap', gap: 12 }}>
            <div>
              <h2 className="display-md" style={{ fontSize: '1.22rem' }}>
                Finances, Tarifs &amp; Aides
              </h2>
              <p className="text-muted-light" style={{ margin: '2px 0 0', fontSize: '0.86rem' }}>
                Cotisations par groupe, codes promo / Pass’Sport, frais Stripe et export comptable.
              </p>
            </div>
            <div className="flex-row" style={{ gap: 8, flexWrap: 'wrap' }}>
              {[
                { id: 'groups', label: `1. Cotisations & Groupes (${pricingGroups.length})` },
                { id: 'aids', label: '2. Aides & Pass’Sport' },
                { id: 'promos', label: `3. Codes Promo (${promos.length})` },
                { id: 'stripe', label: '4. Stripe & Exports' },
              ].map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setFinanceSubTab(st.id)}
                  className={`btn btn-sm ${financeSubTab === st.id ? 'btn-dark' : 'btn-outline-light'}`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>

          {financeSubTab === 'groups' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              {hasRole('administrateur', 'president', 'tresorier') && (
                <div className="card card-offwhite flex-between" style={{ flexWrap: 'wrap', gap: 12, padding: '14px 18px' }}>
                  <div>
                    <strong style={{ fontSize: '0.96rem' }}>Saison Active</strong>
                    <div className="text-muted-light" style={{ fontSize: '0.8rem' }}>
                      Saison affichée pour les inscriptions et adhésions.
                    </div>
                  </div>
                  <form onSubmit={handleSaveSeason} className="flex-row" style={{ gap: 10 }}>
                    <input
                      className="input font-mono"
                      style={{ maxWidth: 160 }}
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
              )}

              {/* Create New Course Group */}
              <form onSubmit={handleCreateCourseGroup} className="card card-offwhite">
                <h3 className="display-md mb-2" style={{ fontSize: '1.05rem' }}>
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
                <div className="flex-row mt-2" style={{ gap: 10, alignItems: 'flex-end' }}>
                  <label className="field" style={{ flex: 1 }}>
                    <span className="field-label">Description publique</span>
                    <input
                      className="input"
                      placeholder="Créneaux, objectifs, public visé..."
                      value={newGroupForm.description}
                      onChange={(e) => setNewGroupForm((p) => ({ ...p, description: e.target.value }))}
                    />
                  </label>
                  <button type="submit" disabled={creatingGroup} className="btn btn-primary btn-sm">
                    <Plus size={14} />
                    <span>{creatingGroup ? 'Création...' : 'Créer la formule'}</span>
                  </button>
                </div>
              </form>

              <div className="grid grid-2" style={{ gap: 16 }}>
                {pricingGroups.map((g) => {
                  const draft = groupDrafts[g.id] || {
                    name: g.name,
                    age_category: g.age_category || 'all',
                    level: g.level || 'tous',
                    priceEuros: ((Number(g.annual_price_cents) || 0) / 100).toFixed(2),
                    description: g.description || '',
                  };

                  return (
                    <div key={g.id} className="card" style={{ padding: 16 }}>
                      <div className="flex-between mb-2">
                        <span className="badge badge-accent-light font-mono">
                          {draft.age_category} / {draft.level}
                        </span>
                        <span className="font-mono text-muted-light" style={{ fontSize: '0.78rem' }}>
                          ID #{g.id} ({g.slug})
                        </span>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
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
                          {hasRole('administrateur', 'president', 'tresorier') && (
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
            </div>
          )}

          {financeSubTab === 'promos' && (
            <div className="grid split-admin-grid" style={{ gap: 24, alignItems: 'start' }}>
              <form
                onSubmit={handleCreatePromo}
                className="card card-offwhite"
                style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
              >
                <h3 className="display-md" style={{ fontSize: '1.1rem' }}>
                  Nouveau code promo / Pass’Sport
                </h3>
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
                <details style={{ border: '1px solid var(--border-light)', borderRadius: 'var(--radius)', padding: '8px 12px', backgroundColor: 'var(--bg-white)' }}>
                  <summary style={{ cursor: 'pointer', fontWeight: 600, fontSize: '0.84rem' }}>
                    Ciblage avancé (optionnel : surfaces, groupes, produits, membres)
                  </summary>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 10 }}>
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
                <div className="field">
                  <span className="field-label">Surfaces autorisées (laisser vide = toutes les surfaces)</span>
                  <div className="flex-row" style={{ gap: 12, flexWrap: 'wrap', padding: '6px 0' }}>
                    {[
                      { id: 'membership', label: 'Adhésions' },
                      { id: 'event', label: 'Stages & Événements' },
                      { id: 'shop', label: 'Boutique' },
                    ].map((surf) => {
                      const checked = promoForm.applicable_surfaces.includes(surf.id);
                      return (
                        <label key={surf.id} className="flex-row" style={{ gap: 6, fontSize: '0.84rem', cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setPromoForm((p) => ({
                                ...p,
                                applicable_surfaces: checked
                                  ? p.applicable_surfaces.filter((s) => s !== surf.id)
                                  : [...p.applicable_surfaces, surf.id],
                              }))
                            }
                          />
                          <span>{surf.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
                {products.length > 0 && (
                  <div className="field">
                    <span className="field-label">Produits boutique ciblés (optionnel)</span>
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
                      {products.map((prod) => {
                        const checked = promoForm.applicable_product_ids.includes(prod.id);
                        return (
                          <label key={prod.id} className="flex-row" style={{ gap: 6, fontSize: '0.8rem', cursor: 'pointer' }}>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setPromoForm((p) => ({
                                  ...p,
                                  applicable_product_ids: checked
                                    ? p.applicable_product_ids.filter((id) => id !== prod.id)
                                    : [...p.applicable_product_ids, prod.id],
                                }))
                              }
                            />
                            <span>{prod.name}</span>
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
                  </div>
                </details>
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
                    {promos.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="text-muted-light" style={{ textAlign: 'center', padding: 20 }}>
                          Aucun code promo configuré.
                        </td>
                      </tr>
                    ) : (
                      promos.map((pr) => (
                        <tr key={pr.id}>
                          <td className="font-mono">
                            <strong>{pr.code}</strong>
                            {Array.isArray(pr.applicable_surfaces) && pr.applicable_surfaces.length > 0 && (
                              <div className="flex-row" style={{ gap: 4, marginTop: 4, flexWrap: 'wrap' }}>
                                {pr.applicable_surfaces.map((s) => (
                                  <span key={s} className="badge badge-neutral-light" style={{ fontSize: '0.68rem', padding: '1px 6px' }}>
                                    {s === 'membership' ? 'Adhésion' : s === 'event' ? 'Stage' : 'Boutique'}
                                  </span>
                                ))}
                              </div>
                            )}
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
                            {pr.current_uses ?? 0} / {pr.max_uses ?? '∞'}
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
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {financeSubTab === 'stripe' && (
            <div className="grid grid-2" style={{ gap: 20 }}>
              <div className="card card-offwhite">
                <h3 className="display-md mb-2" style={{ fontSize: '1.12rem' }}>
                  Frais Stripe
                </h3>
                <p className="text-muted-light" style={{ fontSize: '0.9rem' }}>
                  Statut actuel :{' '}
                  <strong>
                    {adminSettings.stripe_pass_fees
                      ? 'Répercutés sur les payeurs (+1,5 % + 0,25 €)'
                      : 'Absorbés par l’association'}
                  </strong>
                </p>
                {hasRole('administrateur', 'president', 'tresorier') ? (
                  <button type="button" onClick={handleToggleStripeFees} className="btn btn-dark btn-sm mt-2">
                    {adminSettings.stripe_pass_fees
                      ? 'Absorber les frais Stripe'
                      : 'Répercuter les frais Stripe'}
                  </button>
                ) : (
                  <span className="badge badge-neutral-light mt-2">Réservé Super Admin / Trésorière</span>
                )}
              </div>

              <div className="card card-offwhite">
                <h3 className="display-md mb-2" style={{ fontSize: '1.12rem' }}>
                  Export Comptable CSV
                </h3>
                <p className="text-muted-light" style={{ fontSize: '0.9rem' }}>
                  Télécharge le grand livre des paiements (adhésions, boutique, événements).
                </p>
                {hasRole('administrateur', 'president', 'tresorier') ? (
                  <a href="/api/admin/finance/export" className="btn btn-primary btn-sm mt-2">
                    <Download size={14} />
                    <span>Exporter le CSV comptable</span>
                  </a>
                ) : (
                  <span className="badge badge-neutral-light mt-2">Réservé Super Admin / Trésorière</span>
                )}
              </div>
            </div>
          )}

          {financeSubTab === 'aids' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {/* Calculateur, Aides & Options (T-shirt, etc.) */}
              <div className="card card-offwhite">
                <h3 className="display-md mb-1" style={{ fontSize: '1.15rem' }}>
                  Calculateur, Aides &amp; Options d’adhésion
                </h3>
                <p className="text-muted-light mb-3" style={{ fontSize: '0.88rem' }}>
                  Actualisez les montants de référence Pass’Sport et Coup de Pouce Jeune, et gérez
                  les options (T-shirt AMP ou toute nouvelle option) répercutées sur le calculateur
                  public et l’inscription.
                </p>

                <form onSubmit={handleSaveCalculatorSettings} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  <div className="grid grid-3" style={{ gap: 12 }}>
                    <label className="field">
                      <span className="field-label">Saison de référence</span>
                      <input
                        className="input font-mono"
                        value={calcDraft.aid_reference_season}
                        onChange={(e) => setCalcDraft((p) => ({ ...p, aid_reference_season: e.target.value }))}
                      />
                    </label>
                    <label className="field">
                      <span className="field-label">Montant Pass’Sport (€)</span>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        className="input font-mono"
                        value={calcDraft.passSportEur}
                        onChange={(e) => setCalcDraft((p) => ({ ...p, passSportEur: e.target.value }))}
                      />
                    </label>
                    <label className="field">
                      <span className="field-label">Montant Coup de Pouce Jeune (€)</span>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        className="input font-mono"
                        value={calcDraft.coupDePouceEur}
                        onChange={(e) => setCalcDraft((p) => ({ ...p, coupDePouceEur: e.target.value }))}
                      />
                    </label>
                  </div>

                  <div>
                    <div className="field-label mb-1">Options configurées (T-shirt, équipement...)</div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {calcDraft.options.map((opt, idx) => (
                        <div
                          key={opt.id}
                          className="card card-light"
                          style={{ padding: '10px 12px', display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}
                        >
                          <input
                            className="input"
                            style={{ flex: '1 1 200px', padding: '6px 10px' }}
                            value={opt.label}
                            onChange={(e) =>
                              setCalcDraft((p) => ({
                                ...p,
                                options: p.options.map((o, i) => (i === idx ? { ...o, label: e.target.value } : o)),
                              }))
                            }
                          />
                          <div className="flex-row" style={{ gap: 8, alignItems: 'center' }}>
                            <input
                              type="number"
                              min="0"
                              step="0.5"
                              className="input font-mono"
                              style={{ width: 90, padding: '6px 10px' }}
                              value={(Number(opt.price_cents) || 0) / 100}
                              onChange={(e) =>
                                setCalcDraft((p) => ({
                                  ...p,
                                  options: p.options.map((o, i) =>
                                    i === idx ? { ...o, price_cents: Math.round((Number(e.target.value) || 0) * 100) } : o
                                  ),
                                }))
                              }
                            />
                            <span className="font-mono text-muted-light">€</span>
                            <label className="flex-row" style={{ gap: 5, fontSize: '0.82rem', cursor: 'pointer' }}>
                              <input
                                type="checkbox"
                                checked={Boolean(opt.has_sizes)}
                                onChange={(e) =>
                                  setCalcDraft((p) => ({
                                    ...p,
                                    options: p.options.map((o, i) => (i === idx ? { ...o, has_sizes: e.target.checked } : o)),
                                  }))
                                }
                              />
                              <span>Tailles</span>
                            </label>
                            <button
                              type="button"
                              className="btn btn-sm btn-outline-light"
                              style={{ color: '#DC2626' }}
                              onClick={() =>
                                setCalcDraft((p) => ({
                                  ...p,
                                  options: p.options.filter((_, i) => i !== idx),
                                }))
                              }
                            >
                              Supprimer
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="card card-light mt-2" style={{ padding: '10px 12px', display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                      <input
                        className="input"
                        style={{ flex: '1 1 200px', padding: '6px 10px' }}
                        placeholder="Nouvelle option (ex: Gourde Inox AMP)"
                        value={newOptionForm.label}
                        onChange={(e) => setNewOptionForm((p) => ({ ...p, label: e.target.value }))}
                      />
                      <input
                        type="number"
                        min="0"
                        step="0.5"
                        className="input font-mono"
                        style={{ width: 90, padding: '6px 10px' }}
                        value={newOptionForm.priceEur}
                        onChange={(e) => setNewOptionForm((p) => ({ ...p, priceEur: e.target.value }))}
                      />
                      <label className="flex-row" style={{ gap: 5, fontSize: '0.82rem', cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={newOptionForm.has_sizes}
                          onChange={(e) => setNewOptionForm((p) => ({ ...p, has_sizes: e.target.checked }))}
                        />
                        <span>Tailles</span>
                      </label>
                      <button type="button" onClick={handleAddCalculatorOption} className="btn btn-sm btn-outline-light">
                        + Ajouter l’option
                      </button>
                    </div>
                  </div>

                  <div>
                    <button type="submit" disabled={savingCalcSettings} className="btn btn-primary btn-sm">
                      {savingCalcSettings ? 'Enregistrement...' : 'Enregistrer le calculateur et les options'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB: CAMPAGNES & SAISONS */}
      {activeTab === 'campaigns' && (() => {
        const selCamp =
          campaigns.find((c) => c.id === selectedCampaignId) || campaigns[0] || null;
        const stats = selCamp?.stats || {};
        const gc = stats.gender_counts || {};
        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div className="flex-between" style={{ flexWrap: 'wrap', gap: 10 }}>
              <div>
                <h2 className="display-md" style={{ fontSize: '1.22rem', margin: 0 }}>
                  Campagnes d’adhésion par saison scolaire
                </h2>
                <p className="text-muted-light" style={{ margin: '2px 0 0', fontSize: '0.86rem' }}>
                  Ouvrez/fermez les inscriptions par période et suivez l’historique saison par saison.
                </p>
              </div>
              <div className="flex-row" style={{ gap: 6, flexWrap: 'wrap' }}>
                {campaigns.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedCampaignId(c.id)}
                    className={`btn btn-sm ${selCamp?.id === c.id ? 'btn-dark' : 'btn-outline-light'}`}
                  >
                    <span>{c.season}</span>
                    {c.is_active && (
                      <span className="badge badge-accent-light" style={{ marginLeft: 6, padding: '1px 6px', fontSize: '0.68rem' }}>
                        Active
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>

            {selCamp && (
              <>
                <div className="grid grid-4" style={{ gap: 14 }}>
                  <div className="card card-offwhite">
                    <div className="font-mono text-muted-light" style={{ fontSize: '0.72rem' }}>
                      ADHÉRENTS ({selCamp.season})
                    </div>
                    <div className="font-mono text-accent-light mt-1" style={{ fontSize: '1.8rem', fontWeight: 700 }}>
                      {stats.active_count || 0}
                    </div>
                    <div className="text-muted-light" style={{ fontSize: '0.8rem' }}>
                      actif(s) · {stats.pending_count || 0} en attente
                    </div>
                  </div>

                  <div className="card card-offwhite">
                    <div className="font-mono text-muted-light" style={{ fontSize: '0.72rem' }}>
                      RÉPARTITION H / F
                    </div>
                    <div className="font-mono mt-1" style={{ fontSize: '1.25rem', fontWeight: 700 }}>
                      {gc.homme || 0} H / {gc.femme || 0} F
                    </div>
                    <div className="text-muted-light" style={{ fontSize: '0.8rem' }}>
                      {(gc.autre || 0) + (gc.non_renseigne || 0)} autre / N.R.
                    </div>
                  </div>

                  <div className="card card-offwhite">
                    <div className="font-mono text-muted-light" style={{ fontSize: '0.72rem' }}>
                      MONTANTS COLLECTÉS
                    </div>
                    <div className="font-mono mt-1" style={{ fontSize: '1.65rem', fontWeight: 700, color: '#059669' }}>
                      {((Number(stats.collected_cents) || 0) / 100).toFixed(2)} €
                    </div>
                    <div className="text-muted-light" style={{ fontSize: '0.8rem' }}>
                      dont {((Number(stats.aid_cents) || 0) / 100).toFixed(2)} € de réductions/aides
                    </div>
                  </div>

                  <div className="card card-offwhite">
                    <div className="font-mono text-muted-light" style={{ fontSize: '0.72rem' }}>
                      STATUT INSCRIPTIONS
                    </div>
                    <div className="flex-between mt-1" style={{ gap: 8, flexWrap: 'wrap' }}>
                      <span
                        className={`badge ${
                          selCamp.is_open_now
                            ? 'badge-success'
                            : selCamp.status === 'closed'
                            ? 'badge-danger'
                            : 'badge-warning'
                        }`}
                      >
                        {selCamp.is_open_now
                          ? 'Ouverte'
                          : selCamp.status === 'closed'
                          ? 'Fermée'
                          : 'Programmée / Brouillon'}
                      </span>
                      <button
                        type="button"
                        disabled={campaignBusy}
                        onClick={async () => {
                          const nextStatus = selCamp.status === 'open' ? 'closed' : 'open';
                          setCampaignBusy(true);
                          try {
                            await api.put(`/api/admin/campaigns/${selCamp.id}`, { status: nextStatus });
                            setFeedback({
                              type: 'success',
                              text:
                                nextStatus === 'closed'
                                  ? `Campagne ${selCamp.season} fermée : les nouvelles adhésions sont bloquées.`
                                  : `Campagne ${selCamp.season} ouverte aux adhésions.`,
                            });
                            await loadTabData('campaigns');
                          } catch (err) {
                            setFeedback({ type: 'danger', text: err.message });
                          } finally {
                            setCampaignBusy(false);
                          }
                        }}
                        className={`btn btn-sm ${selCamp.status === 'open' ? 'btn-outline-light' : 'btn-primary'}`}
                        style={selCamp.status === 'open' ? { color: 'var(--status-danger)' } : undefined}
                      >
                        {selCamp.status === 'open' ? 'Fermer les adhésions' : 'Ouvrir les adhésions'}
                      </button>
                    </div>
                    <div className="text-muted-light font-mono mt-1" style={{ fontSize: '0.76rem' }}>
                      {selCamp.opens_at || '-'} → {selCamp.closes_at || '-'}
                    </div>
                  </div>
                </div>

                <div className="grid grid-2" style={{ gap: 18, alignItems: 'start' }}>
                  <form
                    className="card card-offwhite"
                    style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setCampaignBusy(true);
                      try {
                        const fd = new FormData(e.currentTarget);
                        await api.put(`/api/admin/campaigns/${selCamp.id}`, {
                          label: String(fd.get('label') || selCamp.label),
                          status: String(fd.get('status') || selCamp.status),
                          opens_at: String(fd.get('opens_at') || '') || null,
                          closes_at: String(fd.get('closes_at') || '') || null,
                          is_active: fd.get('is_active') === 'on',
                        });
                        setFeedback({ type: 'success', text: `Campagne ${selCamp.season} mise à jour.` });
                        await loadTabData('campaigns');
                      } catch (err) {
                        setFeedback({ type: 'danger', text: err.message });
                      } finally {
                        setCampaignBusy(false);
                      }
                    }}
                    key={selCamp.id}
                  >
                    <h3 className="display-md" style={{ fontSize: '1.08rem', margin: 0 }}>
                      Paramètres de la campagne {selCamp.season}
                    </h3>
                    <div className="grid grid-2" style={{ gap: 10 }}>
                      <label className="field">
                        <span className="field-label">Libellé</span>
                        <input name="label" className="input" defaultValue={selCamp.label} required />
                      </label>
                      <label className="field">
                        <span className="field-label">Statut</span>
                        <select name="status" className="select" defaultValue={selCamp.status}>
                          <option value="open">Ouverte</option>
                          <option value="closed">Fermée</option>
                          <option value="draft">Brouillon</option>
                        </select>
                      </label>
                    </div>
                    <div className="grid grid-2" style={{ gap: 10 }}>
                      <label className="field">
                        <span className="field-label">Date d’ouverture</span>
                        <input name="opens_at" type="date" className="input font-mono" defaultValue={selCamp.opens_at || ''} />
                      </label>
                      <label className="field">
                        <span className="field-label">Date de fermeture</span>
                        <input name="closes_at" type="date" className="input font-mono" defaultValue={selCamp.closes_at || ''} />
                      </label>
                    </div>
                    <label className="flex-row" style={{ gap: 8, cursor: 'pointer' }}>
                      <input name="is_active" type="checkbox" defaultChecked={selCamp.is_active} />
                      <span>Définir comme saison active par défaut sur le site</span>
                    </label>
                    <div className="flex-row" style={{ gap: 8, flexWrap: 'wrap' }}>
                      <button type="submit" disabled={campaignBusy} className="btn btn-primary btn-sm">
                        <Save size={14} />
                        <span>Enregistrer la campagne</span>
                      </button>
                      {!selCamp.is_active && Number(selCamp.stats?.total_count || 0) === 0 && (
                        <button
                          type="button"
                          disabled={campaignBusy}
                          onClick={async () => {
                            if (!window.confirm(`Supprimer la campagne ${selCamp.season} ?`)) return;
                            setCampaignBusy(true);
                            try {
                              await api.del(`/api/admin/campaigns/${selCamp.id}`);
                              setFeedback({ type: 'success', text: `Campagne ${selCamp.season} supprimée.` });
                              setSelectedCampaignId(null);
                              await loadTabData('campaigns');
                            } catch (err) {
                              setFeedback({ type: 'danger', text: err.message });
                            } finally {
                              setCampaignBusy(false);
                            }
                          }}
                          className="btn btn-outline-light btn-sm"
                        >
                          <Trash2 size={14} />
                          <span>Supprimer</span>
                        </button>
                      )}
                    </div>
                  </form>

                  <form
                    className="card card-offwhite"
                    style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setCampaignBusy(true);
                      try {
                        const res = await api.post('/api/admin/campaigns', newCampaignForm);
                        setNewCampaignForm({
                          season: '',
                          label: '',
                          opens_at: '',
                          closes_at: '',
                          status: 'draft',
                          is_active: false,
                        });
                        setFeedback({ type: 'success', text: `Campagne ${res.campaign.season} créée.` });
                        await loadTabData('campaigns');
                        setSelectedCampaignId(res.campaign.id);
                      } catch (err) {
                        setFeedback({ type: 'danger', text: err.message });
                      } finally {
                        setCampaignBusy(false);
                      }
                    }}
                  >
                    <h3 className="display-md" style={{ fontSize: '1.08rem', margin: 0 }}>
                      Créer une nouvelle saison scolaire
                    </h3>
                    <div className="grid grid-2" style={{ gap: 10 }}>
                      <label className="field">
                        <span className="field-label">Saison (ex: 2027-2028)</span>
                        <input
                          className="input font-mono"
                          required
                          placeholder="2027-2028"
                          value={newCampaignForm.season}
                          onChange={(e) => setNewCampaignForm((p) => ({ ...p, season: e.target.value }))}
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">Statut initial</span>
                        <select
                          className="select"
                          value={newCampaignForm.status}
                          onChange={(e) => setNewCampaignForm((p) => ({ ...p, status: e.target.value }))}
                        >
                          <option value="draft">Brouillon</option>
                          <option value="open">Ouverte</option>
                          <option value="closed">Fermée</option>
                        </select>
                      </label>
                    </div>
                    <label className="field">
                      <span className="field-label">Libellé affiché (optionnel)</span>
                      <input
                        className="input"
                        placeholder="Saison 2027-2028"
                        value={newCampaignForm.label}
                        onChange={(e) => setNewCampaignForm((p) => ({ ...p, label: e.target.value }))}
                      />
                    </label>
                    <div className="grid grid-2" style={{ gap: 10 }}>
                      <label className="field">
                        <span className="field-label">Ouverture</span>
                        <input
                          type="date"
                          className="input font-mono"
                          value={newCampaignForm.opens_at}
                          onChange={(e) => setNewCampaignForm((p) => ({ ...p, opens_at: e.target.value }))}
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">Fermeture</span>
                        <input
                          type="date"
                          className="input font-mono"
                          value={newCampaignForm.closes_at}
                          onChange={(e) => setNewCampaignForm((p) => ({ ...p, closes_at: e.target.value }))}
                        />
                      </label>
                    </div>
                    <label className="flex-row" style={{ gap: 8, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={newCampaignForm.is_active}
                        onChange={(e) => setNewCampaignForm((p) => ({ ...p, is_active: e.target.checked }))}
                      />
                      <span>Activer immédiatement cette saison</span>
                    </label>
                    <button type="submit" disabled={campaignBusy} className="btn btn-dark btn-sm" style={{ alignSelf: 'flex-start' }}>
                      <Plus size={14} />
                      <span>Créer la campagne</span>
                    </button>
                  </form>
                </div>
              </>
            )}
          </div>
        );
      })()}

          {/* TAB: MEMBERS & ROLES (Cazalia-inspired Directory + Modal Member Sheet) */}
          {/* TAB: ADHERENTS & DOSSIERS */}
          {activeTab === 'members' && (() => {
            const DOSSIER_STATUS_LABELS = {
              active: 'Actif',
              pending_docs: 'Pièces à valider',
              pending_payment: 'Attente paiement',
              draft: 'Brouillon',
              rejected: 'Refusé',
            };
            const DOSSIER_DOC_TYPE_LABELS = {
              reglement: 'Règlement intérieur',
              rc: 'Responsabilité Civile',
              photo: 'Photo d’identité',
              medical: 'Certificat médical / Santé',
              pass_sport: 'Justificatif Pass’Sport / Aide',
            };
            const DOSSIER_DOC_STATUS_LABELS = {
              approved: 'Validée',
              pending: 'En attente',
              rejected: 'Refusée',
            };
            const dossierSeasons = Array.from(
              new Set(dossiers.map((d) => d.season).filter(Boolean))
            )
              .sort()
              .reverse();
            const seasonDossiers = dossierSeasonFilter
              ? dossiers.filter((d) => d.season === dossierSeasonFilter)
              : dossiers;
            const pendingDocsCount = seasonDossiers.filter((d) => d.status === 'pending_docs').length;
            const filteredDossiers = dossierFilter
              ? seasonDossiers.filter((d) => d.status === dossierFilter)
              : seasonDossiers;
            const activeDossier =
              filteredDossiers.find((d) => d.id === selectedDossierId) || filteredDossiers[0] || null;

            return (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                <div className="flex-between" style={{ flexWrap: 'wrap', gap: 12 }}>
                  <div className="flex-row" style={{ gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={() => setMembersSubTab('directory')}
                      className={`btn btn-sm ${membersSubTab === 'directory' ? 'btn-dark' : 'btn-outline-light'}`}
                    >
                      <Users size={14} />
                      <span>Annuaire Membres ({members.length})</span>
                    </button>
                    {hasRole('administrateur', 'president', 'secretaire') && (
                      <button
                        type="button"
                        onClick={() => {
                          setMembersSubTab('dossiers');
                          if (dossiers.length === 0) {
                            loadTabData('members');
                          }
                        }}
                        className={`btn btn-sm ${membersSubTab === 'dossiers' ? 'btn-dark' : 'btn-outline-light'}`}
                      >
                        <FileCheck2 size={14} />
                        <span>File de validation Dossiers</span>
                        {pendingDocsCount > 0 && (
                          <span
                            className="badge badge-warning font-mono"
                            style={{ marginLeft: 4, padding: '1px 6px', fontSize: '0.72rem' }}
                          >
                            {pendingDocsCount}
                          </span>
                        )}
                      </button>
                    )}
                    {hasRole('administrateur', 'president', 'secretaire', 'tresorier') && (
                      <button
                        type="button"
                        onClick={() => {
                          if (dossiers.length === 0) {
                            loadTabData('members');
                          }
                          const defaultSeason =
                            campaigns.find((c) => c.is_active)?.season || dossierSeasons[0] || 'all';
                          setExportFilters((prev) => ({
                            ...prev,
                            season: prev.season === 'all' && defaultSeason !== 'all' ? defaultSeason : prev.season,
                          }));
                          setExportModalOpen(true);
                        }}
                        className="btn btn-sm btn-primary"
                      >
                        <Download size={14} />
                        <span>Exporter des adhérents</span>
                      </button>
                    )}
                  </div>
                </div>

                {membersSubTab === 'directory' && (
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
                            user_id: '',
                            group_id: '',
                            minor_id: '',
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
                      onClick={() => setMemberQuickFilter('inactive')}
                      className="card card-offwhite"
                      style={{
                        textAlign: 'left',
                        cursor: 'pointer',
                        borderColor: memberQuickFilter === 'inactive' ? 'var(--accent)' : undefined,
                      }}
                    >
                      <div className="text-muted-light" style={{ fontSize: '0.78rem', fontWeight: 600 }}>
                        Sans adhésion active
                      </div>
                      <div className="display-md" style={{ fontSize: '1.45rem', marginTop: 2 }}>
                        {members.filter((m) => m.active_memberships_count === 0).length}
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

                  {hasRole('administrateur', 'president', 'secretaire') && selectedMemberIds.length > 0 && (
                    <div
                      className="card card-offwhite"
                      style={{
                        padding: '12px 16px',
                        borderColor: 'var(--accent)',
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                      }}
                    >
                      <div className="flex-row" style={{ gap: 8 }}>
                        <span className="badge badge-accent-light font-mono">
                          {selectedMemberIds.length} sélectionné(s)
                        </span>
                        <button
                          type="button"
                          onClick={() => setSelectedMemberIds([])}
                          className="btn btn-sm btn-ghost"
                        >
                          Désélectionner
                        </button>
                      </div>

                      <div className="flex-row" style={{ gap: 8, flexWrap: 'wrap' }}>
                        <div className="flex-row" style={{ gap: 4 }}>
                          <select
                            className="select"
                            style={{ padding: '5px 8px', width: 'auto' }}
                            value={bulkGroupId}
                            onChange={(e) => setBulkGroupId(e.target.value)}
                          >
                            <option value="">Sans groupe</option>
                            {courseGroups.map((g) => (
                              <option key={g.id} value={String(g.id)}>
                                {g.name}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={bulkActionBusy}
                            onClick={() =>
                              handleBulkMemberAction('change_group', {
                                group_id: bulkGroupId ? Number(bulkGroupId) : null,
                              })
                            }
                            className="btn btn-sm btn-outline-light"
                          >
                            Changer groupe
                          </button>
                        </div>

                        <div className="flex-row" style={{ gap: 4 }}>
                          <select
                            className="select"
                            style={{ padding: '5px 8px', width: 'auto' }}
                            value={bulkEmailType}
                            onChange={(e) => setBulkEmailType(e.target.value)}
                          >
                            <option value="welcome">Mail de bienvenue</option>
                            <option value="verify_email">Confirmation e-mail</option>
                            <option value="dossier_reminder">Relance dossier</option>
                          </select>
                          <button
                            type="button"
                            disabled={bulkActionBusy}
                            onClick={() =>
                              handleBulkMemberAction('send_email', { email_type: bulkEmailType })
                            }
                            className="btn btn-sm btn-outline-light"
                          >
                            Envoyer mail
                          </button>
                        </div>

                        <button
                          type="button"
                          disabled={bulkActionBusy}
                          onClick={() => handleBulkMemberAction('reset_password')}
                          className="btn btn-sm btn-outline-light"
                        >
                          Reset MDP
                        </button>

                        {hasRole('administrateur') && (
                          <>
                            <div className="flex-row" style={{ gap: 4 }}>
                              <select
                                className="select"
                                style={{ padding: '5px 8px', width: 'auto' }}
                                value={bulkRole}
                                onChange={(e) => setBulkRole(e.target.value)}
                              >
                                {ROLES_LIST.map((r) => (
                                  <option key={r} value={r}>
                                    {r}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                disabled={bulkActionBusy}
                                onClick={() =>
                                  handleBulkMemberAction('change_role', { role: bulkRole })
                                }
                                className="btn btn-sm btn-outline-light"
                              >
                                Changer rôle
                              </button>
                            </div>

                            <button
                              type="button"
                              disabled={bulkActionBusy}
                              onClick={() => handleBulkMemberAction('delete')}
                              className="btn btn-sm btn-outline-light"
                              style={{ color: 'var(--status-danger)' }}
                            >
                              <Trash2 size={14} />
                              <span>Supprimer</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Tableau annuaire */}
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr>
                          {hasRole('administrateur', 'president', 'secretaire') && (
                            <th style={{ width: 38 }}>
                              <input
                                type="checkbox"
                                aria-label="Tout sélectionner"
                                checked={
                                  filteredSortedMembers.length > 0 &&
                                  filteredSortedMembers.every((m) => selectedMemberIds.includes(m.id))
                                }
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setSelectedMemberIds(filteredSortedMembers.map((m) => m.id));
                                  } else {
                                    setSelectedMemberIds([]);
                                  }
                                }}
                              />
                            </th>
                          )}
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
                            {hasRole('administrateur', 'president', 'secretaire') && (
                              <td onClick={(e) => e.stopPropagation()}>
                                <input
                                  type="checkbox"
                                  aria-label={`Sélectionner ${m.first_name} ${m.last_name}`}
                                  checked={selectedMemberIds.includes(m.id)}
                                  onChange={(e) => {
                                    setSelectedMemberIds((prev) =>
                                      e.target.checked
                                        ? [...new Set([...prev, m.id])]
                                        : prev.filter((id) => id !== m.id)
                                    );
                                  }}
                                />
                              </td>
                            )}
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
                                <span className="badge badge-accent-light">{m.primary_group_name}</span>
                              ) : (
                                <span className="text-muted-light" style={{ fontSize: '0.82rem' }}>
                                  Non attribué
                                </span>
                              )}
                            </td>
                            <td onClick={(e) => e.stopPropagation()}>
                              {hasRole('administrateur') ? (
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
                            <td colSpan={hasRole('administrateur', 'president', 'secretaire') ? 7 : 6} style={{ textAlign: 'center', padding: 24 }} className="text-muted-light">
                              Aucun membre ne correspond à ces critères.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>

              {/* ══════════ FICHE MEMBRE EN SUPERPOSITION ══════════ */}
              {selectedMember &&
                createPortal(
                  <div
                    className="modal-backdrop"
                    onClick={() => setSelectedMemberId(null)}
                    role="presentation"
                  >
                    <div
                      className="modal-card modal-card--wide"
                      style={{
                        maxWidth: 820,
                        maxHeight: '90vh',
                        overflowY: 'auto',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 14,
                      }}
                      onClick={(e) => e.stopPropagation()}
                      role="dialog"
                      aria-modal="true"
                      aria-label={`Fiche de ${selectedMember.first_name} ${selectedMember.last_name}`}
                    >
                      <div className="modal-card__head" style={{ marginBottom: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
                          <div
                            style={{
                              width: 48,
                              height: 48,
                              borderRadius: 14,
                              background: 'linear-gradient(135deg, var(--bg-navy), var(--accent-hover))',
                              color: '#fff',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontFamily: 'var(--font-display)',
                              fontWeight: 700,
                              fontSize: '1.1rem',
                              flexShrink: 0,
                            }}
                          >
                            {`${(selectedMember.first_name || '')[0] || ''}${(selectedMember.last_name || '')[0] || ''}`.toUpperCase() || 'MP'}
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <h2 className="display-md" style={{ margin: 0, fontSize: '1.2rem' }}>
                                {selectedMember.first_name} {selectedMember.last_name}
                              </h2>
                              <span className="badge badge-accent-light font-mono">{selectedMember.role}</span>
                              {selectedMember.totp_enabled && (
                                <span className="badge badge-neutral-light">2FA</span>
                              )}
                              {selectedMember.email_verified ? (
                                <span className="badge badge-success">E-mail vérifié</span>
                              ) : (
                                <span className="badge badge-warning">E-mail non vérifié</span>
                              )}
                            </div>
                            <div className="text-muted-light" style={{ fontSize: '0.82rem', marginTop: 2 }}>
                              {selectedMember.email}
                              {selectedMember.phone ? ` · ${selectedMember.phone}` : ''}
                              {selectedMember.age !== null && selectedMember.age !== undefined
                                ? ` · ${selectedMember.age} ans`
                                : ''}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-light"
                          onClick={() => setSelectedMemberId(null)}
                          aria-label="Fermer la fiche membre"
                        >
                          <X size={16} />
                        </button>
                      </div>

                      <div className="grid grid-4" style={{ gap: 10 }}>
                        <div className="card card-offwhite" style={{ padding: '10px 12px' }}>
                          <div className="text-muted-light" style={{ fontSize: '0.74rem' }}>Groupe adhésion</div>
                          <strong style={{ fontSize: '0.9rem' }}>
                            {selectedMember.primary_group_name || 'Aucun'}
                          </strong>
                        </div>
                        <div className="card card-offwhite" style={{ padding: '10px 12px' }}>
                          <div className="text-muted-light" style={{ fontSize: '0.74rem' }}>Rôle</div>
                          <strong className="font-mono" style={{ fontSize: '0.9rem' }}>{selectedMember.role}</strong>
                        </div>
                        <div className="card card-offwhite" style={{ padding: '10px 12px' }}>
                          <div className="text-muted-light" style={{ fontSize: '0.74rem' }}>Adhésions actives</div>
                          <strong className="font-mono" style={{ fontSize: '0.9rem' }}>
                            {selectedMember.active_memberships_count} / {selectedMember.total_memberships_count}
                          </strong>
                        </div>
                        <div className="card card-offwhite" style={{ padding: '10px 12px' }}>
                          <div className="text-muted-light" style={{ fontSize: '0.74rem' }}>Mineurs rattachés</div>
                          <strong className="font-mono" style={{ fontSize: '0.9rem' }}>
                            {selectedMember.minors_count}
                          </strong>
                        </div>
                      </div>

                    {hasRole('administrateur', 'president', 'secretaire') && (
                      <div
                        className="card card-offwhite"
                        style={{ padding: '10px 12px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}
                      >
                        <div className="flex-row" style={{ gap: 6 }}>
                          <Mail size={14} className="text-muted-light" />
                          <span style={{ fontSize: '0.82rem', fontWeight: 600 }}>Actions e-mail :</span>
                        </div>
                        <div className="flex-row" style={{ gap: 6, flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            disabled={Boolean(sendingMemberEmailType)}
                            onClick={() => handleSendMemberEmail(selectedMember.id, 'welcome')}
                            className="btn btn-sm btn-outline-light"
                          >
                            <Mail size={13} />
                            <span>
                              {sendingMemberEmailType === 'welcome' ? 'Envoi...' : 'Renvoyer bienvenue'}
                            </span>
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(sendingMemberEmailType)}
                            onClick={() => handleSendMemberEmail(selectedMember.id, 'verify_email')}
                            className="btn btn-sm btn-outline-light"
                          >
                            <CheckCircle2 size={13} />
                            <span>
                              {sendingMemberEmailType === 'verify_email'
                                ? 'Envoi...'
                                : 'Renvoyer confirmation e-mail'}
                            </span>
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(sendingMemberEmailType)}
                            onClick={() => handleSendMemberEmail(selectedMember.id, 'dossier_reminder')}
                            className="btn btn-sm btn-outline-light"
                          >
                            <Send size={13} />
                            <span>
                              {sendingMemberEmailType === 'dossier_reminder'
                                ? 'Envoi...'
                                : 'Relance dossier'}
                            </span>
                          </button>
                        </div>
                      </div>
                    )}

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
                        <div className="field">
                          <span className="field-label">Rôles sur la plateforme</span>
                          <div className="flex-row" style={{ gap: 8, flexWrap: 'wrap', paddingTop: 4 }}>
                            {ROLES_LIST.map((r) => {
                              const currentRoles = memberDraft.roles || [memberDraft.role || 'membre'];
                              const checked = currentRoles.includes(r);
                              return (
                                <label
                                  key={r}
                                  className="badge badge-neutral-light"
                                  style={{ cursor: hasRole('administrateur') ? 'pointer' : 'not-allowed', display: 'inline-flex', alignItems: 'center', gap: 5, padding: '5px 9px' }}
                                >
                                  <input
                                    type="checkbox"
                                    disabled={!hasRole('administrateur')}
                                    checked={checked}
                                    onChange={(e) => {
                                      const next = e.target.checked
                                        ? [...currentRoles.filter((x) => x !== 'membre' && x !== r), r]
                                        : currentRoles.filter((x) => x !== r);
                                      const finalRoles = next.length > 0 ? next : ['membre'];
                                      setMemberDraft((p) => ({
                                        ...p,
                                        role: finalRoles[0],
                                        roles: finalRoles,
                                      }));
                                    }}
                                  />
                                  <span>{r}</span>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      </div>

                      <div className="card card-light" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
                        <div className="field-label" style={{ marginBottom: 0 }}>
                          Attribuer une adhésion active manuellement (saison en cours)
                        </div>
                        <div className="flex-row" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                          <label className="field" style={{ flex: '1 1 200px' }}>
                            <span className="field-label">Groupe d’adhésion</span>
                            <select
                              className="select"
                              value={assignGroupId}
                              onChange={(e) => setAssignGroupId(e.target.value)}
                            >
                              <option value="">Choisir un groupe...</option>
                              {courseGroups.map((g) => (
                                <option key={g.id} value={String(g.id)}>
                                  {g.name}
                                </option>
                              ))}
                            </select>
                          </label>
                          {(selectedMember.minors || []).length > 0 && (
                            <label className="field" style={{ flex: '1 1 180px' }}>
                              <span className="field-label">Pratiquant</span>
                              <select
                                className="select"
                                value={assignMinorId}
                                onChange={(e) => setAssignMinorId(e.target.value)}
                              >
                                <option value="">Le membre ({selectedMember.first_name})</option>
                                {selectedMember.minors.map((mi) => (
                                  <option key={mi.id} value={String(mi.id)}>
                                    {mi.first_name} {mi.last_name} (Mineur)
                                  </option>
                                ))}
                              </select>
                            </label>
                          )}
                          <button
                            type="button"
                            disabled={!assignGroupId || assigningMembership}
                            onClick={handleAssignMembership}
                            className="btn btn-sm btn-primary"
                          >
                            <UserCheck size={14} />
                            <span>
                              {assigningMembership ? 'Attribution...' : 'Attribuer / Activer adhésion'}
                            </span>
                          </button>
                          {(() => {
                            const targetMinor = assignMinorId ? Number(assignMinorId) : null;
                            const activeMs = (selectedMember.memberships || []).find(
                              (ms) =>
                                ms.status === 'active' &&
                                (targetMinor ? Number(ms.minor_id) === targetMinor : !ms.minor_id)
                            );
                            if (!activeMs) return null;
                            return (
                              <button
                                type="button"
                                disabled={assigningMembership}
                                onClick={() => handleRevokeMembership(selectedMember.id, activeMs.id)}
                                className="btn btn-sm btn-outline-light"
                                style={{ color: 'var(--status-danger)' }}
                              >
                                <Trash2 size={13} />
                                <span>Retirer l’adhésion</span>
                              </button>
                            );
                          })()}
                        </div>
                      </div>

                      <div className="card card-light" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
                        <div className="field-label" style={{ marginBottom: 0 }}>
                          Organigramme de l’association
                        </div>
                        <div className="grid grid-2" style={{ gap: 14, alignItems: 'center' }}>
                          <label className="field">
                            <span className="field-label">Structure / Pôle</span>
                            <select
                              className="select"
                              value={memberDraft.team_pole}
                              onChange={(e) => setMemberDraft((p) => ({ ...p, team_pole: e.target.value }))}
                            >
                              <option value="">Auto (selon le rôle)</option>
                              <option value="Bureau">Bureau</option>
                              <option value="Encadrement">Encadrement</option>
                              <option value="Stagiaires">Stagiaires</option>
                            </select>
                          </label>
                          <label className="field">
                            <span className="field-label">Titre affiché (optionnel)</span>
                            <input
                              className="input"
                              placeholder="Ex: Président & Encadrant, Stagiaire BPJEPS..."
                              value={memberDraft.team_title}
                              onChange={(e) => setMemberDraft((p) => ({ ...p, team_title: e.target.value }))}
                            />
                          </label>
                        </div>
                        <div className="grid grid-2" style={{ gap: 14, alignItems: 'center' }}>
                          <label className="field">
                            <span className="field-label">Pratique du parkour (optionnel)</span>
                            <input
                              className="input"
                              placeholder="Ex: Pratique le parkour depuis 2016 (10 ans)"
                              value={memberDraft.parkour_since}
                              onChange={(e) => setMemberDraft((p) => ({ ...p, parkour_since: e.target.value }))}
                            />
                          </label>
                          <label
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 10,
                              cursor: 'pointer',
                              paddingTop: 18,
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={memberDraft.show_in_team}
                              onChange={(e) =>
                                setMemberDraft((p) => ({ ...p, show_in_team: e.target.checked }))
                              }
                            />
                            <span>
                              <strong>Afficher dans l’organigramme</strong>
                            </span>
                          </label>
                        </div>
                        <label className="field">
                          <span className="field-label">Présentation (affichée au clic sur la fiche)</span>
                          <textarea
                            className="input"
                            rows={3}
                            placeholder="Courte bio, spécialités, rôle dans l'association..."
                            value={memberDraft.team_bio}
                            onChange={(e) => setMemberDraft((p) => ({ ...p, team_bio: e.target.value }))}
                          />
                        </label>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                        {hasRole('administrateur') && selectedMember?.id !== user?.id ? (
                          <button
                            type="button"
                            onClick={() => handleDeleteMember(selectedMember)}
                            className="btn btn-ghost"
                            style={{ color: '#DC2626' }}
                          >
                            <Trash2 size={15} />
                            <span>Supprimer ce compte</span>
                          </button>
                        ) : <span />}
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
                            <div className="flex-row" style={{ gap: 8 }}>
                              <span className={`badge ${ms.status === 'active' ? 'badge-success' : 'badge-neutral-light'}`}>
                                {ms.status}
                              </span>
                              {ms.status === 'active' && (
                                <button
                                  type="button"
                                  disabled={assigningMembership}
                                  onClick={() => handleRevokeMembership(selectedMember.id, ms.id)}
                                  className="btn btn-sm btn-outline-light"
                                  style={{ color: 'var(--status-danger)' }}
                                  title="Retirer cette adhésion"
                                >
                                  <Trash2 size={13} />
                                  <span>Retirer</span>
                                </button>
                              )}
                            </div>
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
                          <div key={mi.id} className="card card-light" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
                            <div className="flex-between">
                              <div>
                                <strong>{mi.first_name} {mi.last_name}</strong>
                                <div className="text-muted-light" style={{ fontSize: '0.8rem' }}>
                                  Né(e) le {mi.birth_date || '-'}
                                  {mi.parent_relationship ? ` • Lien parent : ${mi.parent_relationship}` : ''}
                                </div>
                              </div>
                              {mi.age !== null && mi.age !== undefined && (
                                <span className="badge badge-accent-light font-mono">{mi.age} ans</span>
                              )}
                            </div>
                            <div className="text-muted-light" style={{ fontSize: '0.82rem', borderTop: '1px solid var(--border-light)', paddingTop: 6 }}>
                              <strong>Urgence :</strong>{' '}
                              {mi.emergency_contact_name || mi.emergency_contact_phone
                                ? `${mi.emergency_contact_name || 'Contact'} (${mi.emergency_contact_phone || 'sans tél'})`
                                : 'Non renseigné'}{' '}
                              • <strong>Parent :</strong> {selectedMember.phone || selectedMember.email || '-'}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                  </div>
                </div>,
                document.body
              )}
                  </div>
                )}

                {membersSubTab === 'dossiers' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <div className="flex-between" style={{ flexWrap: 'wrap', gap: 10 }}>
                      <div className="flex-row" style={{ flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                        {[
                          { id: '', label: `Tous (${seasonDossiers.length})` },
                          { id: 'pending_docs', label: `À valider (${pendingDocsCount})` },
                          { id: 'pending_payment', label: 'Attente paiement' },
                          { id: 'active', label: 'Actifs' },
                          { id: 'rejected', label: 'Refusés' },
                        ].map((st) => (
                          <button
                            key={st.id || 'all'}
                            type="button"
                            onClick={() => setDossierFilter(st.id)}
                            className={`btn btn-sm ${dossierFilter === st.id ? 'btn-dark' : 'btn-outline-light'}`}
                          >
                            {st.label}
                          </button>
                        ))}
                        {dossierSeasons.length > 0 && (
                          <select
                            className="select"
                            style={{ width: 'auto', minWidth: 150, padding: '5px 10px', fontSize: '0.82rem' }}
                            value={dossierSeasonFilter}
                            onChange={(e) => setDossierSeasonFilter(e.target.value)}
                            aria-label="Filtrer par saison"
                          >
                            <option value="">Toutes saisons</option>
                            {dossierSeasons.map((s) => (
                              <option key={s} value={s}>
                                Saison {s}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => loadTabData('members')}
                        className="btn btn-sm btn-outline-light"
                      >
                        <RefreshCw size={13} />
                        <span>Actualiser</span>
                      </button>
                    </div>

                    {filteredDossiers.length === 0 ? (
                      <div className="card card-offwhite">Aucun dossier correspondant.</div>
                    ) : (
                      <div className="grid split-admin-grid" style={{ gap: 16, alignItems: 'start' }}>
                        {/* Left column: filterable dossier list */}
                        <div
                          className="card card-offwhite"
                          style={{
                            padding: 10,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 8,
                            maxHeight: '72vh',
                            overflowY: 'auto',
                          }}
                        >
                          {filteredDossiers.map((d) => {
                            const isSelected = activeDossier?.id === d.id;
                            const docsCount = (d.documents || []).length;
                            const pendingPieces = (d.documents || []).filter((doc) => doc.status === 'pending').length;
                            return (
                              <button
                                key={d.id}
                                type="button"
                                onClick={() => setSelectedDossierId(d.id)}
                                className="card card-light"
                                style={{
                                  padding: '10px 12px',
                                  textAlign: 'left',
                                  cursor: 'pointer',
                                  borderColor: isSelected ? 'var(--accent)' : 'var(--border-light)',
                                  boxShadow: isSelected ? '0 0 0 1px var(--accent)' : 'none',
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: 4,
                                }}
                              >
                                <div className="flex-between" style={{ gap: 6 }}>
                                  <span className="font-mono text-muted-light" style={{ fontSize: '0.74rem' }}>
                                    #{d.id}
                                  </span>
                                  <span
                                    className={`badge font-mono ${
                                      d.status === 'active'
                                        ? 'badge-success'
                                        : d.status === 'rejected'
                                        ? 'badge-danger'
                                        : d.status === 'pending_docs'
                                        ? 'badge-warning'
                                        : 'badge-accent-light'
                                    }`}
                                    style={{ fontSize: '0.7rem' }}
                                  >
                                    {DOSSIER_STATUS_LABELS[d.status] || d.status}
                                  </span>
                                </div>
                                <strong style={{ fontSize: '0.92rem' }}>
                                  {d.minor_first_name
                                    ? `${d.minor_first_name} ${d.minor_last_name} (Mineur)`
                                    : `${d.user_first_name} ${d.user_last_name}`}
                                </strong>
                                <div className="text-muted-light" style={{ fontSize: '0.78rem' }}>
                                  {d.group_name} • {formatEuros(d.final_price_cents)}
                                </div>
                                <div className="font-mono text-muted-light" style={{ fontSize: '0.72rem' }}>
                                  {docsCount} pièce(s){pendingPieces > 0 ? ` • ${pendingPieces} en attente` : ''}
                                </div>
                              </button>
                            );
                          })}
                        </div>

                        {/* Right column: selected dossier control panel */}
                        {activeDossier && (
                          <div
                            className="card card-offwhite"
                            style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
                          >
                            <div className="flex-between" style={{ flexWrap: 'wrap', gap: 10 }}>
                              <div>
                                <div className="flex-row" style={{ gap: 6, flexWrap: 'wrap' }}>
                                  <span className="badge badge-neutral-light font-mono">Dossier #{activeDossier.id}</span>
                                  {activeDossier.season && (
                                    <span className="badge badge-neutral-light font-mono">Saison {activeDossier.season}</span>
                                  )}
                                  <span className="badge badge-accent-light font-mono">
                                    {DOSSIER_STATUS_LABELS[activeDossier.status] || activeDossier.status}
                                  </span>
                                </div>
                                <h3 className="display-md mt-2" style={{ fontSize: '1.15rem' }}>
                                  {activeDossier.minor_first_name
                                    ? `${activeDossier.minor_first_name} ${activeDossier.minor_last_name} (Mineur de ${activeDossier.user_first_name} ${activeDossier.user_last_name})`
                                    : `${activeDossier.user_first_name} ${activeDossier.user_last_name}`}
                                </h3>
                                <div className="text-muted-light" style={{ fontSize: '0.86rem' }}>
                                  {activeDossier.group_name} • {activeDossier.user_email} • Net :{' '}
                                  {formatEuros(activeDossier.final_price_cents)}
                                </div>
                              </div>
                            </div>

                            {courseGroups.length > 0 && (
                              <div
                                className="card card-light"
                                style={{
                                  padding: 12,
                                  display: 'flex',
                                  flexWrap: 'wrap',
                                  gap: 10,
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                }}
                              >
                                <div>
                                  <div className="field-label" style={{ marginBottom: 2 }}>
                                    Groupe attribué (dérogation admin sans restriction d&apos;âge)
                                  </div>
                                  <div className="text-muted-light" style={{ fontSize: '0.78rem' }}>
                                    Permet de réaffecter librement le dossier à n&apos;importe quel groupe.
                                  </div>
                                </div>
                                <select
                                  className="select"
                                  style={{ minWidth: 220, maxWidth: 320 }}
                                  value={String(
                                    activeDossier.group_id ??
                                      courseGroups.find((g) => g.name === activeDossier.group_name)?.id ??
                                      ''
                                  )}
                                  onChange={(e) =>
                                    handleChangeDossierGroup(activeDossier.id, e.target.value)
                                  }
                                >
                                  {courseGroups.map((g) => (
                                    <option key={g.id} value={String(g.id)}>
                                      {g.name}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            )}

                            {activeDossier.capture_status === 'authorized' && (
                              <div className="alert alert-info" style={{ flexWrap: 'wrap', gap: 10, justifyContent: 'space-between' }}>
                                <div>
                                  <strong>Empreinte bancaire Stripe active (7 jours max.)</strong> -{' '}
                                  Empreinte : <span className="font-mono">{((activeDossier.hold_amount_cents || activeDossier.base_price_cents || 0) / 100).toFixed(2)} €</span>{' '}
                                  · Montant réduit après aide : <span className="font-mono">{((activeDossier.final_price_cents || 0) / 100).toFixed(2)} €</span>
                                  {activeDossier.hold_expires_at && (
                                    <span className="font-mono" style={{ marginLeft: 8, fontSize: '0.78rem' }}>
                                      (Expire le {new Date(activeDossier.hold_expires_at).toLocaleDateString('fr-FR')})
                                    </span>
                                  )}
                                </div>
                                <div className="flex-row" style={{ gap: 8, flexWrap: 'wrap' }}>
                                  <button
                                    type="button"
                                    onClick={() => handleCaptureHold(activeDossier.id, 'capture_reduced')}
                                    className="btn btn-sm btn-primary"
                                  >
                                    Valider aide &amp; Prélever {((activeDossier.final_price_cents || 0) / 100).toFixed(2)} €
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleCaptureHold(activeDossier.id, 'capture_full')}
                                    className="btn btn-sm btn-outline-light"
                                  >
                                    Code invalide : Prélever {((activeDossier.hold_amount_cents || activeDossier.base_price_cents || 0) / 100).toFixed(2)} €
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleCaptureHold(activeDossier.id, 'cancel')}
                                    className="btn btn-sm btn-ghost"
                                  >
                                    Annuler l’empreinte (0 €)
                                  </button>
                                </div>
                              </div>
                            )}

                            {/* Dossier detailed metadata: practitioner, emergency, options, aids, health questionnaire */}
                            {(() => {
                              let parsedOptions = [];
                              if (activeDossier.selected_options_json) {
                                try {
                                  const rawOpts =
                                    typeof activeDossier.selected_options_json === 'string'
                                      ? JSON.parse(activeDossier.selected_options_json)
                                      : activeDossier.selected_options_json;
                                  if (Array.isArray(rawOpts)) parsedOptions = rawOpts;
                                  else if (rawOpts && typeof rawOpts === 'object') {
                                    parsedOptions = Object.entries(rawOpts).map(([k, v]) => ({
                                      label: k,
                                      value: v,
                                    }));
                                  }
                                } catch {
                                  parsedOptions = [];
                                }
                              }
                              const hq = activeDossier.health_questionnaire;
                              const hqEntries = Array.isArray(hq)
                                ? hq.map((ans, idx) => [`Q${idx + 1}`, ans])
                                : hq && typeof hq === 'object'
                                ? Object.entries(hq)
                                : [];
                              const hasHealthYes = hqEntries.some(
                                ([, v]) => String(v).toLowerCase() === 'oui'
                              );
                              const effectiveBirthDate =
                                activeDossier.minor_birth_date || activeDossier.birth_date;

                              return (
                                <div className="grid grid-2" style={{ gap: 10 }}>
                                  <div className="card card-light" style={{ padding: 12, fontSize: '0.84rem' }}>
                                    <div className="font-mono text-muted-light" style={{ fontSize: '0.72rem', marginBottom: 6 }}>
                                      PRATIQUANT &amp; AUTORISATIONS
                                    </div>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                                      <div>
                                        <strong>Naissance :</strong>{' '}
                                        {effectiveBirthDate
                                          ? new Date(effectiveBirthDate).toLocaleDateString('fr-FR')
                                          : 'Non renseignée'}
                                        {activeDossier.gender ? ` • Genre : ${activeDossier.gender}` : ''}
                                      </div>
                                      <div>
                                        <strong>Droit à l&apos;image :</strong>{' '}
                                        <span className={`badge ${activeDossier.image_rights_accepted ? 'badge-success' : 'badge-neutral-light'}`}>
                                          {activeDossier.image_rights_accepted ? 'Accepté' : 'Refusé'}
                                        </span>
                                      </div>
                                      {activeDossier.hold_expires_at && activeDossier.capture_status !== 'authorized' && (
                                        <div>
                                          <strong>Expiration empreinte :</strong>{' '}
                                          {new Date(activeDossier.hold_expires_at).toLocaleDateString('fr-FR')}
                                        </div>
                                      )}
                                      <div>
                                        <strong>Contact d&apos;urgence :</strong>{' '}
                                        {activeDossier.emergency_contact_name || 'Non renseigné'}
                                        {activeDossier.emergency_contact_phone ? ` (${activeDossier.emergency_contact_phone})` : ''}
                                        {activeDossier.emergency_contact_relationship
                                          ? ` — ${activeDossier.emergency_contact_relationship}`
                                          : ''}
                                      </div>
                                    </div>
                                  </div>

                                  <div className="card card-light" style={{ padding: 12, fontSize: '0.84rem' }}>
                                    <div className="font-mono text-muted-light" style={{ fontSize: '0.72rem', marginBottom: 6 }}>
                                      AIDES, CODES &amp; OPTIONS
                                    </div>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                                      <div className="flex-row" style={{ gap: 6, flexWrap: 'wrap' }}>
                                        {activeDossier.pass_sport_code && (
                                          <span className="badge badge-accent-light font-mono">
                                            Pass&apos;Sport : {activeDossier.pass_sport_code}
                                          </span>
                                        )}
                                        {activeDossier.promo_code && (
                                          <span className="badge badge-neutral-light font-mono">
                                            Code promo : {activeDossier.promo_code}
                                          </span>
                                        )}
                                        {activeDossier.coup_de_pouce && (
                                          <span className="badge badge-accent-light font-mono">
                                            Coup de Pouce
                                          </span>
                                        )}
                                        {!activeDossier.pass_sport_code &&
                                          !activeDossier.promo_code &&
                                          !activeDossier.coup_de_pouce && (
                                            <span className="text-muted-light">Aucune aide / code promo</span>
                                          )}
                                      </div>
                                      {(activeDossier.include_tshirt || activeDossier.tshirt_size) && (
                                        <div>
                                          <strong>T-shirt :</strong>{' '}
                                          {activeDossier.tshirt_size || 'Inclus'}
                                        </div>
                                      )}
                                      {parsedOptions.length > 0 && (
                                        <div>
                                          <strong>Options :</strong>{' '}
                                          {parsedOptions
                                            .map((opt) =>
                                              typeof opt === 'string'
                                                ? opt
                                                : `${opt.label || opt.name || opt.id || ''}${
                                                    opt.size ? ` (${opt.size})` : opt.value ? ` (${opt.value})` : ''
                                                  }`
                                            )
                                            .filter(Boolean)
                                            .join(', ')}
                                        </div>
                                      )}
                                    </div>
                                  </div>

                                  {hqEntries.length > 0 && (
                                    <div
                                      className="card card-light"
                                      style={{
                                        gridColumn: '1 / -1',
                                        padding: 12,
                                        fontSize: '0.84rem',
                                        borderColor: hasHealthYes ? '#F59E0B' : undefined,
                                      }}
                                    >
                                      <div className="flex-between" style={{ marginBottom: 6 }}>
                                        <span className="font-mono text-muted-light" style={{ fontSize: '0.72rem' }}>
                                          QUESTIONNAIRE DE SANTÉ ({hqEntries.length} réponses)
                                        </span>
                                        {hasHealthYes ? (
                                          <span className="badge badge-warning">Au moins 1 « Oui » — certificat requis</span>
                                        ) : (
                                          <span className="badge badge-success">Tout « Non »</span>
                                        )}
                                      </div>
                                      <div className="flex-row" style={{ gap: 6, flexWrap: 'wrap' }}>
                                        {hqEntries.map(([k, v]) => {
                                          const isYes = String(v).toLowerCase() === 'oui';
                                          return (
                                            <span
                                              key={k}
                                              className={`badge font-mono ${isYes ? 'badge-warning' : 'badge-neutral-light'}`}
                                              style={{ fontSize: '0.74rem' }}
                                            >
                                              {k}: {String(v)}
                                            </span>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              );
                            })()}

                            <div
                              className="card card-light"
                              style={{ padding: 12, display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}
                            >
                              <input
                                type="text"
                                className="input"
                                style={{ flex: 1, minWidth: 200, padding: '7px 10px' }}
                                placeholder="Motif / note dossier..."
                                value={reviewNotes[`dos-${activeDossier.id}`] || ''}
                                onChange={(e) =>
                                  setReviewNotes((p) => ({ ...p, [`dos-${activeDossier.id}`]: e.target.value }))
                                }
                              />
                              <button
                                type="button"
                                onClick={() => handleReviewDossier(activeDossier.id, 'approved')}
                                className="btn btn-sm btn-primary"
                              >
                                <CheckCircle2 size={14} />
                                <span>Valider dossier</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleReviewDossier(activeDossier.id, 'rejected')}
                                className="btn btn-sm btn-outline-light"
                                style={{ color: '#DC2626' }}
                              >
                                <X size={14} />
                                <span>Refuser</span>
                              </button>
                            </div>

                            <div className="grid grid-2" style={{ gap: 10 }}>
                              {(activeDossier.documents || []).length === 0 ? (
                                <div className="text-muted-light" style={{ fontSize: '0.86rem' }}>
                                  Aucune pièce déposée sur ce dossier.
                                </div>
                              ) : (
                                (activeDossier.documents || []).map((doc) => (
                                  <div key={doc.id} className="card card-light" style={{ padding: 12 }}>
                                    <div className="flex-between">
                                      <strong className="font-mono" style={{ fontSize: '0.82rem' }}>
                                        {DOSSIER_DOC_TYPE_LABELS[doc.doc_type] || doc.doc_type}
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
                                        {DOSSIER_DOC_STATUS_LABELS[doc.status] || doc.status}
                                      </span>
                                    </div>
                                    <div className="flex-between mt-2" style={{ gap: 6, flexWrap: 'wrap' }}>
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
                                          onClick={() => handleReviewDoc(activeDossier.id, doc.id, 'approved')}
                                          className="btn btn-sm btn-dark"
                                        >
                                          OK
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleReviewDoc(activeDossier.id, doc.id, 'rejected')}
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
                                ))
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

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
                    <span>Nouvel événement</span>
                  </button>
                </div>
              </div>

              {/* Grille Dashboard 2 colonnes (ou pleine largeur en vue Semaine) */}
              <div
                className={`admin-calendar-layout${calendarViewMode === 'week' ? ' is-week' : ''}`}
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
                                    title={`${meta.label} - ${item.title}${item.start_time ? ` (${item.start_time})` : ''}`}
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
                                          {item.start_time.slice(0, 5)}
                                          {item.end_time ? ` - ${item.end_time.slice(0, 5)}` : ''}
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

                {/* Colonne résumé (droite): Événements à venir */}
                <div className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div className="flex-between">
                    <h2 className="display-md" style={{ fontSize: '1.08rem', margin: 0 }}>
                      Événements à venir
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
                    <>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                        {calendarGridMeta.upcomingItems.slice(0, 4).map((item) => {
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
                      {calendarGridMeta.upcomingItems.length > 4 && (
                        <button
                          type="button"
                          className="btn btn-outline-light btn-sm"
                          style={{ width: '100%', justifyContent: 'center' }}
                          onClick={() => {
                            setUpcomingModalClosing(false);
                            setSelectedUpcomingId(calendarGridMeta.upcomingItems[0]?.id || null);
                            setUpcomingModalOpen(true);
                          }}
                        >
                          <span>Voir plus ({calendarGridMeta.upcomingItems.length} événements)</span>
                          <ChevronRight size={14} />
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB: SHOP & ORDERS */}
          {activeTab === 'shop' && (() => {
            const toPrepareCount = orders.filter((o) => o.status === 'paid').length;
            const readyPickupCount = orders.filter((o) => o.status === 'ready_pickup').length;
            const filteredOrders =
              orderStatusFilter === 'all'
                ? orders
                : orders.filter((o) => o.status === orderStatusFilter);

            return (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                <div className="flex-between" style={{ flexWrap: 'wrap', gap: 12 }}>
                  <div>
                    <h2 className="display-md" style={{ fontSize: '1.22rem' }}>
                      Boutique &amp; Commandes
                    </h2>
                    <p className="text-muted-light" style={{ margin: '2px 0 0', fontSize: '0.86rem' }}>
                      Suivi des commandes adhérents et gestion du catalogue / stocks.
                    </p>
                  </div>
                  <div className="flex-row" style={{ gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={() => setShopSubTab('orders')}
                      className={`btn btn-sm ${shopSubTab === 'orders' ? 'btn-dark' : 'btn-outline-light'}`}
                    >
                      Commandes à traiter ({toPrepareCount + readyPickupCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setShopSubTab('catalog')}
                      className={`btn btn-sm ${shopSubTab === 'catalog' ? 'btn-dark' : 'btn-outline-light'}`}
                    >
                      Catalogue &amp; Stocks ({products.length})
                    </button>
                  </div>
                </div>

                {shopSubTab === 'orders' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    {/* 3 KPIs banner */}
                    <div className="grid grid-3" style={{ gap: 12 }}>
                      <button
                        type="button"
                        onClick={() => setOrderStatusFilter('paid')}
                        className="card card-offwhite"
                        style={{
                          textAlign: 'left',
                          cursor: 'pointer',
                          borderColor: orderStatusFilter === 'paid' ? 'var(--accent)' : undefined,
                        }}
                      >
                        <div className="text-muted-light" style={{ fontSize: '0.78rem', fontWeight: 600 }}>
                          À préparer
                        </div>
                        <div className="display-md" style={{ fontSize: '1.45rem', marginTop: 2 }}>
                          {toPrepareCount}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setOrderStatusFilter('ready_pickup')}
                        className="card card-offwhite"
                        style={{
                          textAlign: 'left',
                          cursor: 'pointer',
                          borderColor: orderStatusFilter === 'ready_pickup' ? 'var(--accent)' : undefined,
                        }}
                      >
                        <div className="text-muted-light" style={{ fontSize: '0.78rem', fontWeight: 600 }}>
                          Prêtes au retrait
                        </div>
                        <div className="display-md" style={{ fontSize: '1.45rem', marginTop: 2 }}>
                          {readyPickupCount}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setOrderStatusFilter('all')}
                        className="card card-offwhite"
                        style={{
                          textAlign: 'left',
                          cursor: 'pointer',
                          borderColor: orderStatusFilter === 'all' ? 'var(--accent)' : undefined,
                        }}
                      >
                        <div className="text-muted-light" style={{ fontSize: '0.78rem', fontWeight: 600 }}>
                          Total commandes
                        </div>
                        <div className="display-md" style={{ fontSize: '1.45rem', marginTop: 2 }}>
                          {orders.length}
                        </div>
                      </button>
                    </div>

                    {/* Status filters */}
                    <div className="flex-row" style={{ gap: 6, flexWrap: 'wrap' }}>
                      {[
                        { id: 'all', label: 'Toutes' },
                        { id: 'paid', label: 'À préparer (paid)' },
                        { id: 'ready_pickup', label: 'Prêtes au retrait' },
                        { id: 'pending_payment', label: 'Attente paiement' },
                        { id: 'picked_up', label: 'Retirées' },
                        { id: 'cancelled', label: 'Annulées' },
                      ].map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setOrderStatusFilter(f.id)}
                          className={`btn btn-sm ${
                            orderStatusFilter === f.id ? 'btn-dark' : 'btn-outline-light'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>

                    {/* Compact orders table */}
                    <div className="table-wrap">
                      <table className="table">
                        <thead>
                          <tr>
                            <th>Commande</th>
                            <th>Membre</th>
                            <th>Total</th>
                            <th>Statut</th>
                            <th>Actions directes</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredOrders.length === 0 ? (
                            <tr>
                              <td colSpan={5} className="text-muted-light" style={{ textAlign: 'center', padding: 20 }}>
                                Aucune commande pour ce filtre.
                              </td>
                            </tr>
                          ) : (
                            filteredOrders.map((ord) => (
                              <tr key={ord.id}>
                                <td className="font-mono">#{ord.id}</td>
                                <td>
                                  <div>{ord.user_first_name} {ord.user_last_name}</div>
                                  {(ord.items || []).length > 0 && (
                                    <div className="text-muted-light" style={{ fontSize: '0.76rem' }}>
                                      {ord.items.map((it) => `${it.quantity}× ${it.product_name} (${it.variant_label})`).join(', ')}
                                    </div>
                                  )}
                                </td>
                                <td className="font-mono">{formatEuros(ord.final_cents)}</td>
                                <td>
                                  <span
                                    className={`badge font-mono ${
                                      ord.status === 'picked_up'
                                        ? 'badge-success'
                                        : ord.status === 'paid' || ord.status === 'ready_pickup'
                                        ? 'badge-warning'
                                        : ord.status === 'cancelled'
                                        ? 'badge-danger'
                                        : 'badge-neutral-light'
                                    }`}
                                  >
                                    {ord.status}
                                  </span>
                                </td>
                                <td>
                                  <div className="flex-row" style={{ gap: 6, flexWrap: 'wrap' }}>
                                    {ord.status === 'paid' && (
                                      <button
                                        type="button"
                                        onClick={() => handleOrderStatus(ord.id, 'ready_pickup')}
                                        className="btn btn-sm btn-primary"
                                      >
                                        Prête au retrait
                                      </button>
                                    )}
                                    {ord.status === 'ready_pickup' && (
                                      <button
                                        type="button"
                                        onClick={() => handleOrderStatus(ord.id, 'picked_up')}
                                        className="btn btn-sm btn-dark"
                                      >
                                        Marquer retirée
                                      </button>
                                    )}
                                    <select
                                      className="select"
                                      style={{ padding: '4px 8px', width: 'auto' }}
                                      value={ord.status}
                                      onChange={(e) => handleOrderStatus(ord.id, e.target.value)}
                                    >
                                      <option value="pending_payment">pending_payment</option>
                                      <option value="paid">paid</option>
                                      <option value="ready_pickup">ready_pickup</option>
                                      <option value="picked_up">picked_up</option>
                                      <option value="cancelled">cancelled</option>
                                    </select>
                                  </div>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {shopSubTab === 'catalog' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                    <div className="flex-between" style={{ flexWrap: 'wrap', gap: 10 }}>
                      <div className="text-muted-light" style={{ fontSize: '0.86rem' }}>
                        {products.length} produit(s) au catalogue • Alerte stock bas &lt; 3
                      </div>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => setCreateProductModalOpen(true)}
                      >
                        <Plus size={14} />
                        <span>+ Nouveau produit</span>
                      </button>
                    </div>

                    <div className="table-wrap">
                      <table className="table">
                        <thead>
                          <tr>
                            <th>Produit</th>
                            <th>Catégorie</th>
                            <th>Prix</th>
                            <th>Variantes &amp; Stocks</th>
                            <th>Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {products.length === 0 ? (
                            <tr>
                              <td colSpan={5} className="text-muted-light" style={{ textAlign: 'center', padding: 20 }}>
                                Aucun produit dans le catalogue.
                              </td>
                            </tr>
                          ) : (
                            products.map((p) => {
                              const hasLowStock = (p.variants || []).some((v) => Number(v.stock) < 3);
                              return (
                                <tr key={p.id}>
                                  <td>
                                    <div className="flex-row" style={{ gap: 10 }}>
                                      {p.image_url ? (
                                        <img
                                          src={p.image_url}
                                          alt={p.name}
                                          onClick={() => openEditProductModal(p)}
                                          title="Cliquer pour modifier la photo"
                                          style={{
                                            width: 52,
                                            height: 52,
                                            objectFit: 'cover',
                                            borderRadius: 'var(--radius)',
                                            border: '1px solid var(--border-light)',
                                            flexShrink: 0,
                                            cursor: 'pointer',
                                          }}
                                        />
                                      ) : (
                                        <button
                                          type="button"
                                          onClick={() => openEditProductModal(p)}
                                          title="Cliquer pour ajouter une photo"
                                          style={{
                                            width: 52,
                                            height: 52,
                                            borderRadius: 'var(--radius)',
                                            border: '1px dashed var(--border-light-strong)',
                                            backgroundColor: 'var(--bg-offwhite)',
                                            display: 'flex',
                                            flexDirection: 'column',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            gap: 2,
                                            flexShrink: 0,
                                            cursor: 'pointer',
                                          }}
                                        >
                                          <Image size={15} className="text-muted-light" />
                                          <span className="font-mono text-muted-light" style={{ fontSize: '0.58rem', fontWeight: 700 }}>
                                            PHOTO
                                          </span>
                                        </button>
                                      )}
                                      <div>
                                        <strong>{p.name}</strong>
                                        {Number(p.active) === 0 && (
                                          <span className="badge badge-neutral-light font-mono" style={{ marginLeft: 6, fontSize: '0.7rem' }}>
                                            Inactif
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  </td>
                                  <td className="font-mono">{p.category}</td>
                                  <td className="font-mono" style={{ fontWeight: 700 }}>
                                    {formatEuros(p.price_cents)}
                                  </td>
                                  <td>
                                    <div className="flex-row" style={{ gap: 6, flexWrap: 'wrap' }}>
                                      {(p.variants || []).map((v) => {
                                        const isLow = Number(v.stock) < 3;
                                        return (
                                          <span
                                            key={v.id}
                                            className={`badge font-mono ${
                                              isLow ? 'badge-danger' : 'badge-neutral-light'
                                            }`}
                                          >
                                            {v.label}: {v.stock}
                                          </span>
                                        );
                                      })}
                                      {hasLowStock && (
                                        <span className="badge badge-warning font-mono" style={{ fontSize: '0.7rem' }}>
                                          Stock bas
                                        </span>
                                      )}
                                    </div>
                                  </td>
                                  <td>
                                    <div className="flex-row" style={{ gap: 6 }}>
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
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* TAB: BREVO & RGPD */}
          {activeTab === 'brevo' && (
            <div className="grid grid-2" style={{ gap: 24, alignItems: 'start' }}>
              {/* Left column: Brevo Sync & Email Logs */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div className="card card-offwhite">
                  <h2 className="display-md" style={{ fontSize: '1.15rem' }}>
                    Synchronisation Brevo &amp; Logs e-mails
                  </h2>
                  <p className="text-muted-light mt-1" style={{ fontSize: '0.9rem' }}>
                    Synchronise les membres et adhérents actifs vers vos listes Brevo (ou en mode
                    dry-run si aucune clé API n’est configurée).
                  </p>
                  <button type="button" onClick={handleBrevoSync} className="btn btn-primary btn-sm mt-2">
                    <RefreshCw size={15} />
                    <span>Synchroniser vers Brevo</span>
                  </button>
                </div>

                <div className="table-wrap" style={{ maxHeight: '60vh', overflowY: 'auto' }}>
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
                      {emailLogs.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="text-muted-light" style={{ textAlign: 'center', padding: 18 }}>
                            Aucun log d’e-mail récent.
                          </td>
                        </tr>
                      ) : (
                        emailLogs.map((log) => (
                          <tr key={log.id}>
                            <td className="font-mono" style={{ fontSize: '0.78rem' }}>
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
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Right column: RGPD Compliance & End-of-season Purge */}
              <div className="card card-dark">
                <div className="flex-row">
                  <ShieldAlert size={18} className="text-accent" />
                  <h2 className="display-md" style={{ fontSize: '1.15rem' }}>
                    Conformité RGPD &amp; Purge fin de saison
                  </h2>
                </div>
                <p className="text-muted-dark mt-1" style={{ fontSize: '0.88rem' }}>
                  Supprime définitivement les pièces sélectionnées en fin de saison (base + fichiers sur disque).
                </p>
                <div className="flex-row mt-2" style={{ flexWrap: 'wrap', gap: 10 }}>
                  {[
                    { key: 'medical', label: 'Certificats médicaux' },
                    { key: 'photo', label: 'Photos identité' },
                    { key: 'rc', label: 'Attestations RC' },
                    { key: 'droit_image', label: 'Droit à l’image' },
                    { key: 'reglement', label: 'Règlement intérieur' },
                    { key: 'pass_sport', label: 'Justificatifs Pass’Sport' },
                  ].map((docOpt) => {
                    const checked = rgpdTypes.includes(docOpt.key);
                    return (
                      <label key={docOpt.key} className="flex-row" style={{ gap: 6, fontSize: '0.82rem', cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setRgpdTypes((prev) =>
                              e.target.checked
                                ? [...new Set([...prev, docOpt.key])]
                                : prev.filter((k) => k !== docOpt.key)
                            )
                          }
                        />
                        <span>{docOpt.label}</span>
                      </label>
                    );
                  })}
                </div>
                <div className="flex-row mt-3" style={{ flexWrap: 'wrap', gap: 10 }}>
                  <input
                    className="input"
                    style={{ maxWidth: 180 }}
                    placeholder="Saison (optionnel)"
                    value={rgpdSeason}
                    onChange={(e) => setRgpdSeason(e.target.value)}
                  />
                  {hasRole('administrateur') ? (
                    <button
                      type="button"
                      onClick={handleRgpdPurge}
                      disabled={rgpdTypes.length === 0}
                      className="btn btn-primary btn-sm"
                    >
                      <Trash2 size={14} />
                      <span>Purger ({rgpdTypes.length})</span>
                    </button>
                  ) : (
                    <span className="badge badge-neutral-dark">Réservé Super Admin</span>
                  )}
                </div>
              </div>
            </div>
          )}

      {/* TAB: CORBEILLE (trash) */}
      {activeTab === 'trash' && (() => {
        const filteredTrash = trashItems.filter((it) => {
          if (trashFilter === 'all') return true;
          if (trashFilter === 'members') return ['user', 'dossier_reject'].includes(it.entity_type);
          if (trashFilter === 'shop') return ['product', 'order_cancel'].includes(it.entity_type);
          if (trashFilter === 'events') return it.entity_type === 'event';
          if (trashFilter === 'finance') return ['promo', 'campaign', 'course_group'].includes(it.entity_type);
          if (trashFilter === 'spots') return it.entity_type === 'spot';
          return true;
        });

        const typeLabels = {
          user: 'Membre',
          dossier_reject: 'Dossier refusé',
          product: 'Produit',
          order_cancel: 'Commande annulée',
          event: 'Événement / Séance',
          promo: 'Code promo',
          campaign: 'Campagne',
          course_group: 'Groupe de cours',
          spot: 'Spot carte',
        };

        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="flex-between" style={{ flexWrap: 'wrap', gap: 12 }}>
              <div>
                <h2 className="display-md" style={{ margin: 0, fontSize: '1.25rem' }}>
                  Corbeille &amp; Restauration ({filteredTrash.length})
                </h2>
                <p className="text-muted-light" style={{ margin: '2px 0 0', fontSize: '0.86rem' }}>
                  Annulez une suppression, un refus de dossier ou une annulation de commande en 1 clic.
                </p>
              </div>
              <div className="flex-row" style={{ gap: 8, flexWrap: 'wrap' }}>
                <label className="flex-row" style={{ gap: 6, fontSize: '0.84rem', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={trashShowRestored}
                    onChange={async (e) => {
                      const next = e.target.checked;
                      setTrashShowRestored(next);
                      try {
                        const res = await api.get(`/api/admin/trash?include_restored=${next ? '1' : '0'}`);
                        setTrashItems(res.items || []);
                      } catch {
                        // ignore
                      }
                    }}
                  />
                  <span>Afficher les éléments déjà restaurés</span>
                </label>
                {hasRole('administrateur') && trashItems.some((i) => !i.restored_at) && (
                  <button
                    type="button"
                    disabled={trashBusyId === 'all'}
                    onClick={handleEmptyTrash}
                    className="btn btn-sm btn-outline-light"
                    style={{ color: 'var(--status-danger)' }}
                  >
                    <Trash2 size={14} />
                    <span>Vider la corbeille</span>
                  </button>
                )}
              </div>
            </div>

            <div className="flex-row" style={{ gap: 6, flexWrap: 'wrap' }}>
              {[
                { id: 'all', label: 'Tout' },
                { id: 'members', label: 'Membres & Dossiers' },
                { id: 'shop', label: 'Boutique & Commandes' },
                { id: 'events', label: 'Événements & Séances' },
                { id: 'finance', label: 'Promos / Groupes / Campagnes' },
                { id: 'spots', label: 'Spots carte' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setTrashFilter(f.id)}
                  className={`btn btn-sm ${trashFilter === f.id ? 'btn-dark' : 'btn-outline-light'}`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="card">
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Type</th>
                      <th>Élément</th>
                      <th>Action par</th>
                      <th>Date</th>
                      <th>Statut</th>
                      <th style={{ textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredTrash.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="text-muted-light" style={{ textAlign: 'center', padding: 24 }}>
                          La corbeille est vide pour ce filtre.
                        </td>
                      </tr>
                    ) : (
                      filteredTrash.map((it) => (
                        <tr key={it.id}>
                          <td>
                            <span className="badge badge-neutral-light font-mono">
                              {typeLabels[it.entity_type] || it.entity_type}
                            </span>
                          </td>
                          <td>
                            <strong>{it.title}</strong>
                          </td>
                          <td className="text-muted-light" style={{ fontSize: '0.84rem' }}>
                            {it.deleted_by_name || 'Système'}
                          </td>
                          <td className="font-mono text-muted-light" style={{ fontSize: '0.78rem' }}>
                            {it.deleted_at}
                          </td>
                          <td>
                            {it.restored_at ? (
                              <span className="badge badge-success">Restauré</span>
                            ) : (
                              <span className="badge badge-warning">En corbeille</span>
                            )}
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <div className="flex-row" style={{ justifyContent: 'flex-end', gap: 6 }}>
                              {!it.restored_at && hasRole('administrateur', 'president', 'secretaire') && (
                                <button
                                  type="button"
                                  disabled={trashBusyId === it.id}
                                  onClick={() => handleRestoreTrash(it.id)}
                                  className="btn btn-sm btn-primary"
                                >
                                  <RotateCcw size={13} />
                                  <span>{trashBusyId === it.id ? '...' : 'Restaurer'}</span>
                                </button>
                              )}
                              {hasRole('administrateur') && (
                                <button
                                  type="button"
                                  disabled={trashBusyId === it.id}
                                  onClick={() => handlePurgeTrashItem(it.id)}
                                  className="btn btn-sm btn-outline-light"
                                  style={{ color: 'var(--status-danger)' }}
                                  title="Supprimer définitivement"
                                >
                                  <Trash2 size={13} />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {hasRole('administrateur', 'president', 'secretaire') && (
              <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="flex-between" style={{ gap: 12, flexWrap: 'wrap' }}>
                  <div>
                    <h3 className="display-md" style={{ fontSize: '1.1rem', margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                      <Smartphone size={18} />
                      <span>Connecter à l’application mobile</span>
                    </h3>
                    <p className="text-muted-light" style={{ fontSize: '0.88rem', margin: '4px 0 0' }}>
                      Générez un QR code éphémère (valable 5 minutes) à scanner depuis l’écran de connexion de l’application mobile V2.
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={pairingLoading}
                    onClick={handleGeneratePairingCode}
                  >
                    <QrCode size={15} />
                    <span>
                      {pairingLoading
                        ? 'Génération...'
                        : pairingPayload
                        ? 'Régénérer le QR code'
                        : 'Connecter à l’application mobile'}
                    </span>
                  </button>
                </div>

                {pairingError && (
                  <div className="text-danger" style={{ fontSize: '0.88rem' }}>
                    {pairingError}
                  </div>
                )}

                {pairingPayload && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 20,
                      flexWrap: 'wrap',
                      padding: 16,
                      borderRadius: 12,
                      backgroundColor: 'var(--bg-surface, #f8f9fa)',
                      border: '1px solid var(--border-subtle, #e2e8f0)',
                    }}
                  >
                    <div
                      style={{
                        backgroundColor: '#fff',
                        padding: 12,
                        borderRadius: 10,
                        border: '1px solid #e2e8f0',
                        opacity: pairingSecondsLeft > 0 ? 1 : 0.35,
                      }}
                    >
                      <QRCodeSVG value={JSON.stringify(pairingPayload)} size={196} level="M" />
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 220 }}>
                      <div className="font-mono" style={{ fontSize: '0.82rem', fontWeight: 600 }}>
                        {pairingPayload.clubName}
                      </div>
                      <div className="text-muted-light font-mono" style={{ fontSize: '0.78rem' }}>
                        URL : {pairingPayload.platformUrl}
                      </div>
                      <div
                        className="font-mono"
                        style={{
                          fontSize: '0.95rem',
                          fontWeight: 700,
                          color: pairingSecondsLeft > 0 ? 'var(--accent, #ea580c)' : 'var(--danger, #dc2626)',
                        }}
                      >
                        {pairingSecondsLeft > 0
                          ? `Expire dans ${String(Math.floor(pairingSecondsLeft / 60)).padStart(2, '0')}:${String(
                              pairingSecondsLeft % 60
                            ).padStart(2, '0')}`
                          : 'QR code expiré - cliquez sur « Régénérer le QR code »'}
                      </div>
                    </div>
                  </div>
                )}

                {syncConnections.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 4 }}>
                    <div className="font-mono text-muted-light" style={{ fontSize: '0.75rem' }}>
                      APPLICATIONS CONNECTÉES ({syncConnections.length})
                    </div>
                    {syncConnections.map((conn) => (
                      <div
                        key={conn.id}
                        className="flex-between"
                        style={{
                          gap: 12,
                          padding: '10px 12px',
                          borderRadius: 8,
                          border: '1px solid var(--border-subtle, #e2e8f0)',
                          flexWrap: 'wrap',
                        }}
                      >
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                          <strong className="font-mono" style={{ fontSize: '0.84rem' }}>
                            {conn.connector_id}
                          </strong>
                          <span className="text-muted-light font-mono" style={{ fontSize: '0.75rem' }}>
                            {conn.webhook_url}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="btn btn-sm btn-ghost"
                          disabled={revokingSyncId === conn.id}
                          onClick={() => handleRevokeSyncConnection(conn.id)}
                        >
                          <Trash2 size={14} />
                          <span>{revokingSyncId === conn.id ? 'Révocation...' : 'Déconnecter'}</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })()}

      {/* TAB: CONTENT & PHOTOS (administrateur, president & secretaire) */}
      {activeTab === 'content' && <SiteContentEditor onFeedback={setFeedback} />}

      {/* Member Export Modal */}
      {exportModalOpen &&
        createPortal(
          <div className="modal-backdrop" role="dialog" aria-modal="true">
            <div className="modal-card" style={{ maxWidth: 620 }}>
              <div className="modal-card__head">
                <div>
                  <span className="badge badge-accent-light">Export CSV trié</span>
                  <h2 className="display-md mt-1" style={{ fontSize: '1.2rem' }}>
                    Exporter des adhérents
                  </h2>
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-outline-light"
                  onClick={() => setExportModalOpen(false)}
                >
                  <X size={15} />
                </button>
              </div>
              <div className="modal-card__body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="grid grid-2" style={{ gap: 12 }}>
                  <label className="field">
                    <span className="field-label">Saison</span>
                    <select
                      className="select"
                      value={exportFilters.season}
                      onChange={(e) => setExportFilters((p) => ({ ...p, season: e.target.value }))}
                    >
                      <option value="all">Toutes les saisons</option>
                      {Array.from(
                        new Set([
                          ...campaigns.map((c) => c.season),
                          ...dossiers.map((d) => d.season),
                          '2026-2027',
                        ].filter(Boolean))
                      )
                        .sort()
                        .reverse()
                        .map((s) => (
                          <option key={s} value={s}>
                            Saison {s}
                          </option>
                        ))}
                    </select>
                  </label>

                  <label className="field">
                    <span className="field-label">Groupe de cours</span>
                    <select
                      className="select"
                      value={exportFilters.group_id}
                      onChange={(e) => setExportFilters((p) => ({ ...p, group_id: e.target.value }))}
                    >
                      <option value="all">Tous les groupes</option>
                      {courseGroups.map((g) => (
                        <option key={g.id} value={String(g.id)}>
                          {g.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="field">
                    <span className="field-label">Statut du dossier</span>
                    <select
                      className="select"
                      value={exportFilters.status}
                      onChange={(e) => setExportFilters((p) => ({ ...p, status: e.target.value }))}
                    >
                      <option value="active">Actives (validées) uniquement</option>
                      <option value="all">Tous les statuts</option>
                      <option value="pending_docs">Pièces à valider</option>
                      <option value="pending_payment">Attente paiement</option>
                      <option value="rejected">Refusées</option>
                    </select>
                  </label>

                  <label className="field">
                    <span className="field-label">Catégorie d’âge</span>
                    <select
                      className="select"
                      value={exportFilters.category}
                      onChange={(e) => setExportFilters((p) => ({ ...p, category: e.target.value }))}
                    >
                      <option value="all">Tous (mineurs &amp; majeurs)</option>
                      <option value="minor">Mineurs uniquement</option>
                      <option value="adult">Majeurs uniquement</option>
                    </select>
                  </label>

                  <label className="field">
                    <span className="field-label">Droit à l’image</span>
                    <select
                      className="select"
                      value={exportFilters.image_rights}
                      onChange={(e) =>
                        setExportFilters((p) => ({ ...p, image_rights: e.target.value }))
                      }
                    >
                      <option value="all">Tous</option>
                      <option value="accepted">Accepté uniquement</option>
                      <option value="refused">Refusé uniquement</option>
                    </select>
                  </label>

                  <label className="field">
                    <span className="field-label">Tri des lignes</span>
                    <select
                      className="select"
                      value={exportFilters.sort}
                      onChange={(e) => setExportFilters((p) => ({ ...p, sort: e.target.value }))}
                    >
                      <option value="name">Nom (A → Z)</option>
                      <option value="group">Groupe puis Nom</option>
                      <option value="dob">Date de naissance</option>
                      <option value="created">Date d’inscription (récent)</option>
                    </select>
                  </label>
                </div>

                <label className="field">
                  <span className="field-label">Colonnes de l’export</span>
                  <select
                    className="select"
                    value={exportFilters.preset}
                    onChange={(e) => setExportFilters((p) => ({ ...p, preset: e.target.value }))}
                  >
                    <option value="full">Complet (identité, contacts, urgences, droit image, aides, T-shirt, montant)</option>
                    <option value="fpk">Déclaration Licence FPK (nom, prénom, naissance, genre, e-mail, tél, groupe)</option>
                    <option value="coaching">Encadrement / Urgences (groupe, tél, contact urgence, alerte santé, droit image)</option>
                  </select>
                </label>

                <div className="alert alert-info flex-between" style={{ gap: 12, flexWrap: 'wrap' }}>
                  <span>
                    {exportPreviewLoading
                      ? 'Calcul du nombre d’adhérents...'
                      : exportPreviewCount !== null
                      ? `${exportPreviewCount} adhérent(s) correspondent à vos critères.`
                      : 'Aperçu prêt.'}
                  </span>
                  <span className="font-mono text-muted-light" style={{ fontSize: '0.78rem' }}>
                    CSV UTF-8 (Excel / Sheets)
                  </span>
                </div>

                <div className="flex-row" style={{ justifyContent: 'flex-end', gap: 10 }}>
                  <button
                    type="button"
                    className="btn btn-outline-light"
                    onClick={() => setExportModalOpen(false)}
                  >
                    Fermer
                  </button>
                  <a
                    href={`/api/admin/members/export?${new URLSearchParams(exportFilters).toString()}`}
                    download
                    className="btn btn-primary"
                  >
                    <Download size={15} />
                    <span>Télécharger le CSV</span>
                  </a>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Manual Membership Modal */}
      {manualModalOpen &&
        createPortal(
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
                  onChange={(e) =>
                    setManualForm((p) => ({ ...p, user_id: e.target.value, minor_id: '' }))
                  }
                >
                  <option value="">Choisir un membre...</option>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.first_name} {m.last_name} ({m.email})
                    </option>
                  ))}
                </select>
              </label>

              {(() => {
                const selectedManualMember = members.find(
                  (m) => String(m.id) === String(manualForm.user_id)
                );
                const memberMinors = selectedManualMember?.minors || [];
                if (memberMinors.length === 0) return null;
                return (
                  <label className="field">
                    <span className="field-label">Pratiquant mineur (optionnel)</span>
                    <select
                      className="select"
                      value={manualForm.minor_id}
                      onChange={(e) => setManualForm((p) => ({ ...p, minor_id: e.target.value }))}
                    >
                      <option value="">
                        Titulaire ({selectedManualMember.first_name} {selectedManualMember.last_name})
                      </option>
                      {memberMinors.map((mi) => (
                        <option key={mi.id} value={mi.id}>
                          {mi.first_name} {mi.last_name} (Mineur)
                        </option>
                      ))}
                    </select>
                  </label>
                );
              })()}

              <label className="field">
                <span className="field-label">Groupe de cours</span>
                <select
                  className="select"
                  required
                  value={manualForm.group_id}
                  onChange={(e) => setManualForm((p) => ({ ...p, group_id: e.target.value }))}
                >
                  <option value="">Choisir un groupe...</option>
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
        </div>,
        document.body
      )}

      {upcomingModalOpen && (() => {
        const items = calendarGridMeta.upcomingItems;
        const selected = items.find((it) => it.id === selectedUpcomingId) || items[0] || null;
        const selMeta = selected ? getCalendarTypeMeta(selected.event_type) : null;
        const closeUpcomingModal = () => {
          setUpcomingModalClosing(true);
          setTimeout(() => {
            setUpcomingModalOpen(false);
            setUpcomingModalClosing(false);
          }, 200);
        };
        return createPortal(
          <div
            className={`modal-backdrop${upcomingModalClosing ? ' is-closing' : ''}`}
            role="dialog"
            aria-modal="true"
            onClick={closeUpcomingModal}
          >
            <div
              className="modal-panel card card-light"
              onClick={(e) => e.stopPropagation()}
              style={{ width: '100%', maxWidth: 920, padding: 0, overflow: 'hidden', borderRadius: 18 }}
            >
              <div
                className="flex-between"
                style={{
                  padding: '14px 20px',
                  borderBottom: '1px solid var(--t4-border)',
                  background: 'var(--t4-surface)',
                }}
              >
                <div className="flex-row" style={{ gap: 10 }}>
                  <Calendar size={18} className="text-accent-light" />
                  <h2 className="display-md" style={{ margin: 0, fontSize: '1.15rem' }}>
                    Tous les événements à venir ({items.length})
                  </h2>
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-outline-light"
                  onClick={closeUpcomingModal}
                  aria-label="Fermer"
                >
                  <X size={15} />
                  <span>Fermer</span>
                </button>
              </div>

              <div className="admin-upcoming-modal-grid">
                {/* Gauche (1/3) : Liste déroulante des événements */}
                <div className="admin-upcoming-modal-list">
                  {items.map((item) => {
                    const m = getCalendarTypeMeta(item.event_type);
                    const isSel = selected?.id === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSelectedUpcomingId(item.id)}
                        className="card card-light"
                        style={{
                          textAlign: 'left',
                          padding: '10px 12px',
                          cursor: 'pointer',
                          borderLeft: `4px solid ${m.color}`,
                          background: isSel ? '#F0F9FF' : '#fff',
                          borderColor: isSel ? 'var(--t4-azure)' : undefined,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 4,
                        }}
                      >
                        <div className="flex-between" style={{ gap: 6 }}>
                          <span
                            className="badge"
                            style={{
                              fontSize: '0.64rem',
                              padding: '1px 6px',
                              backgroundColor: m.bg,
                              color: m.color,
                            }}
                          >
                            {m.label}
                          </span>
                          <span className="font-mono text-muted-light" style={{ fontSize: '0.7rem' }}>
                            {item.start_date}
                          </span>
                        </div>
                        <strong style={{ fontSize: '0.88rem' }}>{item.title}</strong>
                      </button>
                    );
                  })}
                </div>

                {/* Droite (2/3) : Détails complets de l'événement sélectionné */}
                <div className="admin-upcoming-modal-detail">
                  {selected && selMeta ? (
                    <>
                      <div className="flex-between" style={{ gap: 10, flexWrap: 'wrap' }}>
                        <span
                          className="badge"
                          style={{
                            backgroundColor: selMeta.bg,
                            color: selMeta.color,
                            border: `1px solid ${selMeta.border}`,
                          }}
                        >
                          {selMeta.label}
                        </span>
                        <span className="font-mono text-muted-light" style={{ fontSize: '0.78rem' }}>
                          {selected.is_public ? 'Public' : 'Privé'}
                        </span>
                      </div>

                      <div>
                        <h3 className="display-lg" style={{ margin: 0, fontSize: '1.4rem' }}>
                          {selected.title}
                        </h3>
                        <div className="flex-row text-muted-light mt-1" style={{ gap: 14, flexWrap: 'wrap', fontSize: '0.88rem' }}>
                          <span className="font-mono">
                            {selected.start_date}
                            {selected.start_time ? ` · ${selected.start_time.slice(0, 5)}` : ''}
                            {selected.end_time ? ` - ${selected.end_time.slice(0, 5)}` : ''}
                          </span>
                          <span className="flex-row" style={{ gap: 4 }}>
                            <MapPin size={14} />
                            <span>{selected.location || 'Montpellier'}</span>
                          </span>
                        </div>
                      </div>

                      {selected.image_url && (
                        <img
                          src={selected.image_url}
                          alt={selected.title}
                          style={{
                            width: '100%',
                            height: 160,
                            objectFit: 'cover',
                            borderRadius: 12,
                            border: '1px solid var(--t4-border)',
                          }}
                        />
                      )}

                      <p className="text-muted-light" style={{ margin: 0, lineHeight: 1.6, fontSize: '0.92rem' }}>
                        {selected.description || 'Aucune description renseignée pour cet événement.'}
                      </p>

                      <div className="grid grid-3" style={{ gap: 10 }}>
                        <div className="card card-offwhite" style={{ padding: 12 }}>
                          <div className="font-mono text-muted-light" style={{ fontSize: '0.7rem' }}>TARIF ADHÉRENT</div>
                          <div className="font-mono" style={{ fontWeight: 700, fontSize: '1.05rem', marginTop: 2 }}>
                            {((Number(selected.price_member_cents) || 0) / 100).toFixed(2)} €
                          </div>
                        </div>
                        <div className="card card-offwhite" style={{ padding: 12 }}>
                          <div className="font-mono text-muted-light" style={{ fontSize: '0.7rem' }}>TARIF EXTÉRIEUR</div>
                          <div className="font-mono" style={{ fontWeight: 700, fontSize: '1.05rem', marginTop: 2 }}>
                            {((Number(selected.price_non_member_cents) || 0) / 100).toFixed(2)} €
                          </div>
                        </div>
                        <div className="card card-offwhite" style={{ padding: 12 }}>
                          <div className="font-mono text-muted-light" style={{ fontSize: '0.7rem' }}>INSCRITS / CAPACITÉ</div>
                          <div className="font-mono" style={{ fontWeight: 700, fontSize: '1.05rem', marginTop: 2 }}>
                            {selected.registrations_count || 0} / {selected.capacity || '∞'}
                          </div>
                        </div>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 'auto', paddingTop: 8 }}>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => {
                            setUpcomingModalOpen(false);
                            openEditCalendarModal(selected);
                          }}
                        >
                          <Pencil size={14} />
                          <span>Modifier / Gérer l’événement</span>
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="text-muted-light">Sélectionnez un événement dans la liste.</div>
                  )}
                </div>
              </div>
            </div>
          </div>,
          document.body
        );
      })()}

      {/* Unified Calendar & Event Modal */}
      {calendarModalOpen &&
        createPortal(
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
                    onClick={async () => {
                      setCalendarModalTab('registrations');
                      const evId = calendarForm.id;
                      if (evId) {
                        setLoadingRegistrations(true);
                        try {
                          const res = await api.get(`/api/admin/events/${evId}/registrations`);
                          setEventRegistrations(res.registrations || []);
                        } catch {
                          setEventRegistrations([]);
                        } finally {
                          setLoadingRegistrations(false);
                        }
                      }
                    }}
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

                {calendarForm.id && calendarForm.series_id && (
                  <div
                    className="card card-offwhite"
                    style={{
                      padding: '10px 12px',
                      borderLeft: '3px solid var(--accent)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <div className="font-mono" style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--accent)' }}>
                      COURS RÉCURRENT - PORTÉE DE L’ACTION (MODIFIER / SUPPRIMER)
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {[
                        { value: 'single', label: 'Ce créneau uniquement' },
                        { value: 'following', label: 'Ce créneau et les suivants' },
                        { value: 'all', label: 'Tous les créneaux' },
                      ].map((opt) => (
                        <label
                          key={opt.value}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                            padding: '5px 10px',
                            borderRadius: 'var(--radius)',
                            border:
                              calendarEditScope === opt.value
                                ? '1px solid var(--accent)'
                                : '1px solid var(--border-light)',
                            backgroundColor:
                              calendarEditScope === opt.value ? 'rgba(0, 148, 255, 0.08)' : '#fff',
                            fontSize: '0.82rem',
                            fontWeight: calendarEditScope === opt.value ? 600 : 400,
                            cursor: 'pointer',
                          }}
                        >
                          <input
                            type="radio"
                            name="calendarEditScope"
                            value={opt.value}
                            checked={calendarEditScope === opt.value}
                            onChange={() => setCalendarEditScope(opt.value)}
                          />
                          <span>{opt.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}

                <div className="grid grid-4" style={{ gap: 10 }}>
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
                    <span className="field-label">Date fin</span>
                    <input
                      type="date"
                      className="input"
                      min={calendarForm.start_date || undefined}
                      value={calendarForm.end_date || calendarForm.start_date}
                      onChange={(e) =>
                        setCalendarForm((p) => ({ ...p, end_date: e.target.value }))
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

                <div className="field">
                  <span className="field-label">Groupes ciblés</span>
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: 8,
                      padding: '8px 10px',
                      border: '1px solid var(--border-light)',
                      borderRadius: 'var(--radius)',
                      backgroundColor: 'var(--bg-offwhite)',
                    }}
                  >
                    <label className="flex-row" style={{ gap: 6, cursor: 'pointer', fontSize: '0.83rem' }}>
                      <input
                        type="checkbox"
                        checked={calendarForm.target_group_ids.length === 0}
                        onChange={() =>
                          setCalendarForm((p) => ({ ...p, target_group_ids: [], group_id: '' }))
                        }
                      />
                      <span>
                        <strong>Tous</strong>
                      </span>
                    </label>
                    {courseGroups.map((g) => {
                      const checked = calendarForm.target_group_ids.includes(g.id);
                      return (
                        <label
                          key={g.id}
                          className="flex-row"
                          style={{ gap: 6, cursor: 'pointer', fontSize: '0.83rem' }}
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

                {!calendarForm.id && calendarForm.event_type === 'cours' && (
                  <div
                    className="card card-offwhite"
                    style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}
                  >
                    <label className="flex-row" style={{ gap: 8, cursor: 'pointer', fontSize: '0.86rem' }}>
                      <input
                        type="checkbox"
                        checked={Boolean(calendarForm.is_recurring)}
                        onChange={(e) =>
                          setCalendarForm((p) => ({ ...p, is_recurring: e.target.checked }))
                        }
                      />
                      <span>
                        <strong>Répéter ce cours</strong> (créer une série récurrente)
                      </span>
                    </label>
                    {calendarForm.is_recurring && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        <div className="grid grid-3" style={{ gap: 10 }}>
                          <label className="field">
                            <span className="field-label">Fréquence</span>
                            <select
                              className="select"
                              value={calendarForm.recurrence_frequency || 'weekly'}
                              onChange={(e) =>
                                setCalendarForm((p) => ({ ...p, recurrence_frequency: e.target.value }))
                              }
                            >
                              <option value="weekly">Toutes les semaines</option>
                              <option value="biweekly">Toutes les 2 semaines</option>
                            </select>
                          </label>
                          <label className="field">
                            <span className="field-label">Jusqu’au (optionnel)</span>
                            <input
                              type="date"
                              className="input"
                              min={calendarForm.start_date || undefined}
                              value={calendarForm.recurrence_until || ''}
                              onChange={(e) =>
                                setCalendarForm((p) => ({ ...p, recurrence_until: e.target.value }))
                              }
                            />
                          </label>
                          <label className="field">
                            <span className="field-label">Ou nb de séances (max 52)</span>
                            <input
                              type="number"
                              min={1}
                              max={52}
                              disabled={Boolean(calendarForm.recurrence_until)}
                              className="input font-mono"
                              value={calendarForm.recurrence_count ?? 10}
                              onChange={(e) =>
                                setCalendarForm((p) => ({ ...p, recurrence_count: e.target.value }))
                              }
                            />
                          </label>
                        </div>

                        <div
                          style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 10,
                            paddingTop: 6,
                            borderTop: '1px dashed var(--border-light)',
                          }}
                        >
                          <label className="flex-row" style={{ gap: 8, cursor: 'pointer', fontSize: '0.84rem' }}>
                            <input
                              type="checkbox"
                              checked={calendarForm.skip_holidays !== false}
                              onChange={(e) =>
                                setCalendarForm((p) => ({ ...p, skip_holidays: e.target.checked }))
                              }
                            />
                            <span>Exclure les vacances scolaires</span>
                          </label>
                          {calendarForm.skip_holidays !== false && (
                            <select
                              className="select"
                              style={{ maxWidth: 260 }}
                              value={calendarForm.holiday_zone || 'C'}
                              onChange={(e) =>
                                setCalendarForm((p) => ({ ...p, holiday_zone: e.target.value }))
                              }
                            >
                              {Object.entries(SCHOOL_HOLIDAY_ZONES).map(([zoneKey, zoneMeta]) => (
                                <option key={zoneKey} value={zoneKey}>
                                  {zoneMeta.label}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>

                        {calendarForm.start_date && (() => {
                          const preview = generateRecurringDates({
                            startDate: calendarForm.start_date,
                            frequency: calendarForm.recurrence_frequency || 'weekly',
                            recurrenceUntil: calendarForm.recurrence_until || '',
                            recurrenceCount: calendarForm.recurrence_count ?? 10,
                            skipHolidays: calendarForm.skip_holidays !== false,
                            holidayZone: calendarForm.holiday_zone || 'C',
                          });
                          return (
                            <div className="font-mono text-muted-light" style={{ fontSize: '0.74rem' }}>
                              Aperçu : <strong>{preview.dates.length}</strong> séance(s) créée(s)
                              {preview.skipped.length > 0
                                ? ` · ${preview.skipped.length} date(s) ignorée(s) (vacances Zone ${calendarForm.holiday_zone || 'C'})`
                                : ''}
                            </div>
                          );
                        })()}
                      </div>
                    )}
                  </div>
                )}

                <details className="card card-offwhite" style={{ padding: '10px 12px' }}>
                  <summary
                    className="font-mono"
                    style={{
                      cursor: 'pointer',
                      fontSize: '0.76rem',
                      fontWeight: 700,
                      color: 'var(--text-dark)',
                      userSelect: 'none',
                    }}
                  >
                    OPTIONS AVANCÉES ({calendarForm.is_public ? 'Public' : 'Interne'} ·{' '}
                    {calendarForm.registration_mode === 'ticket'
                      ? 'Billetterie'
                      : calendarForm.registration_mode === 'rsvp'
                        ? 'RSVP'
                        : 'Libre'}
                    {calendarForm.enable_attendance ? ' · Appel' : ''})
                  </summary>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 12 }}>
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
                      <span className="field-label">Visuel de l’événement</span>
                      <div className="flex-row" style={{ gap: 8, flexWrap: 'wrap' }}>
                        <select
                          className="select"
                          style={{ maxWidth: 240 }}
                          value={OFFICIAL_EVENT_PHOTOS.some((o) => o.url === calendarForm.image_url) ? calendarForm.image_url : ''}
                          onChange={(e) => {
                            if (e.target.value) {
                              setCalendarForm((p) => ({ ...p, image_url: e.target.value }));
                            }
                          }}
                        >
                          <option value="">-- Photo officielle --</option>
                          {OFFICIAL_EVENT_PHOTOS.map((opt) => (
                            <option key={opt.url} value={opt.url}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                        <input
                          className="input font-mono"
                          style={{ flex: 1, minWidth: 160 }}
                          placeholder="/assets/official/... ou URL"
                          value={calendarForm.image_url || ''}
                          onChange={(e) => setCalendarForm((p) => ({ ...p, image_url: e.target.value }))}
                        />
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8 }}>
                      {calendarForm.event_type !== 'cours' ? (
                        <label className="flex-row" style={{ gap: 8, cursor: 'pointer', fontSize: '0.84rem' }}>
                          <input
                            type="checkbox"
                            checked={calendarForm.is_public}
                            onChange={(e) =>
                              setCalendarForm((p) => ({ ...p, is_public: e.target.checked }))
                            }
                          />
                          <span>
                            {calendarForm.event_type === 'sortie'
                              ? 'Afficher sur le site public (info uniquement)'
                              : 'Visible sur le site public'}
                          </span>
                        </label>
                      ) : (
                        <div className="text-muted-light" style={{ fontSize: '0.82rem', display: 'flex', alignItems: 'center' }}>
                          Cours : réservé aux membres (non public)
                        </div>
                      )}
                      <label
                        className="flex-row"
                        style={{
                          gap: 8,
                          cursor: calendarForm.event_type === 'cours' ? 'not-allowed' : 'pointer',
                          fontSize: '0.84rem',
                        }}
                      >
                        <input
                          type="checkbox"
                          disabled={calendarForm.event_type === 'cours'}
                          checked={calendarForm.event_type === 'cours' ? true : calendarForm.enable_attendance}
                          onChange={(e) =>
                            setCalendarForm((p) => ({ ...p, enable_attendance: e.target.checked }))
                          }
                        />
                        <span>
                          {calendarForm.event_type === 'cours'
                            ? 'Feuille d’appel (obligatoire)'
                            : 'Feuille d’appel le jour J'}
                        </span>
                      </label>
                      <label className="flex-row" style={{ gap: 8, cursor: 'pointer', fontSize: '0.84rem' }}>
                        <input
                          type="checkbox"
                          checked={Boolean(calendarForm.requires_authorization)}
                          onChange={(e) =>
                            setCalendarForm((p) => ({ ...p, requires_authorization: e.target.checked }))
                          }
                        />
                        <span>Autorisation parentale (mineurs)</span>
                      </label>
                      {!calendarForm.id && (
                        <label className="flex-row" style={{ gap: 8, cursor: 'pointer', fontSize: '0.84rem' }}>
                          <input
                            type="checkbox"
                            checked={calendarForm.notify_email}
                            onChange={(e) =>
                              setCalendarForm((p) => ({ ...p, notify_email: e.target.checked }))
                            }
                          />
                          <span>
                            {calendarForm.event_type === 'evenement_special'
                              ? 'Envoyer une convocation / invitation par e-mail'
                              : 'Notifier par e-mail'}
                          </span>
                        </label>
                      )}
                    </div>

                    {calendarForm.event_type !== 'cours' && (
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
                            <option value="none">Sans inscription (information libre)</option>
                            <option value="rsvp">Inscription gratuite (RSVP)</option>
                            <option value="ticket">
                              {calendarForm.event_type === 'sortie'
                                ? 'Participation payante (membres uniquement)'
                                : 'Billetterie QR & Tarif'}
                            </option>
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
                    )}

                    {calendarForm.event_type !== 'cours' && calendarForm.registration_mode === 'ticket' && (
                      <div
                        className={`grid ${calendarForm.event_type === 'sortie' ? 'grid-2' : 'grid-3'}`}
                        style={{ gap: 10 }}
                      >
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
                        {calendarForm.event_type !== 'sortie' && (
                          <label className="field">
                            <span className="field-label">Tarif public / non-adhérent (€)</span>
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
                        )}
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
                  </div>
                </details>

                <div className="flex-between mt-2" style={{ gap: 10 }}>
                  {calendarForm.id ? (
                    <button
                      type="button"
                      onClick={() => handleDeleteCalendarItem(calendarForm.id)}
                      className="btn btn-sm btn-outline-light"
                      style={{ color: 'var(--status-danger)' }}
                    >
                      <Trash2 size={14} />
                      <span>
                        {calendarForm.series_id && calendarEditScope === 'all'
                          ? 'Supprimer la série'
                          : calendarForm.series_id && calendarEditScope === 'following'
                            ? 'Supprimer (et suivants)'
                            : 'Supprimer'}
                      </span>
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
                  <div className="eyebrow">Émargement</div>
                  <h3 className="display-md mt-1" style={{ fontSize: '1.1rem' }}>
                    Validation par code de confirmation
                  </h3>
                  <form onSubmit={handleCalendarCheckin} className="flex-row mt-2">
                    <input
                      className="input font-mono"
                      style={{ maxWidth: 320 }}
                      required
                      placeholder="Code de confirmation (ex: AMP-E1-...)"
                      value={checkinCode}
                      onChange={(e) => setCheckinCode(e.target.value)}
                    />
                    <button type="submit" className="btn btn-primary">
                      <QrCode size={16} />
                      <span>Valider la présence</span>
                    </button>
                  </form>
                  {checkinResult && (
                    <div className="alert alert-success mt-2">
                      <CheckCircle2 size={18} />
                      <span>
                        {checkinResult.alreadyCheckedIn ? 'Déjà pointé : ' : 'Présence validée : '}
                        <strong>{checkinResult.registration?.participant_name}</strong> -{' '}
                        {checkinResult.registration?.event_title}
                      </span>
                    </div>
                  )}
                </div>

                {(() => {
                  const confirmedRegs = eventRegistrations.filter((r) => r.status === 'confirmed');
                  const presentCount = confirmedRegs.filter((r) => Boolean(r.checked_in_at)).length;
                  return (
                    <div className="card" style={{ padding: 14 }}>
                      <div className="flex-between mb-2" style={{ gap: 8, flexWrap: 'wrap' }}>
                        <div className="font-mono text-muted-light" style={{ fontSize: '0.74rem', fontWeight: 700 }}>
                          LISTE D’ÉMARGEMENT - INSCRITS CONFIRMÉS ({confirmedRegs.length})
                        </div>
                        <span className="badge badge-accent-light font-mono">
                          {presentCount} / {confirmedRegs.length} présent{presentCount > 1 ? 's' : ''}
                        </span>
                      </div>
                      {loadingRegistrations ? (
                        <div className="text-muted-light">Chargement des inscrits...</div>
                      ) : confirmedRegs.length === 0 ? (
                        <div className="text-muted-light" style={{ fontSize: '0.86rem' }}>
                          Aucun participant confirmé pour le moment.
                        </div>
                      ) : (
                        <div className="table-wrap">
                          <table>
                            <thead>
                              <tr>
                                <th>Participant</th>
                                <th>Code</th>
                                <th>Présence</th>
                              </tr>
                            </thead>
                            <tbody>
                              {confirmedRegs.map((reg) => (
                                <tr key={reg.id}>
                                  <td>
                                    <strong>{reg.participant_name}</strong>
                                    {reg.user_email && (
                                      <div className="text-muted-light" style={{ fontSize: '0.76rem' }}>
                                        {reg.user_email}
                                      </div>
                                    )}
                                  </td>
                                  <td className="font-mono" style={{ fontSize: '0.8rem' }}>
                                    {reg.ticket_code}
                                  </td>
                                  <td>
                                    {reg.checked_in_at ? (
                                      <button
                                        type="button"
                                        className="btn btn-sm btn-outline-light"
                                        title="Cliquer pour annuler le pointage"
                                        onClick={() => handleToggleRegistrationCheckin(reg)}
                                        style={{ gap: 6 }}
                                      >
                                        <span className="badge badge-success">Présent</span>
                                        <span style={{ fontSize: '0.75rem' }}>Annuler</span>
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        className="btn btn-sm btn-primary"
                                        onClick={() => handleToggleRegistrationCheckin(reg)}
                                      >
                                        <span>Pointer présent</span>
                                      </button>
                                    )}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  );
                })()}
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
        </div>,
        document.body
      )}

      {/* Create Product Modal */}
      {createProductModalOpen &&
        createPortal(
          <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card" style={{ maxWidth: 520 }}>
            <div className="modal-card__head">
              <div>
                <span className="badge badge-accent-light">Boutique</span>
                <h2 className="display-md mt-1" style={{ fontSize: '1.15rem' }}>
                  Nouveau produit
                </h2>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-outline-light"
                onClick={() => setCreateProductModalOpen(false)}
              >
                <X size={15} />
              </button>
            </div>
            <form
              onSubmit={handleCreateProduct}
              style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
            >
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
              <label className="field">
                <span className="field-label">Description</span>
                <textarea
                  rows={2}
                  className="textarea"
                  placeholder="Détails matière, coupe, coloris..."
                  value={productForm.description}
                  onChange={(e) => setProductForm((p) => ({ ...p, description: e.target.value }))}
                />
              </label>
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
              <div className="flex-row" style={{ justifyContent: 'flex-end', gap: 10 }}>
                <button
                  type="button"
                  className="btn btn-outline-light"
                  onClick={() => setCreateProductModalOpen(false)}
                >
                  Annuler
                </button>
                <button type="submit" className="btn btn-primary">
                  <Plus size={15} />
                  <span>Créer le produit</span>
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {editProductModal &&
        createPortal(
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

              <div className="field">
                <div className="flex-between">
                  <span className="field-label" style={{ marginBottom: 0 }}>
                    Galerie photos supplémentaires ({(editProductModal.gallery || []).length})
                  </span>
                  <label className="btn btn-sm btn-outline-light" style={{ cursor: 'pointer', whiteSpace: 'nowrap' }}>
                    <Plus size={14} />
                    <span>{uploadingMedia ? '...' : 'Ajouter une photo'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      style={{ display: 'none' }}
                      onChange={async (e) => {
                        const files = Array.from(e.target.files || []);
                        for (const file of files) {
                          const url = await uploadMediaFile(file);
                          if (url) {
                            setEditProductModal((p) => ({
                              ...p,
                              image_url: p.image_url || url,
                              gallery: [...(p.gallery || []), url],
                            }));
                          }
                        }
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
                {(editProductModal.gallery || []).length > 0 && (
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                    {(editProductModal.gallery || []).map((imgUrl, idx) => (
                      <div
                        key={`${imgUrl}-${idx}`}
                        style={{
                          position: 'relative',
                          width: 68,
                          height: 68,
                          borderRadius: 8,
                          overflow: 'hidden',
                          border: '1px solid var(--border-light)',
                        }}
                      >
                        <img
                          src={imgUrl}
                          alt={`Aperçu ${idx + 1}`}
                          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setEditProductModal((p) => ({
                              ...p,
                              gallery: (p.gallery || []).filter((_, i) => i !== idx),
                            }))
                          }
                          aria-label="Retirer cette photo"
                          style={{
                            position: 'absolute',
                            top: 2,
                            right: 2,
                            width: 20,
                            height: 20,
                            borderRadius: '50%',
                            border: 'none',
                            background: 'rgba(15,20,30,0.75)',
                            color: '#fff',
                            fontSize: '0.7rem',
                            cursor: 'pointer',
                            display: 'grid',
                            placeItems: 'center',
                          }}
                        >
                          ×
                        </button>
                      </div>
                    ))}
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
                      style={{ gridTemplateColumns: '1fr 110px auto', gap: 8, alignItems: 'center' }}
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
                      <button
                        type="button"
                        disabled={editProductModal.variants.length <= 1}
                        title="Supprimer cette variante"
                        className="btn btn-sm btn-outline-light"
                        style={{ color: 'var(--status-danger)', padding: '6px 8px' }}
                        onClick={() =>
                          setEditProductModal((p) => ({
                            ...p,
                            variants: p.variants.filter((_, i) => i !== idx),
                          }))
                        }
                      >
                        <Trash2 size={14} />
                      </button>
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
        </div>,
        document.body
      )}

      {activeTab === 'spots' && (() => {
        const pendingSpots = adminSpots.filter((s) => s.status === 'pending');
        const approvedSpots = adminSpots.filter(
          (s) =>
            s.status === 'approved' &&
            (!spotSearch.trim() ||
              (s.name || '').toLowerCase().includes(spotSearch.trim().toLowerCase()) ||
              (s.activities || '').toLowerCase().includes(spotSearch.trim().toLowerCase()))
        );

        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            {/* Ajout rapide GPS Encadrant / Admin */}
            <div className="card card-offwhite">
              <div className="flex-between mb-2" style={{ flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <div className="eyebrow eyebrow--light">Terrain · Ajout rapide</div>
                  <h2 className="display-md mt-1">Ajouter un spot à ma position (GPS)</h2>
                </div>
                <button
                  type="button"
                  onClick={handleAdminGeolocate}
                  disabled={spotGeoLoading}
                  className="btn btn-sm btn-dark"
                >
                  <Crosshair size={14} />
                  <span>{spotGeoLoading ? 'Localisation...' : 'Me géolocaliser ici'}</span>
                </button>
              </div>

              <form onSubmit={handleAdminCreateSpot} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="grid grid-3" style={{ gap: 10 }}>
                  <label className="field">
                    <span className="field-label">Nom du spot *</span>
                    <input
                      className="input"
                      required
                      placeholder="Ex: Antigone - Murets"
                      value={newSpotForm.name}
                      onChange={(e) => setNewSpotForm((p) => ({ ...p, name: e.target.value }))}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">Latitude</span>
                    <input
                      className="input font-mono"
                      required
                      value={newSpotForm.lat}
                      onChange={(e) => setNewSpotForm((p) => ({ ...p, lat: e.target.value }))}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">Longitude</span>
                    <input
                      className="input font-mono"
                      required
                      value={newSpotForm.lng}
                      onChange={(e) => setNewSpotForm((p) => ({ ...p, lng: e.target.value }))}
                    />
                  </label>
                </div>

                <div className="grid grid-2" style={{ gap: 10 }}>
                  <label className="field">
                    <span className="field-label">Ce qu’on peut y faire</span>
                    <input
                      className="input"
                      placeholder="Ex: Sauts de précision, passe-murailles, barres..."
                      value={newSpotForm.activities}
                      onChange={(e) => setNewSpotForm((p) => ({ ...p, activities: e.target.value }))}
                    />
                  </label>
                  <label className="field">
                    <span className="field-label">Catégorie</span>
                    <select
                      className="select"
                      value={newSpotForm.category}
                      onChange={(e) => setNewSpotForm((p) => ({ ...p, category: e.target.value }))}
                    >
                      <option value="spots">Spot d’entraînement</option>
                      <option value="voyages">Voyage AMP</option>
                    </select>
                  </label>
                </div>

                <div className="grid grid-2" style={{ gap: 10, alignItems: 'end' }}>
                  <label className="field">
                    <span className="field-label">Petit descriptif</span>
                    <input
                      className="input"
                      placeholder="Accès tram, revêtement, précautions..."
                      value={newSpotForm.description}
                      onChange={(e) => setNewSpotForm((p) => ({ ...p, description: e.target.value }))}
                    />
                  </label>
                  <div className="field">
                    <span className="field-label">Photo du spot (optionnel)</span>
                    <label className="btn btn-sm btn-outline-light" style={{ cursor: 'pointer', alignSelf: 'flex-start' }}>
                      <Upload size={14} />
                      <span>{adminSpotPhotoFile ? adminSpotPhotoFile.name : 'Choisir une photo'}</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        style={{ display: 'none' }}
                        onChange={(e) => setAdminSpotPhotoFile(e.target.files?.[0] || null)}
                      />
                    </label>
                  </div>
                </div>

                <div>
                  <button type="submit" disabled={savingNewSpot} className="btn btn-primary btn-sm">
                    <Plus size={14} />
                    <span>{savingNewSpot ? 'Publication...' : 'Publier immédiatement sur la carte'}</span>
                  </button>
                </div>
              </form>
            </div>

            {/* Propositions des membres en attente de review */}
            <div className="card card-offwhite">
              <div className="flex-between mb-2">
                <h3 className="display-md" style={{ fontSize: '1.12rem' }}>
                  Propositions des membres à valider ({pendingSpots.length})
                </h3>
              </div>
              {pendingSpots.length === 0 ? (
                <div className="text-muted-light" style={{ fontSize: '0.88rem' }}>
                  Aucune proposition en attente de validation.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {pendingSpots.map((sp) => (
                    <div
                      key={sp.id}
                      className="card card-light"
                      style={{ padding: 14, display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}
                    >
                      <div>
                        <div className="flex-row" style={{ gap: 8 }}>
                          <span className="badge badge-warning">En attente</span>
                          <strong>{sp.name}</strong>
                          {sp.submitted_by_name && (
                            <span className="text-muted-light" style={{ fontSize: '0.8rem' }}>
                              par {sp.submitted_by_name}
                            </span>
                          )}
                        </div>
                        {sp.activities && (
                          <div className="text-accent-light mt-1" style={{ fontSize: '0.84rem', fontWeight: 600 }}>
                            {sp.activities}
                          </div>
                        )}
                        {sp.desc && (
                          <div className="text-muted-light" style={{ fontSize: '0.84rem' }}>
                            {sp.desc}
                          </div>
                        )}
                        <div className="font-mono text-muted-light mt-1" style={{ fontSize: '0.74rem' }}>
                          GPS : {Array.isArray(sp.coords) ? `${sp.coords[0]}, ${sp.coords[1]}` : '-'}
                        </div>
                        {sp.image_url && (
                          <img
                            src={sp.image_url}
                            alt={sp.name}
                            style={{ width: 160, height: 90, objectFit: 'cover', borderRadius: 8, marginTop: 8, border: '1px solid var(--border-light)' }}
                          />
                        )}
                      </div>
                      <div className="flex-row" style={{ gap: 8 }}>
                        <button
                          type="button"
                          onClick={() => handleReviewSpot(sp.db_id, 'approved')}
                          className="btn btn-sm btn-primary"
                        >
                          <CheckCircle2 size={14} />
                          <span>Approuver &amp; Publier</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReviewSpot(sp.db_id, 'rejected')}
                          className="btn btn-sm btn-outline-light"
                          style={{ color: '#DC2626' }}
                        >
                          <X size={14} />
                          <span>Refuser</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Liste des spots publiés */}
            <div className="card card-offwhite">
              <div className="flex-between mb-2" style={{ flexWrap: 'wrap', gap: 10 }}>
                <h3 className="display-md" style={{ fontSize: '1.12rem' }}>
                  Points publiés sur la carte ({approvedSpots.length})
                </h3>
                <input
                  type="search"
                  className="input"
                  style={{ maxWidth: 260, padding: '6px 10px' }}
                  placeholder="Filtrer les spots..."
                  value={spotSearch}
                  onChange={(e) => setSpotSearch(e.target.value)}
                />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 380, overflowY: 'auto' }}>
                {approvedSpots.map((sp) => (
                  <div
                    key={sp.id}
                    className="card card-light"
                    style={{ padding: '10px 12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div className="flex-row" style={{ gap: 8 }}>
                        <span className="badge badge-accent-light">
                          {sp.category === 'voyages' ? 'Voyage' : 'Spot'}
                        </span>
                        <strong>{sp.name}</strong>
                      </div>
                      {(sp.activities || sp.desc) && (
                        <div className="text-muted-light" style={{ fontSize: '0.8rem', marginTop: 2 }}>
                          {[sp.activities, sp.desc].filter(Boolean).join(' · ')}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteSpot(sp.db_id)}
                      className="btn btn-sm btn-outline-light"
                      style={{ color: '#DC2626', flexShrink: 0 }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        );
      })()}

      {activeTab === 'account' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20, maxWidth: 860 }}>
          <div className="card card-offwhite flex-between" style={{ gap: 16, flexWrap: 'wrap', padding: 20 }}>
            <div className="flex-row" style={{ gap: 16 }}>
              <div
                style={{
                  width: 68,
                  height: 68,
                  borderRadius: '50%',
                  overflow: 'hidden',
                  backgroundColor: 'var(--bg-obsidian, #111)',
                  color: '#fff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 700,
                  fontSize: '1.3rem',
                  border: '2px solid var(--accent)',
                  flexShrink: 0,
                }}
              >
                {user?.avatar_url ? (
                  <img
                    src={user.avatar_url}
                    alt={accountProfile.first_name}
                    style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center top' }}
                  />
                ) : (
                  <span>
                    {(accountProfile.first_name?.[0] || '') + (accountProfile.last_name?.[0] || '')}
                  </span>
                )}
              </div>
              <div>
                <h2 className="display-md" style={{ margin: 0 }}>
                  {accountProfile.first_name} {accountProfile.last_name}
                </h2>
                <div className="text-muted-light font-mono" style={{ fontSize: '0.82rem', marginTop: 2 }}>
                  {user?.email} · Rôle : {role}
                </div>
              </div>
            </div>

            <div className="flex-row" style={{ gap: 8 }}>
              <label className="btn btn-sm btn-outline-light" style={{ cursor: 'pointer', margin: 0 }}>
                <Upload size={14} />
                <span>{accountBusy ? 'Envoi...' : user?.avatar_url ? 'Changer ma photo' : 'Ajouter ma photo'}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  style={{ display: 'none' }}
                  disabled={accountBusy}
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setAccountBusy(true);
                    try {
                      const fd = new FormData();
                      fd.append('file', file);
                      await api.upload('/api/auth/avatar', fd);
                      await refreshAuth();
                      setFeedback({ type: 'success', text: 'Photo de profil mise à jour.' });
                    } catch (err) {
                      setFeedback({ type: 'danger', text: err.message });
                    } finally {
                      setAccountBusy(false);
                      e.target.value = '';
                    }
                  }}
                />
              </label>
              {user?.avatar_url && (
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  disabled={accountBusy}
                  onClick={async () => {
                    setAccountBusy(true);
                    try {
                      await api.del('/api/auth/avatar');
                      await refreshAuth();
                      setFeedback({ type: 'success', text: 'Photo de profil supprimée.' });
                    } catch (err) {
                      setFeedback({ type: 'danger', text: err.message });
                    } finally {
                      setAccountBusy(false);
                    }
                  }}
                  title="Supprimer la photo"
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-2" style={{ gap: 20, alignItems: 'start' }}>
            <form
              className="card card-offwhite"
              style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
              onSubmit={async (e) => {
                e.preventDefault();
                setAccountBusy(true);
                try {
                  await api.put('/api/auth/profile', accountProfile);
                  await refreshAuth();
                  setFeedback({ type: 'success', text: 'Informations personnelles enregistrées.' });
                } catch (err) {
                  setFeedback({ type: 'danger', text: err.message });
                } finally {
                  setAccountBusy(false);
                }
              }}
            >
              <h3 className="display-md" style={{ fontSize: '1.1rem', margin: 0 }}>
                Mes informations de contact
              </h3>
              <label className="field">
                <span className="field-label">Prénom</span>
                <input
                  className="input"
                  required
                  value={accountProfile.first_name}
                  onChange={(e) => setAccountProfile((p) => ({ ...p, first_name: e.target.value }))}
                />
              </label>
              <label className="field">
                <span className="field-label">Nom</span>
                <input
                  className="input"
                  required
                  value={accountProfile.last_name}
                  onChange={(e) => setAccountProfile((p) => ({ ...p, last_name: e.target.value }))}
                />
              </label>
              <label className="field">
                <span className="field-label">Téléphone</span>
                <input
                  className="input"
                  value={accountProfile.phone}
                  onChange={(e) => setAccountProfile((p) => ({ ...p, phone: e.target.value }))}
                />
              </label>
              <button type="submit" disabled={accountBusy} className="btn btn-primary btn-sm" style={{ alignSelf: 'flex-start' }}>
                <Save size={14} />
                <span>Enregistrer mes infos</span>
              </button>
            </form>

            <form
              className="card card-offwhite"
              style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
              onSubmit={async (e) => {
                e.preventDefault();
                if (accountPw.next.length < 8) {
                  setFeedback({ type: 'danger', text: 'Le nouveau mot de passe doit contenir au moins 8 caractères.' });
                  return;
                }
                if (accountPw.next !== accountPw.confirm) {
                  setFeedback({ type: 'danger', text: 'Les deux nouveaux mots de passe ne correspondent pas.' });
                  return;
                }
                setAccountBusy(true);
                try {
                  await api.put('/api/auth/password', {
                    current_password: accountPw.current,
                    new_password: accountPw.next,
                  });
                  setAccountPw({ current: '', next: '', confirm: '' });
                  setFeedback({ type: 'success', text: 'Mot de passe mis à jour.' });
                } catch (err) {
                  setFeedback({ type: 'danger', text: err.message });
                } finally {
                  setAccountBusy(false);
                }
              }}
            >
              <h3 className="display-md" style={{ fontSize: '1.1rem', margin: 0 }}>
                Sécurité &amp; Mot de passe
              </h3>
              <label className="field">
                <span className="field-label">Mot de passe actuel</span>
                <input
                  type="password"
                  className="input"
                  required
                  value={accountPw.current}
                  onChange={(e) => setAccountPw((p) => ({ ...p, current: e.target.value }))}
                />
              </label>
              <label className="field">
                <span className="field-label">Nouveau mot de passe (min. 8 caractères)</span>
                <input
                  type="password"
                  className="input"
                  minLength={8}
                  required
                  value={accountPw.next}
                  onChange={(e) => setAccountPw((p) => ({ ...p, next: e.target.value }))}
                />
              </label>
              <label className="field">
                <span className="field-label">Confirmer le nouveau mot de passe</span>
                <input
                  type="password"
                  className="input"
                  minLength={8}
                  required
                  value={accountPw.confirm}
                  onChange={(e) => setAccountPw((p) => ({ ...p, confirm: e.target.value }))}
                />
              </label>
              <div className="flex-between" style={{ gap: 10, flexWrap: 'wrap' }}>
                <button type="submit" disabled={accountBusy} className="btn btn-primary btn-sm">
                  <Save size={14} />
                  <span>Mettre à jour le mot de passe</span>
                </button>
                <a href="/espace-membre?tab=security" className="btn btn-outline-light btn-sm">
                  <span>Gérer la 2FA / Mes adhésions</span>
                </a>
              </div>
            </form>
          </div>
        </div>
      )}

    </AppShell>
  );
}
