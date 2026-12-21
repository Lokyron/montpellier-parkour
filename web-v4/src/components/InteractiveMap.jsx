import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { api } from '../lib/api';
import { sanitizeUrl } from '../lib/url';
import fallbackPoints from '../data/mapPoints.json';

export default function InteractiveMap({
  mode = 'all',
  refreshTrigger = 0,
  onCountsChange,
  mobileView = 'list',
  onRequestMapView,
}) {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markersLayerRef = useRef(null);
  const markerMapRef = useRef({});

  const [allSpots, setAllSpots] = useState(fallbackPoints.spots || []);
  const [allVoyages, setAllVoyages] = useState(fallbackPoints.voyages || []);
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState(null);

  useEffect(() => {
    let active = true;
    api
      .get('/api/spots')
      .then((res) => {
        if (!active) return;
        const s = Array.isArray(res?.spots) ? res.spots : fallbackPoints.spots || [];
        const v = Array.isArray(res?.voyages) ? res.voyages : fallbackPoints.voyages || [];
        setAllSpots(s);
        setAllVoyages(v);
        if (onCountsChange) onCountsChange({ spots: s.length, voyages: v.length });
      })
      .catch(() => {
        if (onCountsChange) {
          onCountsChange({
            spots: (fallbackPoints.spots || []).length,
            voyages: (fallbackPoints.voyages || []).length,
          });
        }
      });
    return () => {
      active = false;
    };
  }, [refreshTrigger]);

  const baseItems = useMemo(() => {
    if (mode === 'spots') return allSpots;
    if (mode === 'voyages') return allVoyages;
    return [...allSpots, ...allVoyages];
  }, [mode, allSpots, allVoyages]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return baseItems;
    return baseItems.filter(
      (item) =>
        (item.name || '').toLowerCase().includes(q) ||
        (item.desc && item.desc.toLowerCase().includes(q)) ||
        (item.activities && item.activities.toLowerCase().includes(q))
    );
  }, [baseItems, search]);

  useEffect(() => {
    setSelectedId(null);
  }, [mode]);

  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, { zoomControl: true }).setView([43.612, 3.888], 12);

    L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      { attribution: 'Tiles &copy; Esri', maxZoom: 19, maxNativeZoom: 18 }
    ).addTo(map);

    L.tileLayer(
      'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=image/jpeg',
      {
        attribution: '&copy; IGN Géoplateforme',
        maxZoom: 19,
        maxNativeZoom: 19,
        bounds: [
          [41.2, -5.5],
          [51.3, 9.8],
        ],
      }
    ).addTo(map);

    L.tileLayer('https://{s}.basemaps.cartocdn.com/light_only_labels/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; CARTO',
      maxZoom: 19,
    }).addTo(map);

    markersLayerRef.current = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      markersLayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapInstanceRef.current;
    const layer = markersLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    markerMapRef.current = {};
    const bounds = [];

    filteredItems.forEach((item, idx) => {
      if (!Array.isArray(item.coords) || item.coords.length < 2) return;
      const isTravel = item.category === 'voyages';
      const icon = L.divIcon({
        html: `<div class="t4-amp-pin${isTravel ? ' is-travel' : ''}"><span>${idx + 1}</span></div>`,
        className: '',
        iconSize: [28, 28],
        iconAnchor: [14, 28],
        popupAnchor: [0, -28],
      });

      const lat = Number(item.coords[0]);
      const lng = Number(item.coords[1]);
      const gmapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lng}`)}`;

      const popupEl = document.createElement('div');
      popupEl.className = 't4-popup-box';
      popupEl.style.minWidth = '210px';

      const safeImg = sanitizeUrl(item.image_url);
      if (safeImg) {
        const img = document.createElement('img');
        img.src = safeImg;
        img.alt = String(item.name || '');
        img.style.cssText = 'width:100%;height:130px;object-fit:cover;border-radius:10px;margin-bottom:8px;display:block;border:1px solid #E5E0D8;';
        popupEl.appendChild(img);
      }

      const titleEl = document.createElement('h4');
      titleEl.textContent = String(item.name || '');
      popupEl.appendChild(titleEl);

      if (item.activities) {
        const actEl = document.createElement('p');
        actEl.style.cssText = 'color:#0284C7;font-weight:600;margin-bottom:4px;';
        actEl.textContent = String(item.activities);
        popupEl.appendChild(actEl);
      }

      if (item.desc) {
        const descEl = document.createElement('p');
        descEl.textContent = String(item.desc);
        popupEl.appendChild(descEl);
      }

      const linkEl = document.createElement('a');
      linkEl.href = gmapsUrl;
      linkEl.target = '_blank';
      linkEl.rel = 'noopener noreferrer';
      linkEl.textContent = 'Itinéraire Google Maps ↗';
      popupEl.appendChild(linkEl);

      const marker = L.marker(item.coords, { icon })
        .bindPopup(popupEl)
        .addTo(layer);

      marker.on('click', () => {
        setSelectedId(item.id);
      });
      markerMapRef.current[item.id] = marker;
      bounds.push(item.coords);
    });

    if (bounds.length > 0) {
      map.fitBounds(bounds, {
        padding: [40, 40],
        maxZoom: mode === 'spots' ? 14 : 6,
      });
    }
  }, [filteredItems, mode]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || mobileView !== 'map') return;
    const id = setTimeout(() => {
      map.invalidateSize({ animate: false });
      const coords = filteredItems.map((i) => i.coords).filter(Boolean);
      if (coords.length > 0 && !selectedId) {
        map.fitBounds(coords, {
          padding: [40, 40],
          maxZoom: mode === 'spots' ? 14 : 6,
        });
      }
    }, 60);
    return () => clearTimeout(id);
  }, [mobileView, filteredItems, mode, selectedId]);

  const handleSelectItem = (item) => {
    setSelectedId(item.id);
    const map = mapInstanceRef.current;
    const marker = markerMapRef.current[item.id];
    const isMobileViewport = typeof window !== 'undefined' && window.innerWidth <= 960;

    if (isMobileViewport && mobileView !== 'map' && onRequestMapView) {
      onRequestMapView();
      setTimeout(() => {
        if (map && marker) {
          map.invalidateSize();
          map.flyTo(item.coords, item.category === 'spots' ? 17 : 7, { duration: 0.65 });
          marker.openPopup();
        }
      }, 75);
      return;
    }

    if (map && marker) {
      map.flyTo(item.coords, item.category === 'spots' ? 17 : 7, { duration: 0.65 });
      marker.openPopup();
    }
  };

  return (
    <div className={`t4-map-shell is-mobile-${mobileView}`}>
      <div className="t4-map-sidebar">
        <input
          type="search"
          className="input"
          style={{ padding: '8px 12px', fontSize: '0.85rem' }}
          placeholder={`Rechercher parmi ${baseItems.length} points...`}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />

        <div className="t4-map-list">
          {filteredItems.length === 0 ? (
            <div className="text-muted-light" style={{ fontSize: '0.85rem', padding: 12 }}>
              Aucun point trouvé pour « {search} ».
            </div>
          ) : (
            filteredItems.map((item, idx) => {
              const isTravel = item.category === 'voyages';
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectItem(item)}
                  className={`t4-spot-card${selectedId === item.id ? ' is-selected' : ''}`}
                >
                  <div className="t4-spot-card__top">
                    <span className={`t4-spot-tag${isTravel ? ' is-travel' : ''}`}>
                      {isTravel ? 'Voyage AMP' : 'Spot'}
                    </span>
                    <span className="font-mono text-muted-light" style={{ fontSize: '0.72rem' }}>
                      #{idx + 1}
                    </span>
                  </div>
                  <h4>{item.name}</h4>
                  {item.activities && (
                    <div className="t4-spot-tram" style={{ color: 'var(--t4-azure)', fontWeight: 600 }}>
                      {item.activities}
                    </div>
                  )}
                  {item.desc && <p>{item.desc}</p>}
                </button>
              );
            })
          )}
        </div>
      </div>

      <div ref={mapContainerRef} className="t4-leaflet-canvas" />
    </div>
  );
}
