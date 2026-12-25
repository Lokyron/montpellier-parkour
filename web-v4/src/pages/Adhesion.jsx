import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  Tag,
  AlertCircle,
  UserCheck,
  Users,
  Upload,
  FileText,
  Download,
  Camera,
  HeartPulse,
  ShieldCheck,
  LogIn,
  AlertTriangle,
  Lock,
  ShoppingBag,
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { COURSE_GROUPS, INCLUDED_KIT, RELATIONSHIP_OPTIONS } from '../data/ampData';
import { useSiteContent } from '../context/SiteContentContext';

const HEALTH_QUESTIONS = [
  'Un membre de votre famille est-il décédé subitement d’une cause cardiaque ou inexpliquée ?',
  'Avez-vous ressenti une douleur dans la poitrine, des palpitations ou un essoufflement inhabituel à l’effort ?',
  'Avez-vous déjà eu un malaise, une perte de connaissance ou une chute liée à un vertige ?',
  'Avez-vous un traitement médical régulier pour une pathologie chronique (asthme, diabète, épilepsie...) ?',
  'Avez-vous subi une opération chirurgicale au cours des 12 derniers mois ?',
  'Souffrez-vous d’une douleur articulaire, ligamentaire ou musculaire persistante (chevilles, genoux, dos, poignets) ?',
  'Votre médecin vous a-t-il déjà déconseillé ou restreint la pratique d’une activité sportive ?',
  'Ressentez-vous une fatigue inhabituelle, une baisse de forme prolongée ou des troubles du sommeil ?',
  'Avez-vous besoin d’un avis médical complémentaire avant de pratiquer les sauts et réceptions du Parkour ?',
];

const SLUG_ALIASES = {
  '15-plus-debutant': '15-debutant',
  '15-plus-avance': '15-avance',
};

function normalizeGroupSlug(slug) {
  return SLUG_ALIASES[slug] || slug;
}

function computeAgeFromBirthDate(birthDateStr) {
  if (!birthDateStr) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(birthDateStr).trim());
  const dob = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : new Date(birthDateStr);
  if (Number.isNaN(dob.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const m = today.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) {
    age -= 1;
  }
  return age;
}

