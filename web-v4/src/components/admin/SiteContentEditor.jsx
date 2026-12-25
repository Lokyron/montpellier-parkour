import { useEffect, useState } from 'react';
import {
  Save,
  Upload,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  RotateCcw,
  ExternalLink,
  Image as ImageIcon,
  FolderOpen,
} from 'lucide-react';
import { api } from '../../lib/api';
import { DEFAULT_PUBLIC_SITE_CONTENT, useSiteContent } from '../../context/SiteContentContext';

const SECTIONS = [
  { id: 'global', label: 'Global (Header & Footer)', previewPath: '/' },
  { id: 'landing', label: 'Accueil', previewPath: '/' },
  { id: 'cours', label: 'Cours & Tarifs', previewPath: '/cours-et-tarifs' },
  { id: 'association', label: 'Association', previewPath: '/association' },
  { id: 'parkour', label: 'Le Parkour', previewPath: '/cest-quoi-le-parkour' },
  { id: 'terrain', label: 'Spots, Stages & Boutique', previewPath: '/carte-des-spots-et-voyages' },
  { id: 'dossier', label: 'Adhésion & Documents', previewPath: '/documents-et-rgpd' },
  { id: 'contact', label: 'Contact & FAQ', previewPath: '/contact-et-faq' },
];

function cloneDefaults() {
  return JSON.parse(JSON.stringify(DEFAULT_PUBLIC_SITE_CONTENT));
}

