import { useState } from 'react';
import { createPortal } from 'react-dom';
import { MapPin, Compass, Globe, Plus, Crosshair, X, AlertCircle, AlertTriangle, Camera, List, Map as MapIcon } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { useRealtimeTopic } from '../lib/realtime';
import InteractiveMap from '../components/InteractiveMap';
import mapPoints from '../data/mapPoints.json';

export default function Cartes() {
  const { isAuthenticated, isAdmin, hasRole } = useAuth();
  const isStaff = isAdmin && hasRole('administrateur', 'president', 'secretaire', 'tresorier', 'encadrant');

  const [activeMap, setActiveMap] = useState('all');
  const [mobileView, setMobileView] = useState('list');
  const [counts, setCounts] = useState({
    spots: mapPoints.spots?.length || 0,
    voyages: mapPoints.voyages?.length || 0,
  });
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  useRealtimeTopic('spots', () => {
    setRefreshTrigger((n) => n + 1);
  });
  const [spotModalOpen, setSpotModalOpen] = useState(false);
  const [spotForm, setSpotForm] = useState({
    name: '',
    category: 'spots',
    activities: '',
    description: '',
    lat: '43.6108',
    lng: '3.8767',
  });
  const [spotPhotoFile, setSpotPhotoFile] = useState(null);
  const [geoLoading, setGeoLoading] = useState(false);
  const [spotSubmitting, setSpotSubmitting] = useState(false);
  const [spotFeedback, setSpotFeedback] = useState(null);

  const handleGeolocate = () => {
    if (!navigator.geolocation) {
      setSpotFeedback({ type: 'danger', text: 'La géolocalisation n’est pas supportée par votre navigateur.' });
      return;
    }
    setGeoLoading(true);
    setSpotFeedback(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setSpotForm((p) => ({
          ...p,
          lat: pos.coords.latitude.toFixed(6),
          lng: pos.coords.longitude.toFixed(6),
        }));
        setGeoLoading(false);
      },
      () => {
        setSpotFeedback({ type: 'danger', text: 'Impossible d’obtenir votre position GPS. Vérifiez les autorisations.' });
        setGeoLoading(false);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleSubmitSpot = async (e) => {
    e.preventDefault();
    setSpotSubmitting(true);
    setSpotFeedback(null);
    try {
      let imageUrl = null;
      if (spotPhotoFile) {
        const fd = new FormData();
        fd.append('file', spotPhotoFile);
        const upRes = await api.upload('/api/spots/upload', fd);
        imageUrl = upRes?.url || null;
      }
      const res = await api.post('/api/spots', {
        name: spotForm.name,
        category: spotForm.category,
        activities: spotForm.activities,
        description: spotForm.description,
        image_url: imageUrl,
        lat: Number(spotForm.lat),
        lng: Number(spotForm.lng),
      });
      if (res?.publishedImmediately) {
        setSpotFeedback({ type: 'success', text: 'Spot ajouté et publié immédiatement sur la carte !' });
        setRefreshTrigger((n) => n + 1);
      } else {
        setSpotFeedback({
          type: 'success',
          text: 'Merci ! Votre proposition a été envoyée aux encadrants pour validation avant publication.',
        });
      }
      setSpotForm((p) => ({ ...p, name: '', activities: '', description: '' }));
      setSpotPhotoFile(null);
    } catch (err) {
      setSpotFeedback({ type: 'danger', text: err.message || 'Erreur lors de l’envoi du spot.' });
    } finally {
      setSpotSubmitting(false);
    }
  };

  return (
    <>
      <section className="page-hero">
        <div className="container">
          <div className="eyebrow">Terrains &amp; Déplacements</div>
          <h1 className="display-xl mt-2">Carte des Spots &amp; Voyages</h1>
          <p className="page-hero__lead">
            Explorez les spots d’entraînement autour de Montpellier (imagerie satellite IGN) ainsi
            que les destinations de voyages et rencontres inter-clubs de l’AMP.
          </p>
        </div>
      </section>

      <section className="section band-light">
        <div className="container">
          <div className="flex-between mb-3" style={{ flexWrap: 'wrap', gap: 12 }}>
            <div className="flex-row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => setActiveMap('all')}
                className={`btn btn-sm ${activeMap === 'all' ? 'btn-dark' : 'btn-outline-light'}`}
              >
                <Globe size={14} />
                <span>Tout ({counts.spots + counts.voyages})</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveMap('spots')}
                className={`btn btn-sm ${activeMap === 'spots' ? 'btn-dark' : 'btn-outline-light'}`}
              >
                <MapPin size={14} />
                <span>Spots ({counts.spots})</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveMap('voyages')}
                className={`btn btn-sm ${activeMap === 'voyages' ? 'btn-dark' : 'btn-outline-light'}`}
              >
                <Compass size={14} />
                <span>Voyages ({counts.voyages})</span>
              </button>
            </div>

            {isAuthenticated && (
              <button
                type="button"
                onClick={() => {
                  setSpotFeedback(null);
                  setSpotModalOpen(true);
                }}
                className="btn btn-sm btn-primary"
              >
                <Plus size={14} />
                <span>{isStaff ? 'Ajouter un spot (GPS)' : 'Proposer un spot'}</span>
              </button>
            )}
          </div>

          {activeMap !== 'voyages' && (
            <div className="alert alert-info mb-3">
              <AlertTriangle size={16} style={{ flexShrink: 0 }} />
              <span>
                Attention aux propriétés privées et au voisinage : respectez les lieux et les usagers.
              </span>
            </div>
          )}

          <div className="mp-mobile-segmented mp-only-960 mb-3" role="tablist" aria-label="Mode d'affichage de la carte">
            <button
              type="button"
              role="tab"
              aria-selected={mobileView === 'list'}
              className={`mp-mobile-segmented__btn${mobileView === 'list' ? ' is-active' : ''}`}
              onClick={() => setMobileView('list')}
            >
              <List size={15} />
              <span>Liste</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mobileView === 'map'}
              className={`mp-mobile-segmented__btn${mobileView === 'map' ? ' is-active' : ''}`}
              onClick={() => setMobileView('map')}
            >
              <MapIcon size={15} />
              <span>Carte</span>
            </button>
          </div>

          <InteractiveMap
            mode={activeMap}
            refreshTrigger={refreshTrigger}
            onCountsChange={setCounts}
            mobileView={mobileView}
            onRequestMapView={() => setMobileView('map')}
          />
        </div>
      </section>

      {spotModalOpen &&
        createPortal(
          <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={() => setSpotModalOpen(false)}>
          <div className="modal-panel" style={{ maxWidth: 540 }} onClick={(e) => e.stopPropagation()}>
            <div className="flex-between mb-2">
              <span className="badge badge-accent-light">
                {isStaff ? 'Ajout direct Encadrant / Admin' : 'Proposition Membre (validation requise)'}
              </span>
              <button type="button" className="btn btn-sm btn-outline-light" onClick={() => setSpotModalOpen(false)}>
                <X size={14} />
                <span>Fermer</span>
              </button>
            </div>
            <h2 className="display-md">{isStaff ? 'Ajouter un spot sur la carte' : 'Proposer un nouveau spot'}</h2>
            <p className="text-muted-light mt-1" style={{ fontSize: '0.88rem' }}>
              {isStaff
                ? 'Le point sera publié immédiatement sur la carte officielle.'
                : 'Votre proposition sera vérifiée par un encadrant ou membre du bureau avant publication.'}
            </p>

            {spotFeedback && (
              <div className={`alert ${spotFeedback.type === 'success' ? 'alert-success' : 'alert-danger'} mt-2`}>
                <AlertCircle size={16} style={{ flexShrink: 0 }} />
                <span>{spotFeedback.text}</span>
              </div>
            )}

            <form onSubmit={handleSubmitSpot} className="mt-3" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="flex-between" style={{ gap: 10, flexWrap: 'wrap' }}>
                <button type="button" onClick={handleGeolocate} disabled={geoLoading} className="btn btn-sm btn-dark">
                  <Crosshair size={14} />
                  <span>{geoLoading ? 'Localisation...' : 'Me géolocaliser ici (GPS)'}</span>
                </button>
                <span className="font-mono text-muted-light" style={{ fontSize: '0.76rem' }}>
                  {spotForm.lat}, {spotForm.lng}
                </span>
              </div>

              <div className="grid grid-2" style={{ gap: 10 }}>
                <label className="field">
                  <span className="field-label">Latitude</span>
                  <input
                    className="input font-mono"
                    required
                    value={spotForm.lat}
                    onChange={(e) => setSpotForm((p) => ({ ...p, lat: e.target.value }))}
                  />
                </label>
                <label className="field">
                  <span className="field-label">Longitude</span>
                  <input
                    className="input font-mono"
                    required
                    value={spotForm.lng}
                    onChange={(e) => setSpotForm((p) => ({ ...p, lng: e.target.value }))}
                  />
                </label>
              </div>

              <div className="grid grid-2" style={{ gap: 10 }}>
                <label className="field">
                  <span className="field-label">Nom du spot *</span>
                  <input
                    className="input"
                    required
                    placeholder="Ex: Antigone - Murets hauts"
                    value={spotForm.name}
                    onChange={(e) => setSpotForm((p) => ({ ...p, name: e.target.value }))}
                  />
                </label>
                <label className="field">
                  <span className="field-label">Catégorie</span>
                  <select
                    className="select"
                    value={spotForm.category}
                    onChange={(e) => setSpotForm((p) => ({ ...p, category: e.target.value }))}
                  >
                    <option value="spots">Spot d’entraînement</option>
                    <option value="voyages">Voyage / Destination</option>
                  </select>
                </label>
              </div>

              <label className="field">
                <span className="field-label">Ce qu’on peut y faire</span>
                <input
                  className="input"
                  placeholder="Ex: Sauts de précision, passe-murailles, barres, débutants..."
                  value={spotForm.activities}
                  onChange={(e) => setSpotForm((p) => ({ ...p, activities: e.target.value }))}
                />
              </label>

              <label className="field">
                <span className="field-label">Petit descriptif</span>
                <textarea
                  className="textarea"
                  rows={2}
                  placeholder="Accès tram, type de sol, précautions éventuelles..."
                  value={spotForm.description}
                  onChange={(e) => setSpotForm((p) => ({ ...p, description: e.target.value }))}
                />
              </label>

              <div className="field">
                <span className="field-label">Photo du spot (affichée au clic sur la carte)</span>
                <label className="btn btn-sm btn-outline-light" style={{ cursor: 'pointer', alignSelf: 'flex-start' }}>
                  <Camera size={14} />
                  <span>{spotPhotoFile ? spotPhotoFile.name : 'Ajouter une photo (optionnel)'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    style={{ display: 'none' }}
                    onChange={(e) => setSpotPhotoFile(e.target.files?.[0] || null)}
                  />
                </label>
              </div>

              <button type="submit" disabled={spotSubmitting} className="btn btn-primary">
                {spotSubmitting
                  ? 'Envoi en cours...'
                  : isStaff
                  ? 'Publier ce spot sur la carte'
                  : 'Envoyer pour validation'}
              </button>
            </form>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