export default function Adhesion() {
  const { content } = useSiteContent();
  const adh = content.adhesion || {};
  const [searchParams] = useSearchParams();
  const { isAuthenticated, user, register, refresh: refreshAuth } = useAuth();
  const { addMembershipItem, openDrawer } = useCart();

  const explicitGroupParam = searchParams.get('group');
  const hasExplicitGroup = Boolean(explicitGroupParam);
  const initialGroupParam = explicitGroupParam
    ? normalizeGroupSlug(explicitGroupParam)
    : normalizeGroupSlug(COURSE_GROUPS[0].id);
  const initialCategory = initialGroupParam.startsWith('10-14') ? 'enfant' : 'adulte';

  const [ageTrack, setAgeTrack] = useState(initialCategory); // 'enfant' (10-14) | 'adulte' (+15)
  const [selectedGroupId, setSelectedGroupId] = useState(initialGroupParam);
  const [adultMajority, setAdultMajority] = useState('majeur'); // 'mineur_15_17' | 'majeur'

  const [participantFirstName, setParticipantFirstName] = useState('');
  const [participantLastName, setParticipantLastName] = useState('');
  const [birthDate, setBirthDate] = useState('');

  // Mandatory Account Gate (Theme 4 rule)
  const [gateFirstName, setGateFirstName] = useState('');
  const [gateLastName, setGateLastName] = useState('');
  const [gateEmail, setGateEmail] = useState('');
  const [gatePhone, setGatePhone] = useState('');
  const [gateBirthDate, setGateBirthDate] = useState('');
  const [gateGender, setGateGender] = useState('');
  const [gatePassword, setGatePassword] = useState('');
  const [gatePasswordConfirm, setGatePasswordConfirm] = useState('');
  const [gateError, setGateError] = useState('');
  const [gateLoading, setGateLoading] = useState(false);

  // Promo / Pass'Sport
  const [passSportCode, setPassSportCode] = useState('');
  const [promoCode, setPromoCode] = useState('');
  const [promoResult, setPromoResult] = useState(null);
  const [promoError, setPromoError] = useState('');
  const [validatingPromo, setValidatingPromo] = useState(false);

  // Required & optional adhesion fields
  const [droitImageChoice, setDroitImageChoice] = useState('accept'); // 'accept' | 'refuse'
  const [rgpdAccepted, setRgpdAccepted] = useState(false);
  const [healthAnswers, setHealthAnswers] = useState(() =>
    HEALTH_QUESTIONS.map(() => 'non')
  );
  const [files, setFiles] = useState({
    reglement: null,
    rc: null,
    photo: null,
    medical: null,
    pass_sport: null,
  });
  const [fileError, setFileError] = useState('');

  const [dbGroups, setDbGroups] = useState([]);
  const [stripePassFees, setStripePassFees] = useState(false);
  const [activeCampaign, setActiveCampaign] = useState(null);
  const [minors, setMinors] = useState([]);
  const [beneficiaryKey, setBeneficiaryKey] = useState('self'); // 'self' | 'minor:<id>' | 'new_minor'
  const [selectedMinorId, setSelectedMinorId] = useState(null);
  const [emergencyContactName, setEmergencyContactName] = useState('');
  const [emergencyContactPhone, setEmergencyContactPhone] = useState('');
  const [parentRelationship, setParentRelationship] = useState('');
  const [emergencyContactRelationship, setEmergencyContactRelationship] = useState('');
  const [ageLockWarning, setAgeLockWarning] = useState('');
  const [gender, setGender] = useState('');
  const [calculatorOptions, setCalculatorOptions] = useState([
    { id: 'tshirt-amp', label: 'T-shirt officiel AMP', price_cents: 2000, has_sizes: true, active: true },
  ]);
  const [selectedOptionIds, setSelectedOptionIds] = useState(() => {
    const raw = searchParams.get('options');
    if (raw) return raw.split(',').filter(Boolean);
    return searchParams.get('tshirt') === '1' ? ['tshirt-amp'] : [];
  });
  const [tshirtSize, setTshirtSize] = useState('M');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [dossierCreated, setDossierCreated] = useState(null);
  const [uploadedSummary, setUploadedSummary] = useState([]);

  useEffect(() => {
    api
      .get('/api/public/overview')
      .then((res) => {
        if (Array.isArray(res?.course_groups)) {
          setDbGroups(res.course_groups);
        }
        if (Array.isArray(res?.settings?.calculator_config?.options)) {
          setCalculatorOptions(res.settings.calculator_config.options);
        }
        if (res?.settings?.stripe_pass_fees !== undefined) {
          setStripePassFees(Boolean(res.settings.stripe_pass_fees));
        }
        if (res?.active_campaign) {
          setActiveCampaign(res.active_campaign);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!isAuthenticated) {
      setMinors([]);
      return;
    }
    api
      .get('/api/minors')
      .then((res) => {
        setMinors(res?.minors || []);
      })
      .catch(() => setMinors([]));
  }, [isAuthenticated]);

  const isMinorParticipant =
    ageTrack === 'enfant' || (ageTrack === 'adulte' && adultMajority === 'mineur_15_17');
  const isAdult18Plus = ageTrack === 'adulte' && adultMajority === 'majeur';

  const handleBeneficiaryChange = (key) => {
    setBeneficiaryKey(key);
    setAgeLockWarning('');
    if (key === 'self') {
      setSelectedMinorId(null);
      setParticipantFirstName(user?.firstName || user?.first_name || '');
      setParticipantLastName(user?.lastName || user?.last_name || '');
      setBirthDate(user?.birth_date || '');
      setGender(user?.gender || '');
      setEmergencyContactName('');
      setEmergencyContactPhone('');
      setParentRelationship('');
      setEmergencyContactRelationship('');
      return;
    }
    if (key === 'new_minor') {
      setSelectedMinorId(null);
      setParticipantFirstName('');
      setParticipantLastName('');
      setBirthDate('');
      setGender('');
      setEmergencyContactName('');
      setEmergencyContactPhone('');
      setParentRelationship('');
      setEmergencyContactRelationship('');
      return;
    }
    if (key.startsWith('minor:')) {
      const idStr = key.slice('minor:'.length);
      const found = minors.find((m) => String(m.id) === idStr);
      if (found) {
        setSelectedMinorId(found.id);
        setParticipantFirstName(found.first_name || '');
        setParticipantLastName(found.last_name || '');
        setBirthDate(found.birth_date || '');
        setGender(found.gender || '');
        setEmergencyContactName(found.emergency_contact_name || '');
        setEmergencyContactPhone(found.emergency_contact_phone || '');
        setParentRelationship(found.parent_relationship || '');
        setEmergencyContactRelationship(found.emergency_contact_relationship || '');
      }
    }
  };

  useEffect(() => {
    if (user && beneficiaryKey === 'self') {
      setParticipantFirstName((prev) => prev || user.firstName || user.first_name || '');
      setParticipantLastName((prev) => prev || user.lastName || user.last_name || '');
      if (user.birth_date) {
        setBirthDate((prev) => prev || user.birth_date);
      }
      if (user.gender) {
        setGender((prev) => prev || user.gender);
      }
    }
  }, [user, beneficiaryKey]);

  const participantAge = useMemo(() => computeAgeFromBirthDate(birthDate), [birthDate]);
  const requiredTrackForAge = useMemo(() => {
    if (participantAge === null) return null;
    if (participantAge < 10) return 'too_young';
    return participantAge <= 14 ? 'enfant' : 'adulte';
  }, [participantAge]);

  const mergedGroups = useMemo(() => {
    if (dbGroups.length === 0) {
      return COURSE_GROUPS.map((g) => {
        const normalizedId = normalizeGroupSlug(g.id);
        return {
          ...g,
          id: normalizedId,
          slug: normalizedId,
          dbId: null,
          priceCents: (Number(g.priceEur) || 0) * 100,
        };
      });
    }

    return dbGroups.map((dbG) => {
      const fallback = COURSE_GROUPS.find(
        (c) =>
          normalizeGroupSlug(c.id) === dbG.slug ||
          (c.ageCategory === dbG.age_category &&
            c.level.toLowerCase() === String(dbG.level || '').toLowerCase())
      );
      const sessions =
        Array.isArray(dbG.schedule) && dbG.schedule.length > 0
          ? dbG.schedule
          : fallback?.sessions || [];
      const priceCents = Number(dbG.annual_price_cents) || 0;
      return {
        id: dbG.slug || String(dbG.id),
        dbId: dbG.id,
        slug: dbG.slug || String(dbG.id),
        ageCategory: dbG.age_category || fallback?.ageCategory || '+15 ans',
        level: dbG.level || fallback?.level || '',
        title: dbG.name || fallback?.title || `${dbG.age_category} - ${dbG.level}`,
        priceEur: Number((priceCents / 100).toFixed(2)),
        priceCents,
        summary: dbG.description || fallback?.summary || '',
        sessions,
        image: fallback?.image || '/assets/official/activite-cours.webp',
      };
    });
  }, [dbGroups]);

  // Auto-select compatible category & group as soon as birthDate gives a valid age (>= 10)
  useEffect(() => {
    if (participantAge === null || participantAge < 10) return;
    const targetTrack = participantAge <= 14 ? 'enfant' : 'adulte';
    if (ageTrack !== targetTrack) {
      setAgeTrack(targetTrack);
      setPromoResult(null);
      const firstForTrack = mergedGroups.find((g) =>
        targetTrack === 'enfant' ? g.ageCategory === '10-14 ans' : g.ageCategory !== '10-14 ans'
      );
      if (firstForTrack) setSelectedGroupId(firstForTrack.id);
    }
    setAgeLockWarning('');
  }, [participantAge, ageTrack, mergedGroups]);

  // Sync majority automatically if birthDate is filled on adult track
  useEffect(() => {
    if (ageTrack !== 'adulte' || !birthDate) return;
    const age = computeAgeFromBirthDate(birthDate);
    if (age !== null) {
      setAdultMajority(age >= 18 ? 'majeur' : 'mineur_15_17');
    }
  }, [ageTrack, birthDate]);

  const availableGroups = useMemo(() => {
    return mergedGroups.filter((g) =>
      ageTrack === 'enfant' ? g.ageCategory === '10-14 ans' : g.ageCategory !== '10-14 ans'
    );
  }, [mergedGroups, ageTrack]);

  const selectedGroup =
    availableGroups.find(
      (g) => g.id === selectedGroupId || String(g.dbId) === String(selectedGroupId)
    ) ||
    availableGroups[0] ||
    mergedGroups[0];

  const enfantPriceLabel = useMemo(() => {
    const prices = mergedGroups
      .filter((g) => g.ageCategory === '10-14 ans')
      .map((g) => g.priceEur);
    if (prices.length === 0) return '180 € / an';
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    return min === max ? `${min} € / an` : `${min} € à ${max} € / an`;
  }, [mergedGroups]);

  const adultePriceLabel = useMemo(() => {
    const prices = mergedGroups
      .filter((g) => g.ageCategory !== '10-14 ans')
      .map((g) => g.priceEur);
    if (prices.length === 0) return '160 € à 180 € / an';
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    return min === max ? `${min} € / an` : `${min} € à ${max} € / an`;
  }, [mergedGroups]);

  const isEnfantLocked =
    requiredTrackForAge === 'adulte' || requiredTrackForAge === 'too_young';
  const isAdulteLocked =
    requiredTrackForAge === 'enfant' || requiredTrackForAge === 'too_young';

  const handleTrackChange = (track) => {
    if (
      (track === 'enfant' && isEnfantLocked) ||
      (track === 'adulte' && isAdulteLocked)
    ) {
      if (requiredTrackForAge === 'too_young') {
        setAgeLockWarning(
          `Âge détecté : ${participantAge} ans. Les cours sont accessibles à partir de 10 ans. Seul un administrateur peut accorder une dérogation et changer le groupe.`
        );
      } else {
        setAgeLockWarning(
          `Ce groupe est verrouillé pour l’âge renseigné (${participantAge} ans : catégorie ${
            participantAge <= 14 ? 'Enfant 10-14 ans' : 'Adulte +15 ans'
          } requise). Seul un administrateur peut changer le groupe par dérogation.`
        );
      }
      return;
    }
    setAgeLockWarning('');
    setAgeTrack(track);
    setPromoResult(null);
    const firstForTrack = mergedGroups.find((g) =>
      track === 'enfant' ? g.ageCategory === '10-14 ans' : g.ageCategory !== '10-14 ans'
    );
    if (firstForTrack) setSelectedGroupId(firstForTrack.id);
  };

  const activeOptions = calculatorOptions.filter((o) => o.active !== false);
  const chosenOptions = activeOptions.filter((o) => selectedOptionIds.includes(o.id));
  const toggleOption = (optId) => {
    setSelectedOptionIds((prev) =>
      prev.includes(optId) ? prev.filter((id) => id !== optId) : [...prev, optId]
    );
  };
  const groupPrice = selectedGroup?.priceEur ?? 0;
  const optionsPrice = chosenOptions.reduce((sum, o) => sum + (Number(o.price_cents) || 0) / 100, 0);
  const basePrice = groupPrice + optionsPrice;
  const discountEur = promoResult?.discountEur ?? 0;
  const netPriceCents = Math.max(0, Math.round(basePrice * 100) - Math.round(discountEur * 100));
  const stripeFeeCents = promoResult
    ? promoResult.stripeFeeCents ?? 0
    : stripePassFees && netPriceCents > 0
    ? Math.round(netPriceCents * 0.015) + 25
    : 0;
  const stripeFeeEur = Number((stripeFeeCents / 100).toFixed(2));
  const finalPrice = Number(((netPriceCents + stripeFeeCents) / 100).toFixed(2));
  const hasHealthYes = healthAnswers.some((ans) => ans === 'oui');

  const MAX_FILE_BYTES = 10 * 1024 * 1024;
  const handleFileChange = (key, fileObj) => {
    if (fileObj && fileObj.size > MAX_FILE_BYTES) {
      setFileError(
        `Le fichier « ${fileObj.name} » dépasse la taille maximale autorisée de 10 Mo.`
      );
      return;
    }
    setFileError('');
    setFiles((prev) => ({ ...prev, [key]: fileObj || null }));
  };

  const handleHealthAnswer = (idx, value) => {
    setHealthAnswers((prev) => prev.map((item, i) => (i === idx ? value : item)));
  };

  const handleDownloadHealthForm = () => {
    const content = [
      'ASSOCIATION MONTPELLIER PARKOUR (AMP) - QUESTIONNAIRE DE SANTE',
      '================================================================',
      '',
      'Ce questionnaire est confidentiel. En cas de reponse OUI a au moins une question,',
      'un avis medical est recommande.',
      '',
      ...HEALTH_QUESTIONS.map((q, i) => `${i + 1}. ${q}  [ ] OUI   [ ] NON`),
      '',
      'Date : ____ / ____ / ________',
      'Signature (ou representant legal) :',
    ].join('\n');

    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'AMP-Questionnaire-de-Sante.txt';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const validateCodes = async (nextPassSport, nextPromo, { silent = false } = {}) => {
    const cleanedPassSport = String(nextPassSport ?? passSportCode).trim().toUpperCase();
    const cleanedPromo = String(nextPromo ?? promoCode).trim().toUpperCase();
    if (!cleanedPassSport && !cleanedPromo) {
      setPromoResult(null);
      setPromoError('');
      return;
    }
    if (!silent) {
      setValidatingPromo(true);
      setPromoError('');
    }

    try {
      const res = await api.post('/api/promos/validate', {
        pass_sport_code: cleanedPassSport || undefined,
        promo_code: cleanedPromo || undefined,
        group_id: selectedGroup?.dbId || undefined,
        context: 'membership',
        base_price_cents: Math.round(basePrice * 100),
      });
      const discountCents = res.discount_cents ?? 0;
      const appliedPromos = res.applied_promos || [];
      const aidPromo = appliedPromos.find(
        (p) => p.kind === 'pass_sport' || p.kind === 'coup_de_pouce'
      );
      const regularPromo = appliedPromos.find((p) => p.kind === 'promo');
      setPromoResult({
        codes: appliedPromos.map((p) => p.code),
        appliedPromos,
        passSportCode: aidPromo?.code || (cleanedPassSport || null),
        promoCode: regularPromo?.code || (cleanedPromo || null),
        discountEur: Number((discountCents / 100).toFixed(2)),
        discountCents,
        stripeFeeCents: res.stripe_fee_cents ?? 0,
        finalPriceCents: res.final_price_cents ?? Math.round(basePrice * 100),
      });
      setPromoError('');
    } catch (err) {
      setPromoResult(null);
      setPromoError(err.message || 'Code invalide ou expiré.');
    } finally {
      if (!silent) setValidatingPromo(false);
    }
  };

  const handleValidatePromo = () => validateCodes(passSportCode, promoCode);

  useEffect(() => {
    if (!promoResult) return;
    const activePass = promoResult.passSportCode || '';
    const activePromo = promoResult.promoCode || '';
    if (!activePass && !activePromo) return;
    validateCodes(activePass, activePromo, { silent: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [basePrice, selectedGroup?.dbId]);

  const handleGateRegister = async (e) => {
    e.preventDefault();
    setGateError('');
    if (!gateFirstName.trim() || !gateLastName.trim() || !gateEmail.trim() || !gatePhone.trim() || !gateBirthDate || gatePassword.length < 8) {
      setGateError('Veuillez renseigner votre nom, prénom, e-mail, téléphone, date de naissance et un mot de passe (8 caractères min.).');
      return;
    }
    if (gatePassword !== gatePasswordConfirm) {
      setGateError('Les deux mots de passe ne correspondent pas.');
      return;
    }
    setGateLoading(true);
    try {
      await register({
        email: gateEmail.trim(),
        password: gatePassword,
        first_name: gateFirstName.trim(),
        last_name: gateLastName.trim(),
        phone: gatePhone.trim(),
        birth_date: gateBirthDate,
        gender: gateGender || undefined,
      });
    } catch (err) {
      setGateError(err?.message || 'Impossible de créer le compte.');
    } finally {
      setGateLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');

    if (participantAge !== null && participantAge < 10) {
      const msg =
        'L’âge minimum pour s’inscrire en ligne est de 10 ans. Seul un administrateur peut accorder une dérogation et modifier le groupe.';
      setAgeLockWarning(msg);
      setSubmitError(msg);
      return;
    }
    if (requiredTrackForAge && requiredTrackForAge !== ageTrack) {
      const msg =
        'Le groupe sélectionné est incompatible avec la date de naissance du pratiquant. Seul un administrateur peut changer le groupe par dérogation.';
      setAgeLockWarning(msg);
      setSubmitError(msg);
      return;
    }

    if (!files.reglement) {
      setSubmitError('Veuillez joindre le règlement intérieur paraphé et signé.');
      return;
    }
    if (!files.rc) {
      setSubmitError('Veuillez joindre votre attestation de responsabilité civile.');
      return;
    }
    if (!files.photo) {
      setSubmitError('Veuillez joindre une photo récente pour la reconnaissance interne.');
      return;
    }
    if (isAdult18Plus && !files.medical) {
      setSubmitError(
        'Pour les pratiquants majeurs (18 ans et plus), le certificat médical comportant la mention "apte à la pratique du parkour" est obligatoire.'
      );
      return;
    }
    if (hasHealthYes && !files.medical) {
      setSubmitError(
        'Suite à votre réponse "Oui" au questionnaire de santé, un véritable certificat médical comportant la mention "apte à la pratique du parkour" est obligatoire.'
      );
      return;
    }
    if (!rgpdAccepted) {
      setSubmitError(
        'Veuillez accepter le règlement intérieur et la politique de confidentialité (RGPD) avant de valider votre dossier.'
      );
      return;
    }

    setSubmitting(true);

    try {
      let minorId = selectedMinorId || null;
      if (!minorId && isMinorParticipant && beneficiaryKey !== 'self') {
        const minorRes = await api.post('/api/minors', {
          first_name: participantFirstName.trim(),
          last_name: participantLastName.trim(),
          birth_date: birthDate,
          gender: gender || undefined,
          parent_relationship: parentRelationship || undefined,
          emergency_contact_name: emergencyContactName.trim() || undefined,
          emergency_contact_phone: emergencyContactPhone.trim() || undefined,
          emergency_contact_relationship: emergencyContactRelationship || undefined,
        });
        minorId = minorRes?.minor?.id ?? null;
      }

      const appliedPromoCode = promoResult?.promoCode || null;
      const appliedPassSportCode = promoResult?.passSportCode || null;
      const appliedCodesLabel = promoResult?.codes?.length
        ? promoResult.codes.join(' + ')
        : appliedPassSportCode || appliedPromoCode || null;

      const res = await api.post('/api/memberships/apply', {
        group_id: selectedGroup?.dbId ?? selectedGroup?.id,
        minor_id: minorId,
        is_adult_practitioner: isAdult18Plus,
        birth_date: birthDate || undefined,
        gender: gender || undefined,
        parent_relationship:
          isMinorParticipant && beneficiaryKey !== 'self' && parentRelationship
            ? parentRelationship
            : undefined,
        emergency_contact_name: emergencyContactName.trim() || undefined,
        emergency_contact_phone: emergencyContactPhone.trim() || undefined,
        emergency_contact_relationship:
          isMinorParticipant && beneficiaryKey !== 'self' && emergencyContactRelationship
            ? emergencyContactRelationship
            : undefined,
        promo_code: appliedPromoCode || undefined,
        pass_sport_code: appliedPassSportCode || undefined,
        droit_image_consent: droitImageChoice === 'accept',
        health_questionnaire_answers: healthAnswers,
        selected_option_ids: selectedOptionIds,
        include_tshirt: selectedOptionIds.includes('tshirt-amp'),
        tshirt_size: chosenOptions.some((o) => o.has_sizes) ? tshirtSize : undefined,
      });

      const membershipId = res?.membership?.id || res?.dossier?.id;
      const uploadedList = [];

      if (membershipId) {
        const docsToUpload = [
          { type: 'reglement', file: files.reglement, label: 'Règlement intérieur paraphé et signé' },
          { type: 'rc', file: files.rc, label: 'Attestation de responsabilité civile' },
          { type: 'photo', file: files.photo, label: 'Photo de reconnaissance interne' },
        ];
        if (files.medical) {
          docsToUpload.push({
            type: 'medical',
            file: files.medical,
            label: 'Certificat médical (apte au parkour)',
          });
        }
        if (files.pass_sport) {
          docsToUpload.push({
            type: 'pass_sport',
            file: files.pass_sport,
            label: 'Justificatif Pass’Sport / Coup de Pouce',
          });
        }

        for (const item of docsToUpload) {
          const formData = new FormData();
          formData.append('membership_id', String(membershipId));
          formData.append('doc_type', item.type);
          formData.append('file', item.file);
          await api.upload('/api/documents/upload', formData);
          uploadedList.push(item.label);
        }
      }

      if (membershipId) {
        const finalCents =
          res?.pricing?.final_price_cents ??
          res?.membership?.final_price_cents ??
          Math.round(finalPrice * 100);
        const holdCents =
          discountEur > 0
            ? Math.round(basePrice * 100) + stripeFeeCents
            : finalCents;
        const participantFullName =
          `${participantFirstName} ${participantLastName}`.trim() ||
          `${user?.firstName || user?.first_name || ''} ${user?.lastName || user?.last_name || ''}`.trim() ||
          'Adhérent AMP';

        addMembershipItem({
          membershipId,
          groupName: selectedGroup.title,
          participantName: participantFullName,
          finalPriceCents: finalCents,
          holdAmountCents: holdCents,
          promoCode: appliedCodesLabel,
        });
      }

      if (!isMinorParticipant) {
        await refreshAuth().catch(() => {});
      }

      setUploadedSummary(uploadedList);
      setDossierCreated(res?.dossier || res?.membership || { id: membershipId || 'AMP-2026' });
    } catch (err) {
      if (err.status === 401) {
        setSubmitError(
          'Vous devez être connecté à votre compte AMP (parent ou pratiquant) pour enregistrer le dossier.'
        );
      } else if (err?.data?.code === 'AGE_GROUP_MISMATCH' || err?.message?.includes('AGE_GROUP_MISMATCH')) {
        const msg =
          err?.data?.error ||
          err.message ||
          'Le groupe choisi est incompatible avec la date de naissance du pratiquant. Seul un administrateur peut changer le groupe par dérogation.';
        setAgeLockWarning(msg);
        setSubmitError(msg);
      } else {
        setSubmitError(err.message || 'Erreur lors de la création du dossier.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <section className="page-hero">
        <div className="container">
          <div className="eyebrow">{adh.hero_eyebrow || 'Saison Sportive AMP'}</div>
          <h1 className="display-xl mt-2">{adh.hero_title || 'Adhésion en ligne'}</h1>
          <p className="page-hero__lead">{adh.hero_lead}</p>
        </div>
      </section>

      <section className="section band-light">
        <div className="container">
          {activeCampaign && !activeCampaign.is_open_now && (
            <div className="alert alert-warning mb-3">
              <AlertCircle size={18} style={{ flexShrink: 0 }} />
              <span>
                <strong>Inscriptions fermées pour la {activeCampaign.label} :</strong>{' '}
                {activeCampaign.opens_at
                  ? `période d’ouverture prévue du ${activeCampaign.opens_at} au ${activeCampaign.closes_at || '-'}.`
                  : 'les adhésions ne sont pas ouvertes actuellement.'}
              </span>
            </div>
          )}

          {!isAuthenticated && !dossierCreated ? (
            <div className="grid split-aside-grid" style={{ gap: 28, alignItems: 'start' }}>
              <div className="card card-offwhite" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                <div className="flex-between" style={{ flexWrap: 'wrap', gap: 10 }}>
                  <div>
                    <div className="eyebrow eyebrow--light">Étape 1 obligatoire</div>
                    <h2 className="display-md mt-1">Créez votre compte avant de démarrer</h2>
                  </div>
                  <Link
                    to="/connexion"
                    state={{ from: `/adhesion?group=${selectedGroup.id}` }}
                    className="btn btn-sm btn-outline-light"
                  >
                    <LogIn size={14} />
                    <span>Déjà un compte ? Me connecter</span>
                  </Link>
                </div>

                <div className="alert alert-info">
                  <ShieldCheck size={18} className="text-accent-light" style={{ flexShrink: 0 }} />
                  <span>
                    <strong>Pourquoi créer un compte d’abord ?</strong> Votre dossier est sauvegardé
                    automatiquement : si vous devez chercher une pièce justificative plus tard, vous
                    reprenez là où vous vous êtes arrêté et l’équipe AMP peut vous accompagner.
                  </span>
                </div>

                {gateError && (
                  <div className="alert alert-danger">
                    <AlertCircle size={18} style={{ flexShrink: 0 }} />
                    <span>{gateError}</span>
                  </div>
                )}

                <form onSubmit={handleGateRegister} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div className="grid grid-2" style={{ gap: 12 }}>
                    <label className="field">
                      <span className="field-label">Prénom (parent ou pratiquant majeur)</span>
                      <input
                        className="input"
                        required
                        value={gateFirstName}
                        onChange={(e) => setGateFirstName(e.target.value)}
                        placeholder="Lucas"
                      />
                    </label>
                    <label className="field">
                      <span className="field-label">Nom</span>
                      <input
                        className="input"
                        required
                        value={gateLastName}
                        onChange={(e) => setGateLastName(e.target.value)}
                        placeholder="Martin"
                      />
                    </label>
                  </div>

                  <div className="grid grid-2" style={{ gap: 12 }}>
                    <label className="field">
                      <span className="field-label">Adresse e-mail</span>
                      <input
                        type="email"
                        className="input"
                        required
                        value={gateEmail}
                        onChange={(e) => setGateEmail(e.target.value)}
                        placeholder="vous@exemple.fr"
                      />
                    </label>
                    <label className="field">
                      <span className="field-label">Téléphone</span>
                      <input
                        type="tel"
                        className="input"
                        required
                        value={gatePhone}
                        onChange={(e) => setGatePhone(e.target.value)}
                        placeholder="06 12 34 56 78"
                      />
                    </label>
                  </div>

                  <div className="grid grid-2" style={{ gap: 12 }}>
                    <label className="field">
                      <span className="field-label">Date de naissance</span>
                      <input
                        type="date"
                        className="input"
                        required
                        value={gateBirthDate}
                        onChange={(e) => setGateBirthDate(e.target.value)}
                      />
                    </label>
                    <label className="field">
                      <span className="field-label">Genre (optionnel)</span>
                      <select
                        className="select"
                        value={gateGender}
                        onChange={(e) => setGateGender(e.target.value)}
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
                        value={gatePassword}
                        onChange={(e) => setGatePassword(e.target.value)}
                        placeholder="Créer un mot de passe"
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
                        value={gatePasswordConfirm}
                        onChange={(e) => setGatePasswordConfirm(e.target.value)}
                        placeholder="Confirmer le mot de passe"
                      />
                    </label>
                  </div>

                  <button type="submit" disabled={gateLoading} className="btn btn-primary btn-lg">
                    <span>{gateLoading ? 'Création du compte...' : 'Créer mon compte et continuer l’inscription'}</span>
                  </button>
                </form>
              </div>

              <aside className="card card-warm accent-bar-top" style={{ position: 'sticky', top: 96 }}>
                {hasExplicitGroup ? (
                  <>
                    <div className="eyebrow eyebrow--light">Votre sélection</div>
                    <h3 className="display-md mt-1">{selectedGroup.title}</h3>
                    <div className="font-mono text-accent-light mt-1" style={{ fontSize: '1.15rem', fontWeight: 700 }}>
                      {basePrice} € / an
                    </div>
                    <p className="text-muted-light mt-2" style={{ fontSize: '0.88rem' }}>
                      {selectedGroup.summary}
                    </p>
                  </>
                ) : (
                  <>
                    <div className="eyebrow eyebrow--light">Parcours d&apos;inscription</div>
                    <h3 className="display-md mt-1">3 étapes simples</h3>
                    <ol style={{ margin: '12px 0 0 18px', display: 'flex', flexDirection: 'column', gap: 8, fontSize: '0.88rem', color: 'var(--text-on-light-muted)' }}>
                      <li><strong>Créez votre compte</strong> pour sauvegarder votre avancée.</li>
                      <li><strong>Choisissez votre groupe</strong> (10–14 ans ou +15 ans) à l&apos;étape suivante.</li>
                      <li><strong>Déposez vos pièces</strong> et appliquez vos aides (Pass&apos;Sport / Coup de Pouce).</li>
                    </ol>
                  </>
                )}
                <div className="mt-3" style={{ paddingTop: 14, borderTop: '1px solid var(--border-warm)' }}>
                  <div className="font-mono text-muted-light" style={{ fontSize: '0.75rem', marginBottom: 8 }}>
                    INCLUS DANS L’ADHÉSION
                  </div>
                  <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 6, fontSize: '0.85rem' }}>
                    {INCLUDED_KIT.map((k) => (
                      <li key={k} style={{ display: 'flex', gap: 8 }}>
                        <CheckCircle2 size={15} className="text-accent-light" style={{ flexShrink: 0, marginTop: 2 }} />
                        <span className="text-muted-light">{k}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </aside>
            </div>
          ) : dossierCreated ? (
            <div className="card card-offwhite" style={{ maxWidth: 700, margin: '0 auto' }}>
              <div className="alert alert-success">
                <CheckCircle2 size={20} style={{ flexShrink: 0 }} />
                <div>
                  <strong>Dossier d’adhésion enregistré !</strong> Votre demande pour{' '}
                  <strong>{selectedGroup.title}</strong> a bien été transmise à l’équipe AMP.
                </div>
              </div>

              <div className="mt-3" style={{ fontSize: '0.92rem' }}>
                <div>
                  <strong>Droit à l’image :</strong>{' '}
                  {droitImageChoice === 'accept' ? 'Accepté' : 'Refusé (sans impact sur l’inscription)'}
                </div>
                {uploadedSummary.length > 0 && (
                  <div className="mt-2">
                    <strong>Pièces transmises ({uploadedSummary.length}) :</strong>
                    <ul style={{ margin: '6px 0 0 18px' }}>
                      {uploadedSummary.map((doc) => (
                        <li key={doc}>{doc}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <div className="flex-row mt-3">
                <button type="button" onClick={openDrawer} className="btn btn-primary">
                  <ShoppingBag size={16} />
                  <span>Payer maintenant ({finalPrice} €)</span>
                </button>
                <Link to="/espace-membre" className="btn btn-outline-light">
                  <span>Suivre mon dossier dans l’Espace Membre</span>
                </Link>
                <Link to="/documents-et-rgpd" className="btn btn-outline-light">
                  <span>Documents officiels</span>
                </Link>
              </div>
            </div>
          ) : (
            <div
              className="grid split-aside-grid"
              style={{
                gap: 28,
                alignItems: 'start',
              }}
            >
              <form
                onSubmit={handleSubmit}
                className="card card-offwhite"
                style={{ display: 'flex', flexDirection: 'column', gap: 28 }}
              >
                {isAuthenticated && (
                  <div
                    className="card card-light"
                    style={{
                      padding: 16,
                      borderColor: 'var(--accent)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                    }}
                  >
                    <label className="field" style={{ margin: 0 }}>
                      <span className="field-label">Pour qui est cette adhésion ?</span>
                      <select
                        className="select"
                        value={beneficiaryKey}
                        onChange={(e) => handleBeneficiaryChange(e.target.value)}
                      >
                        <option value="self">
                          Pour moi-même ({user?.firstName || user?.first_name || ''}{' '}
                          {user?.lastName || user?.last_name || ''})
                        </option>
                        {minors.map((m) => (
                          <option key={m.id} value={`minor:${m.id}`}>
                            {m.first_name} {m.last_name} (Mineur enregistré)
                          </option>
                        ))}
                        <option value="new_minor">Un autre mineur (nouveau profil)</option>
                      </select>
                    </label>
                    <div className="text-muted-light" style={{ fontSize: '0.82rem' }}>
                      {selectedMinorId
                        ? 'Profil mineur existant sélectionné : les informations et le 2e contact d’urgence sont pré-remplis.'
                        : beneficiaryKey === 'new_minor'
                        ? 'Un nouveau profil mineur sera automatiquement rattaché à votre compte lors de la validation.'
                        : 'Les champs sont pré-remplis avec les informations de votre compte.'}
                    </div>
                  </div>
                )}

                {/* Step 1: Dynamic Group Category */}
                <div>
                  <div className="eyebrow eyebrow--light">Étape 1</div>
                  <h2 className="display-md mt-1">Catégorie de groupe</h2>
                  <div className="grid grid-2 mt-2" style={{ gap: 12 }}>
                    <button
                      type="button"
                      aria-disabled={isEnfantLocked}
                      onClick={() => handleTrackChange('enfant')}
                      className={`card ${ageTrack === 'enfant' ? 'card-offwhite' : 'card-light'}`}
                      style={{
                        textAlign: 'left',
                        padding: 16,
                        borderColor: ageTrack === 'enfant' ? 'var(--accent)' : undefined,
                        boxShadow: ageTrack === 'enfant' ? '0 0 0 2px var(--accent-tint-light)' : undefined,
                        opacity: isEnfantLocked ? 0.5 : 1,
                        cursor: isEnfantLocked ? 'not-allowed' : 'pointer',
                      }}
                    >
                      <div className="flex-between">
                        <Users size={18} className="text-accent-light" />
                        {isEnfantLocked && (
                          <span className="badge badge-neutral-light font-mono" style={{ fontSize: '0.7rem' }}>
                            <Lock size={11} style={{ marginRight: 4 }} />
                            Verrouillé
                          </span>
                        )}
                      </div>
                      <div className="font-display mt-1" style={{ textTransform: 'uppercase' }}>
                        Groupe Enfant (10-14 ans)
                      </div>
                      <div style={{ fontSize: '0.84rem', opacity: 0.8 }}>
                        Collégiens et jeunes pratiquants - {enfantPriceLabel}
                      </div>
                    </button>

                    <button
                      type="button"
                      aria-disabled={isAdulteLocked}
                      onClick={() => handleTrackChange('adulte')}
                      className={`card ${ageTrack === 'adulte' ? 'card-offwhite' : 'card-light'}`}
                      style={{
                        textAlign: 'left',
                        padding: 16,
                        borderColor: ageTrack === 'adulte' ? 'var(--accent)' : undefined,
                        boxShadow: ageTrack === 'adulte' ? '0 0 0 2px var(--accent-tint-light)' : undefined,
                        opacity: isAdulteLocked ? 0.5 : 1,
                        cursor: isAdulteLocked ? 'not-allowed' : 'pointer',
                      }}
                    >
                      <div className="flex-between">
                        <UserCheck size={18} className="text-accent-light" />
                        {isAdulteLocked && (
                          <span className="badge badge-neutral-light font-mono" style={{ fontSize: '0.7rem' }}>
                            <Lock size={11} style={{ marginRight: 4 }} />
                            Verrouillé
                          </span>
                        )}
                      </div>
                      <div className="font-display mt-1" style={{ textTransform: 'uppercase' }}>
                        Groupe Adulte (+15 ans)
                      </div>
                      <div style={{ fontSize: '0.84rem', opacity: 0.8 }}>
                        Lycéens (15-17 ans) &amp; Majeurs (+18 ans) - {adultePriceLabel}
                      </div>
                    </button>
                  </div>

                  {(ageLockWarning ||
                    requiredTrackForAge === 'too_young' ||
                    (requiredTrackForAge && requiredTrackForAge !== ageTrack)) && (
                    <div
                      className="alert alert-warning mt-2"
                      role="alert"
                      style={{
                        border: '1px solid #D97706',
                        background: 'rgba(217, 119, 6, 0.1)',
                        color: '#92400E',
                      }}
                    >
                      <AlertTriangle size={18} style={{ flexShrink: 0 }} />
                      <div style={{ fontSize: '0.88rem', lineHeight: 1.45 }}>
                        <strong>Restriction d&apos;âge :</strong>{' '}
                        {ageLockWarning ||
                          (requiredTrackForAge === 'too_young'
                            ? `Âge détecté : ${participantAge} ans. Les cours sont accessibles à partir de 10 ans. Seul un administrateur peut accorder une dérogation et changer le groupe.`
                            : `Ce groupe est bloqué pour l’âge renseigné (${participantAge} ans). Seul un administrateur peut changer le groupe par dérogation.`)}
                      </div>
                    </div>
                  )}

                  {/* Level selection for chosen track */}
                  <div className="grid grid-2 mt-2" style={{ gap: 12 }}>
                    {availableGroups.map((g) => {
                      const active = g.id === selectedGroup.id;
                      const isGroupLocked =
                        requiredTrackForAge === 'too_young' ||
                        (requiredTrackForAge && requiredTrackForAge !== ageTrack);
                      return (
                        <button
                          key={g.id}
                          type="button"
                          aria-disabled={isGroupLocked}
                          onClick={() => {
                            if (isGroupLocked) {
                              setAgeLockWarning(
                                requiredTrackForAge === 'too_young'
                                  ? `Âge détecté : ${participantAge} ans. Les cours sont accessibles à partir de 10 ans. Seul un administrateur peut accorder une dérogation.`
                                  : `Ce groupe est verrouillé pour l’âge renseigné (${participantAge} ans). Seul un administrateur peut changer le groupe par dérogation.`
                              );
                              return;
                            }
                            setSelectedGroupId(g.id);
                            setPromoResult(null);
                          }}
                          className={`card ${active ? 'card-offwhite' : 'card-light'}`}
                          style={{
                            textAlign: 'left',
                            padding: 16,
                            borderColor: active ? 'var(--accent)' : undefined,
                            boxShadow: active ? '0 0 0 2px var(--accent-tint-light)' : undefined,
                            opacity: isGroupLocked ? 0.5 : 1,
                            cursor: isGroupLocked ? 'not-allowed' : 'pointer',
                          }}
                        >
                          <div className="flex-between">
                            <span className="font-mono" style={{ fontSize: '0.78rem' }}>
                              {g.ageCategory}
                            </span>
                            <strong className="font-mono text-accent-light">{g.priceEur} €</strong>
                          </div>
                          <div className="font-display mt-1" style={{ fontSize: '1.05rem' }}>
                            {g.level ? `Niveau ${g.level}` : g.title}
                          </div>
                          {g.summary && (
                            <div style={{ fontSize: '0.78rem', opacity: 0.78, marginTop: 4 }}>
                              {g.summary}
                            </div>
                          )}
                          {g.sessions?.length > 0 && (
                            <div style={{ fontSize: '0.8rem', opacity: 0.8, marginTop: 4 }}>
                              {g.sessions.map((s) => `${s.day} ${String(s.time || '').split(' ')[0]}`).join(' • ')}
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Step 2: Participant Identity & Majority condition */}
                <div>
                  <div className="eyebrow eyebrow--light">Étape 2</div>
                  <h2 className="display-md mt-1">Identité &amp; Âge du pratiquant</h2>

                  {ageTrack === 'adulte' && (
                    <div
                      className="card card-light mt-2"
                      style={{ padding: 14, borderColor: 'var(--accent)' }}
                    >
                      <div className="field-label" style={{ marginBottom: 8 }}>
                        Situation de majorité (Groupe +15 ans)
                      </div>
                      <div className="grid grid-2" style={{ gap: 10 }}>
                        <button
                          type="button"
                          onClick={() => setAdultMajority('mineur_15_17')}
                          className={`btn btn-sm ${
                            adultMajority === 'mineur_15_17' ? 'btn-primary' : 'btn-outline-light'
                          }`}
                        >
                          15-17 ans (mineur)
                        </button>
                        <button
                          type="button"
                          onClick={() => setAdultMajority('majeur')}
                          className={`btn btn-sm ${
                            adultMajority === 'majeur' ? 'btn-primary' : 'btn-outline-light'
                          }`}
                        >
                          18 ans et plus (majeur)
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-2 mt-2" style={{ gap: 12 }}>
                    <label className="field">
                      <span className="field-label">Prénom du pratiquant</span>
                      <input
                        className="input"
                        required
                        value={participantFirstName}
                        onChange={(e) => setParticipantFirstName(e.target.value)}
                      />
                    </label>
                    <label className="field">
                      <span className="field-label">Nom du pratiquant</span>
                      <input
                        className="input"
                        required
                        value={participantLastName}
                        onChange={(e) => setParticipantLastName(e.target.value)}
                      />
                    </label>
                  </div>
                  {isAuthenticated && beneficiaryKey === 'self' && !birthDate && (
                    <div className="alert alert-info mt-2">
                      <AlertCircle size={18} className="text-accent-light" style={{ flexShrink: 0 }} />
                      <span>
                        Renseignez votre date de naissance ci-dessous pour déterminer automatiquement
                        votre groupe d&apos;âge. Elle sera enregistrée sur votre compte pour vos
                        prochaines inscriptions.
                      </span>
                    </div>
                  )}
                  <div className="grid grid-2 mt-2" style={{ gap: 12 }}>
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
                      <span className="field-label">Genre</span>
                      <select
                        className="select"
                        required
                        value={gender}
                        onChange={(e) => setGender(e.target.value)}
                      >
                        <option value="">Sélectionner...</option>
                        <option value="homme">Homme</option>
                        <option value="femme">Femme</option>
                        <option value="autre">Autre</option>
                      </select>
                    </label>
                  </div>

                  <div
                    className="card card-light mt-2"
                    style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}
                  >
                    <div className="field-label" style={{ marginBottom: 0 }}>
                      Contacts d&apos;urgence
                    </div>
                    {isMinorParticipant && beneficiaryKey !== 'self' && (
                      <>
                        <div className="alert alert-info" style={{ margin: 0, fontSize: '0.84rem' }}>
                          <div>
                            <strong>1er contact d&apos;urgence :</strong> titulaire du compte (
                            <strong>
                              {user?.firstName || user?.first_name || ''}{' '}
                              {user?.lastName || user?.last_name || ''}
                            </strong>
                            {user?.phone ? ` - ${user.phone}` : ''}).
                          </div>
                        </div>
                        <label className="field">
                          <span className="field-label">
                            Votre lien avec l&apos;enfant (1er contact)
                          </span>
                          <select
                            className="select"
                            value={parentRelationship}
                            onChange={(e) => setParentRelationship(e.target.value)}
                          >
                            <option value="">Non précisé</option>
                            {RELATIONSHIP_OPTIONS.map((rel) => (
                              <option key={rel} value={rel}>
                                {rel}
                              </option>
                            ))}
                          </select>
                        </label>
                      </>
                    )}
                    <div className="grid grid-2" style={{ gap: 12 }}>
                      <label className="field">
                        <span className="field-label">
                          {isMinorParticipant && beneficiaryKey !== 'self'
                            ? "2e contact d'urgence - Nom"
                            : "Contact d'urgence - Nom"}
                        </span>
                        <input
                          className="input"
                          placeholder="Nom et prénom du contact"
                          value={emergencyContactName}
                          onChange={(e) => setEmergencyContactName(e.target.value)}
                        />
                      </label>
                      <label className="field">
                        <span className="field-label">
                          {isMinorParticipant && beneficiaryKey !== 'self'
                            ? "2e contact d'urgence - Téléphone"
                            : "Contact d'urgence - Téléphone"}
                        </span>
                        <input
                          type="tel"
                          className="input"
                          placeholder="06 12 34 56 78"
                          value={emergencyContactPhone}
                          onChange={(e) => setEmergencyContactPhone(e.target.value)}
                        />
                      </label>
                    </div>
                    {isMinorParticipant && beneficiaryKey !== 'self' && (
                      <label className="field">
                        <span className="field-label">Lien du 2e contact avec l&apos;enfant</span>
                        <select
                          className="select"
                          value={emergencyContactRelationship}
                          onChange={(e) => setEmergencyContactRelationship(e.target.value)}
                        >
                          <option value="">Non précisé</option>
                          {RELATIONSHIP_OPTIONS.map((rel) => (
                            <option key={rel} value={rel}>
                              {rel}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </div>
                </div>

                {/* Step 3: Droit à l'image */}
                <div>
                  <div className="eyebrow eyebrow--light">Étape 3</div>
                  <h2 className="display-md mt-1">Droit à l’image</h2>
                  <p className="text-muted-light mt-1" style={{ fontSize: '0.88rem' }}>
                    L’association peut réaliser des photos et vidéos lors des séances ou événements
                    pour sa communication (site web, réseaux). Le refus du droit à l’image est libre
                    et ne bloque en aucun cas votre inscription.
                  </p>
                  <div className="grid grid-2 mt-2" style={{ gap: 10 }}>
                    <label
                      className={`card ${droitImageChoice === 'accept' ? 'card-offwhite' : 'card-light'}`}
                      style={{
                        padding: 14,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        borderColor: droitImageChoice === 'accept' ? 'var(--accent)' : undefined,
                        boxShadow: droitImageChoice === 'accept' ? '0 0 0 2px var(--accent-tint-light)' : undefined,
                      }}
                    >
                      <input
                        type="radio"
                        name="droit_image"
                        value="accept"
                        checked={droitImageChoice === 'accept'}
                        onChange={() => setDroitImageChoice('accept')}
                      />
                      <span>J’accepte le droit à l’image</span>
                    </label>
                    <label
                      className={`card ${droitImageChoice === 'refuse' ? 'card-offwhite' : 'card-light'}`}
                      style={{
                        padding: 14,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        borderColor: droitImageChoice === 'refuse' ? 'var(--accent)' : undefined,
                        boxShadow: droitImageChoice === 'refuse' ? '0 0 0 2px var(--accent-tint-light)' : undefined,
                      }}
                    >
                      <input
                        type="radio"
                        name="droit_image"
                        value="refuse"
                        checked={droitImageChoice === 'refuse'}
                        onChange={() => setDroitImageChoice('refuse')}
                      />
                      <span>Je refuse le droit à l’image</span>
                    </label>
                  </div>
                </div>

                {/* Step 4: Questionnaire de santé (Download + 9 Questions) */}
                <div>
                  <div className="flex-between" style={{ flexWrap: 'wrap', gap: 10 }}>
                    <div>
                      <div className="eyebrow eyebrow--light">Étape 4</div>
                      <h2 className="display-md mt-1">Questionnaire de santé (9 questions)</h2>
                    </div>
                    <button
                      type="button"
                      onClick={handleDownloadHealthForm}
                      className="btn btn-sm btn-outline-light"
                    >
                      <Download size={14} />
                      <span>Télécharger le fichier officiel</span>
                    </button>
                  </div>

                  <div
                    className="mt-2"
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                      backgroundColor: 'var(--bg-white)',
                      border: '1px solid var(--border-light)',
                      borderRadius: 'var(--radius)',
                      padding: 14,
                    }}
                  >
                    {HEALTH_QUESTIONS.map((q, idx) => (
                      <div
                        key={idx}
                        className="flex-between"
                        style={{
                          gap: 12,
                          paddingBottom: idx < HEALTH_QUESTIONS.length - 1 ? 10 : 0,
                          borderBottom:
                            idx < HEALTH_QUESTIONS.length - 1
                              ? '1px solid var(--border-light)'
                              : 'none',
                          flexWrap: 'wrap',
                        }}
                      >
                        <span style={{ fontSize: '0.86rem', flex: '1 1 280px' }}>
                          <strong className="font-mono text-accent-light">{idx + 1}.</strong> {q}
                        </span>
                        <div className="flex-row" style={{ gap: 6 }}>
                          <button
                            type="button"
                            onClick={() => handleHealthAnswer(idx, 'oui')}
                            className={`btn btn-sm ${
                              healthAnswers[idx] === 'oui' ? 'btn-primary' : 'btn-outline-light'
                            }`}
                          >
                            Oui
                          </button>
                          <button
                            type="button"
                            onClick={() => handleHealthAnswer(idx, 'non')}
                            className={`btn btn-sm ${
                              healthAnswers[idx] === 'non' ? 'btn-dark' : 'btn-outline-light'
                            }`}
                          >
                            Non
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {hasHealthYes && (
                    <div className="alert alert-warning mt-2" style={{ borderWidth: 2 }}>
                      <AlertTriangle size={20} style={{ flexShrink: 0, marginTop: 2 }} />
                      <div style={{ fontSize: '0.88rem' }}>
                        <strong>Attention - Avis médical obligatoire :</strong> vous avez répondu
                        « Oui » à au moins une question de santé. Un avis médical est requis et vous
                        devez obligatoirement déposer ci-dessous un{' '}
                        <strong>
                          véritable certificat médical comportant la mention « apte à la pratique du
                          parkour »
                        </strong>{' '}
                        (quel que soit votre âge ou votre groupe).
                      </div>
                    </div>
                  )}
                </div>

                {/* Step 5: Pièces justificatives (Uploads) */}
                <div>
                  <div className="eyebrow eyebrow--light">Étape 5</div>
                  <h2 className="display-md mt-1">Pièces justificatives à déposer</h2>
                  <p className="text-muted-light mt-1" style={{ fontSize: '0.82rem' }}>
                    Formats acceptés : PDF, JPG, PNG ou WEBP (10 Mo max. par fichier).
                  </p>

                  {fileError && (
                    <div className="alert alert-danger mt-2">
                      <AlertCircle size={16} style={{ flexShrink: 0 }} />
                      <span>{fileError}</span>
                    </div>
                  )}

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginTop: 14 }}>
                    {/* 1. Règlement intérieur */}
                    <div className="card card-light" style={{ padding: 14 }}>
                      <div className="flex-between" style={{ gap: 8 }}>
                        <div className="flex-row">
                          <FileText size={16} className="text-accent-light" />
                          <strong>1. Règlement intérieur paraphé et signé *</strong>
                        </div>
                        <span className="badge badge-neutral-light">PDF / Image</span>
                      </div>
                      <p className="text-muted-light mt-1" style={{ fontSize: '0.82rem', margin: '4px 0 10px' }}>
                        Note importante : le règlement intérieur doit être paraphé sur chaque page
                        et signé avant d’être déposé.{' '}
                        <Link
                          to="/documents-et-rgpd"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-accent-light"
                          style={{ textDecoration: 'underline', fontWeight: 600 }}
                        >
                          Consulter et télécharger le règlement intérieur ↗
                        </Link>
                      </p>
                      <label className="btn btn-sm btn-outline-light" style={{ cursor: 'pointer' }}>
                        <Upload size={14} />
                        <span>
                          {files.reglement ? files.reglement.name : 'Choisir le fichier'}
                        </span>
                        <input
                          type="file"
                          accept=".pdf,.jpg,.jpeg,.png,.webp"
                          style={{ display: 'none' }}
                          onChange={(e) => handleFileChange('reglement', e.target.files?.[0])}
                        />
                      </label>
                    </div>

                    {/* 2. Attestation RC */}
                    <div className="card card-light" style={{ padding: 14 }}>
                      <div className="flex-between" style={{ gap: 8 }}>
                        <div className="flex-row">
                          <ShieldCheck size={16} className="text-accent-light" />
                          <strong>2. Attestation de responsabilité civile *</strong>
                        </div>
                        <span className="badge badge-neutral-light">PDF / Image</span>
                      </div>
                      <p className="text-muted-light mt-1" style={{ fontSize: '0.82rem', margin: '4px 0 10px' }}>
                        Attestation d’assurance responsabilité civile en cours de validité couvrant
                        le pratiquant.
                      </p>
                      <label className="btn btn-sm btn-outline-light" style={{ cursor: 'pointer' }}>
                        <Upload size={14} />
                        <span>{files.rc ? files.rc.name : 'Choisir le fichier'}</span>
                        <input
                          type="file"
                          accept=".pdf,.jpg,.jpeg,.png,.webp"
                          style={{ display: 'none' }}
                          onChange={(e) => handleFileChange('rc', e.target.files?.[0])}
                        />
                      </label>
                    </div>

                    {/* 3. Photo d'identité (reconnaissance interne) */}
                    <div className="card card-light" style={{ padding: 14 }}>
                      <div className="flex-between" style={{ gap: 8 }}>
                        <div className="flex-row">
                          <Camera size={16} className="text-accent-light" />
                          <strong>3. Photo d’identité (reconnaissance interne) *</strong>
                        </div>
                        <span className="badge badge-neutral-light">JPG / PNG / WEBP</span>
                      </div>
                      <p className="text-muted-light mt-1" style={{ fontSize: '0.82rem', margin: '4px 0 10px' }}>
                        Il ne s’agit pas d’une photo d’identité officielle d’état civil, mais
                        simplement d’une photo récente et reconnaissable pour l’identification
                        interne au club.
                      </p>
                      <label className="btn btn-sm btn-outline-light" style={{ cursor: 'pointer' }}>
                        <Upload size={14} />
                        <span>{files.photo ? files.photo.name : 'Choisir une photo'}</span>
                        <input
                          type="file"
                          accept=".jpg,.jpeg,.png,.webp"
                          style={{ display: 'none' }}
                          onChange={(e) => handleFileChange('photo', e.target.files?.[0])}
                        />
                      </label>
                    </div>

                    {/* 4. Certificat médical (obligatoire si Groupe Adulte +15 et majeur 18+ OU réponse Oui santé) */}
                    {(isAdult18Plus || hasHealthYes) && (
                      <div
                        className="card card-light"
                        style={{ padding: 14, borderColor: 'var(--accent)', borderWidth: 2 }}
                      >
                        <div className="flex-between" style={{ gap: 8 }}>
                          <div className="flex-row">
                            <HeartPulse size={16} className="text-accent-light" />
                            <strong>
                              4. Véritable certificat médical « apte à la pratique du parkour » *
                            </strong>
                          </div>
                          <span className="badge badge-accent-light">
                            {hasHealthYes ? 'Obligatoire (Réponse Oui santé)' : 'Obligatoire (18+)'}
                          </span>
                        </div>
                        <p className="text-muted-light mt-1" style={{ fontSize: '0.82rem', margin: '4px 0 10px' }}>
                          {hasHealthYes
                            ? 'Suite à votre réponse « Oui » au questionnaire de santé, un véritable certificat médical comportant explicitement la mention « apte à la pratique du parkour » est obligatoire pour valider votre dossier.'
                            : 'Condition spécifique Groupe Adulte (+15 ans) pour les pratiquants majeurs (18 ans et plus) : le certificat doit comporter explicitement la mention « apte à la pratique du parkour ».'}
                        </p>
                        <label className="btn btn-sm btn-primary" style={{ cursor: 'pointer' }}>
                          <Upload size={14} />
                          <span>
                            {files.medical ? files.medical.name : 'Déposer le certificat médical'}
                          </span>
                          <input
                            type="file"
                            accept=".pdf,.jpg,.jpeg,.png,.webp"
                            style={{ display: 'none' }}
                            onChange={(e) => handleFileChange('medical', e.target.files?.[0])}
                          />
                        </label>
                      </div>
                    )}
                  </div>
                </div>

                {/* Step 6: Pass'Sport / Promo */}
                <div>
                  <div className="eyebrow eyebrow--light">Étape 6 (Optionnel)</div>
                  <h2 className="display-md mt-1">Pass’Sport / Coup de Pouce / Promo</h2>
                  <p className="text-muted-light mt-1" style={{ fontSize: '0.84rem' }}>
                    Pas encore votre code ? Vérifiez votre éligibilité et faites la demande officielle :{' '}
                    <a
                      href="https://pass.sports.gouv.fr"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-accent-light"
                      style={{ textDecoration: 'underline', fontWeight: 600 }}
                    >
                      Pass’Sport (État) ↗
                    </a>{' '}
                    ·{' '}
                    <a
                      href="https://www.montpellier.fr"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-accent-light"
                      style={{ textDecoration: 'underline', fontWeight: 600 }}
                    >
                      Coup de Pouce Jeune (Montpellier) ↗
                    </a>
                  </p>
                  <div className="grid grid-2 mt-2" style={{ gap: 12 }}>
                    <label className="field">
                      <span className="field-label">Code aide (Pass’Sport / Coup de Pouce)</span>
                      <input
                        className="input font-mono"
                        placeholder="Ex: PASSPORT-50 ou COUPDEPOUCE"
                        value={passSportCode}
                        onChange={(e) => setPassSportCode(e.target.value)}
                      />
                    </label>
                    <label className="field">
                      <span className="field-label">Code promo association</span>
                      <input
                        className="input font-mono"
                        placeholder="Ex: FRATRIE10"
                        value={promoCode}
                        onChange={(e) => setPromoCode(e.target.value)}
                      />
                    </label>
                  </div>
                  <div className="flex-row mt-2" style={{ gap: 10 }}>
                    <button
                      type="button"
                      onClick={handleValidatePromo}
                      disabled={validatingPromo || (!passSportCode.trim() && !promoCode.trim())}
                      className="btn btn-outline-light"
                    >
                      <Tag size={15} />
                      <span>{validatingPromo ? 'Vérification...' : 'Appliquer les codes'}</span>
                    </button>
                    {promoResult && (
                      <button
                        type="button"
                        onClick={() => {
                          setPassSportCode('');
                          setPromoCode('');
                          setPromoResult(null);
                          setPromoError('');
                          setFiles((prev) => ({ ...prev, pass_sport: null }));
                        }}
                        className="btn btn-ghost btn-sm"
                      >
                        Retirer les codes
                      </button>
                    )}
                  </div>

                  {(passSportCode.trim() ||
                    promoResult?.appliedPromos?.some(
                      (p) => p.kind === 'pass_sport' || p.kind === 'coup_de_pouce'
                    )) && (
                    <div className="card card-light mt-2" style={{ padding: 14 }}>
                      <div className="flex-between" style={{ gap: 8 }}>
                        <div className="flex-row">
                          <FileText size={16} className="text-accent-light" />
                          <strong>Justificatif Pass’Sport / Coup de Pouce (optionnel)</strong>
                        </div>
                        <span className="badge badge-neutral-light">PDF / Image</span>
                      </div>
                      <p className="text-muted-light mt-1" style={{ fontSize: '0.82rem', margin: '4px 0 10px' }}>
                        Vous pouvez joindre dès maintenant votre attestation Pass’Sport ou Coup de
                        Pouce pour accélérer la validation de votre dossier.
                      </p>
                      <label className="btn btn-sm btn-outline-light" style={{ cursor: 'pointer' }}>
                        <Upload size={14} />
                        <span>
                          {files.pass_sport ? files.pass_sport.name : 'Choisir le justificatif'}
                        </span>
                        <input
                          type="file"
                          accept=".pdf,.jpg,.jpeg,.png,.webp"
                          style={{ display: 'none' }}
                          onChange={(e) => handleFileChange('pass_sport', e.target.files?.[0])}
                        />
                      </label>
                    </div>
                  )}

                  {promoResult && (
                    <div className="alert alert-success mt-2">
                      <CheckCircle2 size={16} />
                      <span>
                        Code{promoResult.codes.length > 1 ? 's' : ''}{' '}
                        <strong>{promoResult.codes.join(' + ')}</strong> appliqué
                        {promoResult.codes.length > 1 ? 's' : ''} : -{promoResult.discountEur} €
                      </span>
                    </div>
                  )}
                  {promoError && (
                    <div className="alert alert-danger mt-2">
                      <AlertCircle size={16} />
                      <span>{promoError}</span>
                    </div>
                  )}
                </div>

                {submitError && (
                  <div className="alert alert-danger">
                    <AlertCircle size={18} style={{ flexShrink: 0 }} />
                    <div>{submitError}</div>
                  </div>
                )}

                {/* Options paramétrables (T-shirt et autres options Admin) */}
                {activeOptions.length > 0 && (
                  <div>
                    <div className="eyebrow eyebrow--light">Options complémentaires</div>
                    <h2 className="display-md mt-1">Équipement &amp; options (facultatif)</h2>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 10 }}>
                      {activeOptions.map((opt) => {
                        const checked = selectedOptionIds.includes(opt.id);
                        const optEur = (Number(opt.price_cents) || 0) / 100;
                        return (
                          <div key={opt.id} className="card card-light" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 12 }}>
                            <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, cursor: 'pointer' }}>
                              <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleOption(opt.id)}
                                />
                                <span>
                                  <strong>{opt.label}</strong>
                                  <span className="text-muted-light" style={{ display: 'block', fontSize: '0.82rem' }}>
                                    Option non incluse par défaut dans l’adhésion.
                                  </span>
                                </span>
                              </span>
                              <span className="font-mono text-accent-light" style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>
                                +{optEur} €
                              </span>
                            </label>

                            {checked && opt.has_sizes && (
                              <div className="flex-row" style={{ gap: 8, flexWrap: 'wrap', paddingTop: 8, borderTop: '1px solid var(--border-light)' }}>
                                <span className="font-mono text-muted-light" style={{ fontSize: '0.78rem', marginRight: 4 }}>
                                  TAILLE :
                                </span>
                                {['XS', 'S', 'M', 'L', 'XL'].map((sz) => (
                                  <button
                                    key={sz}
                                    type="button"
                                    onClick={() => setTshirtSize(sz)}
                                    className={`btn btn-sm ${tshirtSize === sz ? 'btn-dark' : 'btn-outline-light'}`}
                                  >
                                    {sz}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {stripePassFees && stripeFeeCents > 0 && (
                  <div className="alert alert-info">
                    <ShieldCheck size={18} className="text-accent-light" style={{ flexShrink: 0 }} />
                    <div>
                      <strong>Frais de paiement en ligne (Stripe) :</strong> des frais de traitement
                      de <strong>{stripeFeeEur} €</strong> s&apos;appliquent sur le règlement par
                      carte bancaire.
                    </div>
                  </div>
                )}

                {discountEur > 0 && (
                  <div className="alert alert-info">
                    <ShieldCheck size={18} className="text-accent-light" style={{ flexShrink: 0 }} />
                    <div>
                      <strong>Empreinte bancaire uniquement (7 jours max.) :</strong> le montant
                      total (<strong>{basePrice} €</strong>) n&apos;est qu&apos;une empreinte
                      bancaire temporaire. Le montant réduit après aides (<strong>{finalPrice} €</strong>)
                      sera validé et prélevé uniquement une fois que l&apos;équipe de l&apos;association
                      aura vérifié votre code et votre dossier (délai maximum de <strong>7 jours</strong>).
                    </div>
                  </div>
                )}

                <label
                  className="card card-light"
                  style={{
                    padding: 14,
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 10,
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    required
                    checked={rgpdAccepted}
                    onChange={(e) => setRgpdAccepted(e.target.checked)}
                    style={{ marginTop: 3 }}
                  />
                  <span style={{ fontSize: '0.86rem', lineHeight: 1.45 }}>
                    J&apos;ai lu et j&apos;accepte le{' '}
                    <Link
                      to="/documents-et-rgpd"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-accent-light"
                      style={{ textDecoration: 'underline', fontWeight: 600 }}
                    >
                      règlement intérieur et la politique de confidentialité (RGPD)
                    </Link>{' '}
                    de l&apos;Association Montpellier Parkour. *
                  </span>
                </label>

                <button type="submit" disabled={submitting} className="btn btn-primary btn-lg">
                  {submitting
                    ? 'Enregistrement et envoi des pièces...'
                    : discountEur > 0
                    ? `Valider mon dossier (Empreinte ${basePrice} € → Net ${finalPrice} €)`
                    : `Valider mon dossier (${finalPrice} €)`}
                </button>
              </form>

              {/* Summary Sidebar */}
              <aside
                className="card card-warm accent-bar-top"
                style={{
                  position: 'sticky',
                  top: 84,
                  maxHeight: 'calc(100vh - 104px)',
                  overflowY: 'auto',
                  padding: '18px 20px',
                }}
              >
                <div className="eyebrow">Récapitulatif</div>
                <h2 className="display-md mt-1" style={{ fontSize: '1.15rem' }}>{selectedGroup.title}</h2>
                <div className="mt-2" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div className="flex-between" style={{ fontSize: '0.92rem' }}>
                    <span className="text-muted-light">Cotisation annuelle</span>
                    <span className="font-mono">{groupPrice} €</span>
                  </div>
                  {chosenOptions.map((opt) => (
                    <div key={opt.id} className="flex-between" style={{ fontSize: '0.9rem' }}>
                      <span className="text-muted-light">
                        {opt.label}{opt.has_sizes ? ` (${tshirtSize})` : ''}
                      </span>
                      <span className="font-mono">+{(Number(opt.price_cents) || 0) / 100} €</span>
                    </div>
                  ))}

                  {discountEur > 0 && (
                    <div className="flex-between text-accent-light" style={{ fontSize: '0.9rem' }}>
                      <span>Réduction ({promoResult.codes.join(' + ')})</span>
                      <span className="font-mono">-{discountEur} €</span>
                    </div>
                  )}
                  {stripePassFees && stripeFeeCents > 0 && (
                    <div className="flex-between" style={{ fontSize: '0.88rem' }}>
                      <span className="text-muted-light">Frais Stripe (carte bancaire)</span>
                      <span className="font-mono">+{stripeFeeEur} €</span>
                    </div>
                  )}
                  <div
                    className="flex-between"
                    style={{
                      paddingTop: 10,
                      borderTop: '1px solid var(--border-warm)',
                      fontSize: '1.1rem',
                    }}
                  >
                    <strong>{discountEur > 0 ? 'Montant validé après vérif.' : 'Total net à régler'}</strong>
                    <strong className="font-mono text-accent-light">{finalPrice} €</strong>
                  </div>

                  {discountEur > 0 && (
                    <p className="text-muted-light" style={{ fontSize: '0.76rem', margin: 0 }}>
                      Empreinte bancaire initiale de {basePrice + stripeFeeEur} € (non débitée),
                      validation finale sous 7 jours max.
                    </p>
                  )}
                </div>

                <div
                  className="mt-2"
                  style={{ paddingTop: 12, borderTop: '1px solid var(--border-warm)' }}
                >
                  <div className="font-mono text-muted-light" style={{ fontSize: '0.72rem', marginBottom: 6 }}>
                    INCLUS DANS L’ADHÉSION
                  </div>
                  <ul
                    style={{
                      listStyle: 'none',
                      padding: 0,
                      margin: 0,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 5,
                      fontSize: '0.82rem',
                    }}
                  >
                    {INCLUDED_KIT.map((k) => (
                      <li key={k} style={{ display: 'flex', gap: 6 }}>
                        <CheckCircle2
                          size={14}
                          className="text-accent-light"
                          style={{ flexShrink: 0, marginTop: 2 }}
                        />
                        <span className="text-muted-light">{k}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </aside>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