function ImageField({ label, value, onChange, mediaFiles, onUploaded }) {
  const [uploading, setUploading] = useState(false);
  const [showLibrary, setShowLibrary] = useState(false);
  const [err, setErr] = useState('');

  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    setErr('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await api.post('/api/admin/media/upload', fd);
      if (res?.url) {
        onChange(res.url);
        onUploaded?.();
      }
    } catch (error) {
      setErr(error.message || 'Erreur lors de l’envoi de l’image.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div
      className="card card-light"
      style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}
    >
      <div className="flex-between" style={{ gap: 8, flexWrap: 'wrap' }}>
        <span className="field-label" style={{ margin: 0 }}>
          {label}
        </span>
        <div className="flex-row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <label className="btn btn-sm btn-outline-light" style={{ cursor: 'pointer' }}>
            <Upload size={13} />
            <span>{uploading ? 'Conversion WebP...' : 'Importer (auto WebP)'}</span>
            <input
              type="file"
              accept="image/*"
              onChange={handleUpload}
              disabled={uploading}
              style={{ display: 'none' }}
            />
          </label>
          {mediaFiles.length > 0 && (
            <button
              type="button"
              className="btn btn-sm btn-outline-light"
              onClick={() => setShowLibrary((v) => !v)}
            >
              <FolderOpen size={13} />
              <span>{showLibrary ? 'Fermer médiathèque' : `Médiathèque (${mediaFiles.length})`}</span>
            </button>
          )}
        </div>
      </div>

      <div className="flex-row" style={{ gap: 12, alignItems: 'center' }}>
        <div
          style={{
            width: 88,
            height: 58,
            borderRadius: 'var(--radius)',
            overflow: 'hidden',
            border: '1px solid var(--border-light)',
            backgroundColor: '#111622',
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {value ? (
            <img
              src={value}
              alt={label}
              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
            />
          ) : (
            <ImageIcon size={18} className="text-muted-dark" />
          )}
        </div>
        <input
          className="input"
          value={value || ''}
          onChange={(e) => onChange(e.target.value)}
          placeholder="/assets/official/... ou /api/public/media/..."
          style={{ flex: 1 }}
        />
      </div>

      {err && (
        <div className="text-danger" style={{ fontSize: '0.82rem' }}>
          {err}
        </div>
      )}

      {showLibrary && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(92px, 1fr))',
            gap: 8,
            maxHeight: 200,
            overflowY: 'auto',
            padding: 8,
            borderRadius: 'var(--radius)',
            border: '1px solid var(--border-light)',
            backgroundColor: 'var(--bg-offwhite)',
          }}
        >
          {mediaFiles.map((m) => (
            <button
              key={m.filename}
              type="button"
              onClick={() => {
                onChange(m.url);
                setShowLibrary(false);
              }}
              title={m.filename}
              style={{
                padding: 0,
                border: value === m.url ? '2px solid var(--accent)' : '1px solid var(--border-light)',
                borderRadius: 8,
                overflow: 'hidden',
                height: 64,
                cursor: 'pointer',
                background: '#111622',
              }}
            >
              <img
                src={m.url}
                alt={m.filename}
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function TextField({ label, value, onChange, multiline = false, rows = 3, placeholder = '' }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {multiline ? (
        <textarea
          rows={rows}
          className="textarea"
          value={value || ''}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <input
          className="input"
          value={value || ''}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </label>
  );
}

export default function SiteContentEditor({ onFeedback }) {
  const { refresh: refreshGlobalSiteContent } = useSiteContent();
  const [draft, setDraft] = useState(cloneDefaults);
  const [activeSection, setActiveSection] = useState('landing');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [mediaFiles, setMediaFiles] = useState([]);

  const loadMedia = async () => {
    try {
      const res = await api.get('/api/admin/media');
      setMediaFiles(Array.isArray(res?.files) ? res.files : []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    let active = true;
    Promise.all([api.get('/api/public/site-content'), api.get('/api/admin/media').catch(() => ({ files: [] }))])
      .then(([contentRes, mediaRes]) => {
        if (!active) return;
        if (contentRes?.content) {
          setDraft((prev) => ({ ...prev, ...contentRes.content }));
        }
        setMediaFiles(Array.isArray(mediaRes?.files) ? mediaRes.files : []);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const updateSection = (sectionKey, patch) => {
    setDraft((prev) => ({
      ...prev,
      [sectionKey]: {
        ...(prev[sectionKey] || {}),
        ...patch,
      },
    }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...draft,
        hero_slides: (draft.landing?.slides || []).map((s) => s.src).filter(Boolean),
        hero_subtitle: draft.landing?.hero_lead || draft.hero_subtitle,
      };
      const res = await api.put('/api/admin/site-content', payload);
      if (res?.content) {
        setDraft((prev) => ({ ...prev, ...res.content }));
      }
      await refreshGlobalSiteContent();
      onFeedback?.({ type: 'success', text: 'Contenu & photos du site enregistrés et publiés.' });
    } catch (err) {
      onFeedback?.({ type: 'danger', text: err.message || 'Erreur lors de la sauvegarde.' });
    } finally {
      setSaving(false);
    }
  };

  const handleResetActiveSection = () => {
    const defaults = cloneDefaults();
    if (activeSection === 'terrain') {
      setDraft((prev) => ({
        ...prev,
        cartes: defaults.cartes,
        stages: defaults.stages,
        boutique: defaults.boutique,
      }));
    } else if (activeSection === 'dossier') {
      setDraft((prev) => ({
        ...prev,
        adhesion: defaults.adhesion,
        documents: defaults.documents,
      }));
    } else if (activeSection === 'landing') {
      setDraft((prev) => ({
        ...prev,
        hero_title: defaults.hero_title,
        landing: defaults.landing,
      }));
    } else {
      setDraft((prev) => ({
        ...prev,
        [activeSection]: defaults[activeSection],
      }));
    }
    onFeedback?.({
      type: 'info',
      text: 'Section réinitialisée aux valeurs par défaut (cliquez sur Enregistrer pour appliquer).',
    });
  };

  const moveArrayItem = (sectionKey, arrayKey, index, delta) => {
    const list = [...(draft[sectionKey]?.[arrayKey] || [])];
    const target = index + delta;
    if (target < 0 || target >= list.length) return;
    [list[index], list[target]] = [list[target], list[index]];
    updateSection(sectionKey, { [arrayKey]: list });
  };

  const currentTabMeta = SECTIONS.find((s) => s.id === activeSection) || SECTIONS[0];

  if (loading) {
    return (
      <div className="card card-offwhite">
        Chargement de l’éditeur de contenu...
      </div>
    );
  }

  const g = draft.global || {};
  const l = draft.landing || {};
  const c = draft.cours || {};
  const a = draft.association || {};
  const p = draft.parkour || {};
  const ct = draft.contact || {};

  return (
    <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div
        className="flex-between card card-offwhite"
        style={{
          flexWrap: 'wrap',
          gap: 12,
          position: 'sticky',
          top: 12,
          zIndex: 20,
          padding: '14px 18px',
        }}
      >
        <div>
          <h2 className="display-md" style={{ fontSize: '1.2rem' }}>
            Éditeur de la Vitrine Publique
          </h2>
          <p className="text-muted-light" style={{ margin: '2px 0 0', fontSize: '0.84rem' }}>
            Modifiez tous les textes et images publics du site. Chaque image importée est convertie en WebP.
          </p>
        </div>
        <div className="flex-row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <a
            href={currentTabMeta.previewPath}
            target="_blank"
            rel="noreferrer"
            className="btn btn-sm btn-outline-light"
          >
            <ExternalLink size={14} />
            <span>Voir la page</span>
          </a>
          <button
            type="button"
            className="btn btn-sm btn-outline-light"
            onClick={handleResetActiveSection}
          >
            <RotateCcw size={14} />
            <span>Réinitialiser la section</span>
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            <Save size={15} />
            <span>{saving ? 'Enregistrement...' : 'Enregistrer tout'}</span>
          </button>
        </div>
      </div>

      <div className="flex-row" style={{ gap: 8, flexWrap: 'wrap' }}>
        {SECTIONS.map((sec) => (
          <button
            key={sec.id}
            type="button"
            onClick={() => setActiveSection(sec.id)}
            className={`btn btn-sm ${activeSection === sec.id ? 'btn-dark' : 'btn-outline-light'}`}
          >
            {sec.label}
          </button>
        ))}
      </div>

      {/* GLOBAL */}
      {activeSection === 'global' && (
        <div className="card card-offwhite" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h3 className="display-md" style={{ fontSize: '1.08rem' }}>
            En-tête, Pied de page &amp; Réseaux sociaux
          </h3>
          <div className="grid grid-2" style={{ gap: 12 }}>
            <TextField
              label="Nom de l’association (Header & Footer)"
              value={g.brand_title}
              onChange={(v) => updateSection('global', { brand_title: v })}
            />
            <TextField
              label="Sous-titre (Header)"
              value={g.brand_subtitle}
              onChange={(v) => updateSection('global', { brand_subtitle: v })}
            />
          </div>
          <TextField
            label="Texte de présentation (Footer)"
            value={g.footer_about}
            multiline
            rows={2}
            onChange={(v) => updateSection('global', { footer_about: v })}
          />
          <div className="grid grid-2" style={{ gap: 12 }}>
            <ImageField
              label="Logo Header (fond clair)"
              value={g.header_logo}
              mediaFiles={mediaFiles}
              onUploaded={loadMedia}
              onChange={(v) => updateSection('global', { header_logo: v })}
            />
            <ImageField
              label="Logo Footer (version blanche)"
              value={g.footer_logo}
              mediaFiles={mediaFiles}
              onUploaded={loadMedia}
              onChange={(v) => updateSection('global', { footer_logo: v })}
            />
            <ImageField
              label="Logo Partenaire FPK"
              value={g.footer_fpk_logo}
              mediaFiles={mediaFiles}
              onUploaded={loadMedia}
              onChange={(v) => updateSection('global', { footer_fpk_logo: v })}
            />
            <ImageField
              label="Logo Partenaire TeamPulse"
              value={g.footer_teampulse_logo}
              mediaFiles={mediaFiles}
              onUploaded={loadMedia}
              onChange={(v) => updateSection('global', { footer_teampulse_logo: v })}
            />
          </div>
          <div className="grid grid-2" style={{ gap: 12 }}>
            <TextField
              label="Lien Instagram"
              value={g.instagram_url}
              onChange={(v) => updateSection('global', { instagram_url: v })}
            />
            <TextField
              label="Lien YouTube"
              value={g.youtube_url}
              onChange={(v) => updateSection('global', { youtube_url: v })}
            />
            <TextField
              label="Lien Facebook"
              value={g.facebook_url}
              onChange={(v) => updateSection('global', { facebook_url: v })}
            />
            <TextField
              label="Lien Avis Google"
              value={g.google_reviews_url}
              onChange={(v) => updateSection('global', { google_reviews_url: v })}
            />
          </div>
        </div>
      )}

      {/* LANDING */}
      {activeSection === 'landing' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card card-offwhite" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h3 className="display-md" style={{ fontSize: '1.08rem' }}>
              Bannière Hero &amp; Appels à l’action
            </h3>
            <div className="grid grid-2" style={{ gap: 12 }}>
              <TextField
                label="Surtitre (Eyebrow)"
                value={l.hero_eyebrow}
                onChange={(v) => updateSection('landing', { hero_eyebrow: v })}
              />
              <TextField
                label="Titre principal (H1)"
                value={draft.hero_title}
                onChange={(v) => setDraft((prev) => ({ ...prev, hero_title: v }))}
              />
            </div>
            <TextField
              label="Paragraphe d’accroche"
              value={l.hero_lead}
              multiline
              rows={3}
              onChange={(v) => updateSection('landing', { hero_lead: v })}
            />
            <div className="grid grid-2" style={{ gap: 12 }}>
              <TextField
                label="Bouton principal"
                value={l.cta_primary_label}
                onChange={(v) => updateSection('landing', { cta_primary_label: v })}
              />
              <TextField
                label="Bouton secondaire"
                value={l.cta_secondary_label}
                onChange={(v) => updateSection('landing', { cta_secondary_label: v })}
              />
            </div>
            <div className="grid grid-3" style={{ gap: 10 }}>
              {(l.kpis || []).map((kpi, idx) => (
                <div key={idx} className="card card-light" style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <TextField
                    label={`KPI ${idx + 1} — Valeur`}
                    value={kpi.value}
                    onChange={(v) => {
                      const next = [...(l.kpis || [])];
                      next[idx] = { ...kpi, value: v };
                      updateSection('landing', { kpis: next });
                    }}
                  />
                  <TextField
                    label={`KPI ${idx + 1} — Libellé`}
                    value={kpi.label}
                    onChange={(v) => {
                      const next = [...(l.kpis || [])];
                      next[idx] = { ...kpi, label: v };
                      updateSection('landing', { kpis: next });
                    }}
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="card card-offwhite" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="flex-between" style={{ flexWrap: 'wrap', gap: 8 }}>
              <h3 className="display-md" style={{ fontSize: '1.08rem' }}>
                Diaporama Hero ({(l.slides || []).length} photos)
              </h3>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() =>
                  updateSection('landing', {
                    slides: [...(l.slides || []), { src: '', objectPosition: '50% 45%', shiftX: '0px' }],
                  })
                }
              >
                <Plus size={14} />
                <span>Ajouter une slide</span>
              </button>
            </div>
            {(l.slides || []).map((slide, idx) => (
              <div key={idx} className="card card-light" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div className="flex-between">
                  <span className="badge badge-neutral-light font-mono">Slide #{idx + 1}</span>
                  <div className="flex-row" style={{ gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-light"
                      onClick={() => moveArrayItem('landing', 'slides', idx, -1)}
                      disabled={idx === 0}
                    >
                      <ArrowUp size={13} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-light"
                      onClick={() => moveArrayItem('landing', 'slides', idx, 1)}
                      disabled={idx === (l.slides || []).length - 1}
                    >
                      <ArrowDown size={13} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      onClick={() =>
                        updateSection('landing', {
                          slides: (l.slides || []).filter((_, i) => i !== idx),
                        })
                      }
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
                <ImageField
                  label="Image de la slide"
                  value={slide.src}
                  mediaFiles={mediaFiles}
                  onUploaded={loadMedia}
                  onChange={(v) => {
                    const next = [...(l.slides || [])];
                    next[idx] = { ...slide, src: v };
                    updateSection('landing', { slides: next });
                  }}
                />
                <TextField
                  label="Cadrage CSS (objectPosition, ex: 50% 45%)"
                  value={slide.objectPosition}
                  onChange={(v) => {
                    const next = [...(l.slides || [])];
                    next[idx] = { ...slide, objectPosition: v };
                    updateSection('landing', { slides: next });
                  }}
                />
              </div>
            ))}
          </div>

          <div className="card card-offwhite" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h3 className="display-md" style={{ fontSize: '1.08rem' }}>
              Section « Nos activités »
            </h3>
            <div className="grid grid-2" style={{ gap: 12 }}>
              <TextField
                label="Surtitre"
                value={l.activities_eyebrow}
                onChange={(v) => updateSection('landing', { activities_eyebrow: v })}
              />
              <TextField
                label="Titre"
                value={l.activities_title}
                onChange={(v) => updateSection('landing', { activities_title: v })}
              />
            </div>
            <TextField
              label="Sous-titre"
              value={l.activities_subtitle}
              onChange={(v) => updateSection('landing', { activities_subtitle: v })}
            />
            <div className="grid grid-3" style={{ gap: 12 }}>
              {(l.activities || []).map((act, idx) => (
                <div key={idx} className="card card-light" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <TextField
                    label="Badge"
                    value={act.badge}
                    onChange={(v) => {
                      const next = [...(l.activities || [])];
                      next[idx] = { ...act, badge: v };
                      updateSection('landing', { activities: next });
                    }}
                  />
                  <TextField
                    label="Titre"
                    value={act.title}
                    onChange={(v) => {
                      const next = [...(l.activities || [])];
                      next[idx] = { ...act, title: v };
                      updateSection('landing', { activities: next });
                    }}
                  />
                  <TextField
                    label="Description"
                    value={act.description}
                    multiline
                    rows={3}
                    onChange={(v) => {
                      const next = [...(l.activities || [])];
                      next[idx] = { ...act, description: v };
                      updateSection('landing', { activities: next });
                    }}
                  />
                  <ImageField
                    label="Photo"
                    value={act.image}
                    mediaFiles={mediaFiles}
                    onUploaded={loadMedia}
                    onChange={(v) => {
                      const next = [...(l.activities || [])];
                      next[idx] = { ...act, image: v };
                      updateSection('landing', { activities: next });
                    }}
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="card card-offwhite" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h3 className="display-md" style={{ fontSize: '1.08rem' }}>
              Section « Choisissez votre parcours » (les tarifs restent synchronisés avec la base)
            </h3>
            <div className="grid grid-2" style={{ gap: 12 }}>
              <TextField
                label="Surtitre"
                value={l.goals_eyebrow}
                onChange={(v) => updateSection('landing', { goals_eyebrow: v })}
              />
              <TextField
                label="Titre"
                value={l.goals_title}
                onChange={(v) => updateSection('landing', { goals_title: v })}
              />
            </div>
            <TextField
              label="Sous-titre"
              value={l.goals_subtitle}
              onChange={(v) => updateSection('landing', { goals_subtitle: v })}
            />
            <div className="grid grid-3" style={{ gap: 12 }}>
              <div className="card card-light" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <TextField label="Badge Jeunes" value={l.goals_youth_badge} onChange={(v) => updateSection('landing', { goals_youth_badge: v })} />
                <TextField label="Titre Jeunes" value={l.goals_youth_title} onChange={(v) => updateSection('landing', { goals_youth_title: v })} />
                <TextField label="Description Jeunes" value={l.goals_youth_desc} multiline rows={3} onChange={(v) => updateSection('landing', { goals_youth_desc: v })} />
              </div>
              <div className="card card-light" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <TextField label="Badge +15 ans" value={l.goals_adult_badge} onChange={(v) => updateSection('landing', { goals_adult_badge: v })} />
                <TextField label="Titre +15 ans" value={l.goals_adult_title} onChange={(v) => updateSection('landing', { goals_adult_title: v })} />
                <TextField label="Description +15 ans" value={l.goals_adult_desc} multiline rows={3} onChange={(v) => updateSection('landing', { goals_adult_desc: v })} />
              </div>
              <div className="card card-light" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <TextField label="Badge Stages" value={l.goals_stage_badge} onChange={(v) => updateSection('landing', { goals_stage_badge: v })} />
                <TextField label="Titre Stages" value={l.goals_stage_title} onChange={(v) => updateSection('landing', { goals_stage_title: v })} />
                <TextField label="Description Stages" value={l.goals_stage_desc} multiline rows={3} onChange={(v) => updateSection('landing', { goals_stage_desc: v })} />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* COURS */}
      {activeSection === 'cours' && (
        <div className="card card-offwhite" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h3 className="display-md" style={{ fontSize: '1.08rem' }}>
            Page Cours &amp; Tarifs
          </h3>
          <div className="grid grid-2" style={{ gap: 12 }}>
            <TextField label="Surtitre Hero" value={c.hero_eyebrow} onChange={(v) => updateSection('cours', { hero_eyebrow: v })} />
            <TextField label="Titre Hero" value={c.hero_title} onChange={(v) => updateSection('cours', { hero_title: v })} />
          </div>
          <TextField label="Sous-titre Hero" value={c.hero_lead} multiline rows={2} onChange={(v) => updateSection('cours', { hero_lead: v })} />
          <hr style={{ border: 0, borderTop: '1px solid var(--border-light)', margin: '6px 0' }} />
          <div className="grid grid-2" style={{ gap: 12 }}>
            <TextField label="Surtitre bannière aides" value={c.aid_eyebrow} onChange={(v) => updateSection('cours', { aid_eyebrow: v })} />
            <TextField label="Titre bannière aides" value={c.aid_title} onChange={(v) => updateSection('cours', { aid_title: v })} />
          </div>
          <TextField label="Texte explicatif aides" value={c.aid_description} multiline rows={3} onChange={(v) => updateSection('cours', { aid_description: v })} />

          <div className="flex-between mt-2">
            <span className="field-label" style={{ margin: 0 }}>Éléments inclus dans chaque cotisation</span>
            <button
              type="button"
              className="btn btn-sm btn-outline-light"
              onClick={() => updateSection('cours', { kit_items: [...(c.kit_items || []), ''] })}
            >
              <Plus size={13} />
              <span>Ajouter</span>
            </button>
          </div>
          {(c.kit_items || []).map((item, idx) => (
            <div key={idx} className="flex-row" style={{ gap: 8 }}>
              <input
                className="input"
                value={item}
                onChange={(e) => {
                  const next = [...(c.kit_items || [])];
                  next[idx] = e.target.value;
                  updateSection('cours', { kit_items: next });
                }}
                style={{ flex: 1 }}
              />
              <button
                type="button"
                className="btn btn-sm btn-danger"
                onClick={() =>
                  updateSection('cours', {
                    kit_items: (c.kit_items || []).filter((_, i) => i !== idx),
                  })
                }
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* ASSOCIATION */}
      {activeSection === 'association' && (
        <div className="card card-offwhite" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h3 className="display-md" style={{ fontSize: '1.08rem' }}>
            Page L’Association AMP
          </h3>
          <div className="grid grid-2" style={{ gap: 12 }}>
            <TextField label="Surtitre Hero" value={a.hero_eyebrow} onChange={(v) => updateSection('association', { hero_eyebrow: v })} />
            <TextField label="Titre Hero" value={a.hero_title} onChange={(v) => updateSection('association', { hero_title: v })} />
          </div>
          <TextField label="Sous-titre Hero" value={a.hero_lead} multiline rows={2} onChange={(v) => updateSection('association', { hero_lead: v })} />
          <div className="grid grid-2" style={{ gap: 12 }}>
            <TextField label="Surtitre Histoire" value={a.history_eyebrow} onChange={(v) => updateSection('association', { history_eyebrow: v })} />
            <TextField label="Titre Histoire" value={a.history_title} onChange={(v) => updateSection('association', { history_title: v })} />
          </div>
          <TextField label="Paragraphe Histoire" value={a.history_text} multiline rows={3} onChange={(v) => updateSection('association', { history_text: v })} />
          <ImageField
            label="Photo collective de l’association"
            value={a.group_image}
            mediaFiles={mediaFiles}
            onUploaded={loadMedia}
            onChange={(v) => updateSection('association', { group_image: v })}
          />
          <div className="grid grid-2" style={{ gap: 12 }}>
            <TextField label="Surtitre Équipe" value={a.team_eyebrow} onChange={(v) => updateSection('association', { team_eyebrow: v })} />
            <TextField label="Titre Équipe" value={a.team_title} onChange={(v) => updateSection('association', { team_title: v })} />
          </div>
          <span className="field-label">Valeurs affichées (4 cartes)</span>
          <div className="grid grid-2" style={{ gap: 10 }}>
            {(a.values || []).map((val, idx) => (
              <div key={idx} className="card card-light" style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <TextField
                  label={`Valeur ${idx + 1} — Titre`}
                  value={val.title}
                  onChange={(v) => {
                    const next = [...(a.values || [])];
                    next[idx] = { ...val, title: v };
                    updateSection('association', { values: next });
                  }}
                />
                <TextField
                  label="Description"
                  value={val.description}
                  multiline
                  rows={2}
                  onChange={(v) => {
                    const next = [...(a.values || [])];
                    next[idx] = { ...val, description: v };
                    updateSection('association', { values: next });
                  }}
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* PARKOUR */}
      {activeSection === 'parkour' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card card-offwhite" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h3 className="display-md" style={{ fontSize: '1.08rem' }}>
              Hero &amp; Origines
            </h3>
            <div className="grid grid-2" style={{ gap: 12 }}>
              <TextField label="Surtitre Hero" value={p.hero_eyebrow} onChange={(v) => updateSection('parkour', { hero_eyebrow: v })} />
              <TextField label="Titre Hero" value={p.hero_title} onChange={(v) => updateSection('parkour', { hero_title: v })} />
            </div>
            <TextField label="Sous-titre Hero" value={p.hero_lead} multiline rows={2} onChange={(v) => updateSection('parkour', { hero_lead: v })} />
            <div className="grid grid-2" style={{ gap: 12 }}>
              <TextField label="Surtitre Origines" value={p.history_eyebrow} onChange={(v) => updateSection('parkour', { history_eyebrow: v })} />
              <TextField label="Titre Origines" value={p.history_title} onChange={(v) => updateSection('parkour', { history_title: v })} />
            </div>
            <TextField label="Paragraphe 1" value={p.history_p1} multiline rows={3} onChange={(v) => updateSection('parkour', { history_p1: v })} />
            <TextField label="Paragraphe 2" value={p.history_p2} multiline rows={3} onChange={(v) => updateSection('parkour', { history_p2: v })} />

            <span className="field-label">Galerie Origines (3 visuels)</span>
            <div className="grid grid-3" style={{ gap: 12 }}>
              {(p.history_gallery || []).map((item, idx) => (
                <div key={idx} className="card card-light" style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <ImageField
                    label={`Visuel ${idx + 1}`}
                    value={item.src}
                    mediaFiles={mediaFiles}
                    onUploaded={loadMedia}
                    onChange={(v) => {
                      const next = [...(p.history_gallery || [])];
                      next[idx] = { ...item, src: v };
                      updateSection('parkour', { history_gallery: next });
                    }}
                  />
                  <TextField
                    label="Légende"
                    value={item.caption}
                    onChange={(v) => {
                      const next = [...(p.history_gallery || [])];
                      next[idx] = { ...item, caption: v, alt: v };
                      updateSection('parkour', { history_gallery: next });
                    }}
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="card card-offwhite" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h3 className="display-md" style={{ fontSize: '1.08rem' }}>
              Le Parkour aujourd’hui &amp; FPK vs FIG
            </h3>
            <div className="grid grid-2" style={{ gap: 12 }}>
              <TextField label="Surtitre Aujourd’hui" value={p.today_eyebrow} onChange={(v) => updateSection('parkour', { today_eyebrow: v })} />
              <TextField label="Titre Aujourd’hui" value={p.today_title} onChange={(v) => updateSection('parkour', { today_title: v })} />
            </div>
            <TextField label="Introduction Aujourd’hui" value={p.today_intro} multiline rows={2} onChange={(v) => updateSection('parkour', { today_intro: v })} />
            <ImageField
              label="Photo Aujourd’hui (FISE / Montpellier)"
              value={p.today_image}
              mediaFiles={mediaFiles}
              onUploaded={loadMedia}
              onChange={(v) => updateSection('parkour', { today_image: v })}
            />
            <div className="grid grid-2" style={{ gap: 12 }}>
              <TextField label="Titre Affiliation FPK" value={p.affiliation_title} onChange={(v) => updateSection('parkour', { affiliation_title: v })} />
              <ImageField
                label="Visuel Affiliation AMP"
                value={p.affiliation_visual}
                mediaFiles={mediaFiles}
                onUploaded={loadMedia}
                onChange={(v) => updateSection('parkour', { affiliation_visual: v })}
              />
            </div>
            <TextField label="Texte Affiliation FPK" value={p.affiliation_text} multiline rows={3} onChange={(v) => updateSection('parkour', { affiliation_text: v })} />
          </div>
        </div>
      )}

      {/* TERRAIN (CARTES / STAGES / BOUTIQUE) */}
      {activeSection === 'terrain' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card card-offwhite" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h3 className="display-md" style={{ fontSize: '1.08rem' }}>Carte des Spots &amp; Voyages</h3>
            <div className="grid grid-2" style={{ gap: 12 }}>
              <TextField label="Surtitre Hero" value={draft.cartes?.hero_eyebrow} onChange={(v) => updateSection('cartes', { hero_eyebrow: v })} />
              <TextField label="Titre Hero" value={draft.cartes?.hero_title} onChange={(v) => updateSection('cartes', { hero_title: v })} />
            </div>
            <TextField label="Sous-titre Hero" value={draft.cartes?.hero_lead} multiline rows={2} onChange={(v) => updateSection('cartes', { hero_lead: v })} />
            <TextField label="Bandeau avertissement voisinage" value={draft.cartes?.warning_text} multiline rows={2} onChange={(v) => updateSection('cartes', { warning_text: v })} />
          </div>

          <div className="card card-offwhite" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h3 className="display-md" style={{ fontSize: '1.08rem' }}>Stages &amp; Événements</h3>
            <div className="grid grid-2" style={{ gap: 12 }}>
              <TextField label="Surtitre Hero" value={draft.stages?.hero_eyebrow} onChange={(v) => updateSection('stages', { hero_eyebrow: v })} />
              <TextField label="Titre Hero" value={draft.stages?.hero_title} onChange={(v) => updateSection('stages', { hero_title: v })} />
            </div>
            <TextField label="Sous-titre Hero" value={draft.stages?.hero_lead} multiline rows={2} onChange={(v) => updateSection('stages', { hero_lead: v })} />
          </div>

          <div className="card card-offwhite" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h3 className="display-md" style={{ fontSize: '1.08rem' }}>Boutique</h3>
            <div className="grid grid-2" style={{ gap: 12 }}>
              <TextField label="Surtitre Hero" value={draft.boutique?.hero_eyebrow} onChange={(v) => updateSection('boutique', { hero_eyebrow: v })} />
              <TextField label="Titre Hero" value={draft.boutique?.hero_title} onChange={(v) => updateSection('boutique', { hero_title: v })} />
            </div>
            <TextField label="Sous-titre Hero" value={draft.boutique?.hero_lead} multiline rows={2} onChange={(v) => updateSection('boutique', { hero_lead: v })} />
            <TextField label="Notice retrait aux cours" value={draft.boutique?.pickup_notice} multiline rows={2} onChange={(v) => updateSection('boutique', { pickup_notice: v })} />
          </div>
        </div>
      )}

      {/* DOSSIER (ADHESION & DOCUMENTS) */}
      {activeSection === 'dossier' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card card-offwhite" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h3 className="display-md" style={{ fontSize: '1.08rem' }}>Page Adhésion</h3>
            <div className="grid grid-2" style={{ gap: 12 }}>
              <TextField label="Surtitre Hero" value={draft.adhesion?.hero_eyebrow} onChange={(v) => updateSection('adhesion', { hero_eyebrow: v })} />
              <TextField label="Titre Hero" value={draft.adhesion?.hero_title} onChange={(v) => updateSection('adhesion', { hero_title: v })} />
            </div>
            <TextField label="Sous-titre Hero" value={draft.adhesion?.hero_lead} multiline rows={2} onChange={(v) => updateSection('adhesion', { hero_lead: v })} />
          </div>

          <div className="card card-offwhite" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h3 className="display-md" style={{ fontSize: '1.08rem' }}>Page Documents &amp; RGPD</h3>
            <div className="grid grid-2" style={{ gap: 12 }}>
              <TextField label="Surtitre Hero" value={draft.documents?.hero_eyebrow} onChange={(v) => updateSection('documents', { hero_eyebrow: v })} />
              <TextField label="Titre Hero" value={draft.documents?.hero_title} onChange={(v) => updateSection('documents', { hero_title: v })} />
            </div>
            <TextField label="Sous-titre Hero" value={draft.documents?.hero_lead} multiline rows={2} onChange={(v) => updateSection('documents', { hero_lead: v })} />
            <div className="grid grid-2" style={{ gap: 12 }}>
              <TextField label="Titre Workflow" value={draft.documents?.workflow_title} onChange={(v) => updateSection('documents', { workflow_title: v })} />
              <TextField label="Titre RGPD" value={draft.documents?.rgpd_title} onChange={(v) => updateSection('documents', { rgpd_title: v })} />
            </div>
            <TextField label="Texte Workflow" value={draft.documents?.workflow_text} multiline rows={2} onChange={(v) => updateSection('documents', { workflow_text: v })} />
            <TextField label="Texte RGPD" value={draft.documents?.rgpd_text} multiline rows={2} onChange={(v) => updateSection('documents', { rgpd_text: v })} />
          </div>
        </div>
      )}

      {/* CONTACT & FAQ */}
      {activeSection === 'contact' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="card card-offwhite" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h3 className="display-md" style={{ fontSize: '1.08rem' }}>Page Contact &amp; Infos pratiques</h3>
            <div className="grid grid-2" style={{ gap: 12 }}>
              <TextField label="Surtitre Hero" value={ct.hero_eyebrow} onChange={(v) => updateSection('contact', { hero_eyebrow: v })} />
              <TextField label="Titre Hero" value={ct.hero_title} onChange={(v) => updateSection('contact', { hero_title: v })} />
            </div>
            <TextField label="Sous-titre Hero" value={ct.hero_lead} multiline rows={2} onChange={(v) => updateSection('contact', { hero_lead: v })} />
            <div className="grid grid-2" style={{ gap: 12 }}>
              <TextField label="Titre Lieux de RDV" value={ct.meeting_title} onChange={(v) => updateSection('contact', { meeting_title: v })} />
              <TextField label="Titre Séance d’essai" value={ct.trial_title} onChange={(v) => updateSection('contact', { trial_title: v })} />
            </div>
            <TextField label="Texte Lieux de RDV" value={ct.meeting_text} multiline rows={2} onChange={(v) => updateSection('contact', { meeting_text: v })} />
            <TextField label="Texte Séance d’essai" value={ct.trial_text} multiline rows={2} onChange={(v) => updateSection('contact', { trial_text: v })} />
            <TextField label="Message de confirmation formulaire" value={ct.form_success_text} onChange={(v) => updateSection('contact', { form_success_text: v })} />
          </div>

          <div className="card card-offwhite" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="flex-between" style={{ flexWrap: 'wrap', gap: 8 }}>
              <h3 className="display-md" style={{ fontSize: '1.08rem' }}>
                Questions fréquentes ({(ct.faq_items || []).length})
              </h3>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() =>
                  updateSection('contact', {
                    faq_items: [...(ct.faq_items || []), { q: '', a: '' }],
                  })
                }
              >
                <Plus size={14} />
                <span>Ajouter une question</span>
              </button>
            </div>
            {(ct.faq_items || []).map((item, idx) => (
              <div key={idx} className="card card-light" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div className="flex-between">
                  <span className="badge badge-neutral-light font-mono">Q#{idx + 1}</span>
                  <div className="flex-row" style={{ gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-light"
                      onClick={() => moveArrayItem('contact', 'faq_items', idx, -1)}
                      disabled={idx === 0}
                    >
                      <ArrowUp size={13} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-light"
                      onClick={() => moveArrayItem('contact', 'faq_items', idx, 1)}
                      disabled={idx === (ct.faq_items || []).length - 1}
                    >
                      <ArrowDown size={13} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      onClick={() =>
                        updateSection('contact', {
                          faq_items: (ct.faq_items || []).filter((_, i) => i !== idx),
                        })
                      }
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
                <TextField
                  label="Question"
                  value={item.q}
                  onChange={(v) => {
                    const next = [...(ct.faq_items || [])];
                    next[idx] = { ...item, q: v };
                    updateSection('contact', { faq_items: next });
                  }}
                />
                <TextField
                  label="Réponse"
                  value={item.a}
                  multiline
                  rows={3}
                  onChange={(v) => {
                    const next = [...(ct.faq_items || [])];
                    next[idx] = { ...item, a: v };
                    updateSection('contact', { faq_items: next });
                  }}
                />
              </div>
            ))}
          </div>
        </div>
      )}
    </form>
  );
}
