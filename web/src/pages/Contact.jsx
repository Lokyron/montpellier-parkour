import { useState } from 'react';
import { Mail, MapPin, Clock, CheckCircle2, Send } from 'lucide-react';

export default function Contact() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [topic, setTopic] = useState('essai');
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState(false);

  const handleSubmit = (e) => {
    e.preventDefault();
    setSent(true);
  };

  return (
    <>
      <section className="page-hero">
        <div className="container">
          <div className="eyebrow">Équipe Bénévole AMP</div>
          <h1 className="display-xl mt-2">Contact &amp; Essai</h1>
          <p className="page-hero__lead">
            Une question sur les cours 10-14 ans, +15 ans, les stages ou un cours d’essai ?
            Écrivez-nous directement.
          </p>
        </div>
      </section>

      <section className="section band-light">
        <div className="container">
          <div className="grid grid-2" style={{ gap: 36, alignItems: 'start' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="card card-offwhite">
                <Mail size={20} className="text-accent-light" />
                <h2 className="display-md mt-2" style={{ fontSize: '1.15rem' }}>
                  Messagerie Association
                </h2>
                <p className="text-muted-light mt-1" style={{ fontSize: '0.92rem' }}>
                  contact@montpellierparkour.fr
                </p>
              </div>

              <div className="card card-offwhite">
                <MapPin size={20} className="text-accent-light" />
                <h2 className="display-md mt-2" style={{ fontSize: '1.15rem' }}>
                  Gymnase &amp; Terrains Extérieurs
                </h2>
                <p className="text-muted-light mt-1" style={{ fontSize: '0.92rem' }}>
                  Palais Universitaire des sports - 1243 Av. du Pic Saint-Loup, Montpellier (jeudi
                  soir groupes Avancés) + spots extérieurs accessibles en Tramway.
                </p>
              </div>

              <div className="card card-warm accent-bar-left">
                <Clock size={20} className="text-accent-light" />
                <h2 className="display-md mt-2" style={{ fontSize: '1.15rem' }}>
                  Séance d’essai
                </h2>
                <p className="text-muted-light mt-1" style={{ fontSize: '0.92rem', marginBottom: 0 }}>
                  Prévenez-nous avant de venir sur un créneau débutant (Mercredi/Samedi pour les
                  10-14 ans, Mardi/Dimanche pour les +15 ans) afin que l’encadrant vous confirme le
                  point de rendez-vous exact.
                </p>
              </div>
            </div>

            <div className="card card-offwhite">
              <div className="eyebrow eyebrow--light">Formulaire</div>
              <h2 className="display-md mt-1">Envoyer un message</h2>

              {sent ? (
                <div className="alert alert-success mt-3">
                  <CheckCircle2 size={18} style={{ flexShrink: 0 }} />
                  <div>
                    Message enregistré ! Un membre du bureau bénévole (Théo, Manon ou Floriane)
                    vous répondra rapidement à <strong>{email}</strong>.
                  </div>
                </div>
              ) : (
                <form
                  onSubmit={handleSubmit}
                  className="mt-3"
                  style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
                >
                  <label className="field">
                    <span className="field-label">Nom complet</span>
                    <input
                      className="input"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Prénom Nom"
                    />
                  </label>

                  <label className="field">
                    <span className="field-label">E-mail</span>
                    <input
                      type="email"
                      className="input"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="vous@exemple.fr"
                    />
                  </label>

                  <label className="field">
                    <span className="field-label">Objet</span>
                    <select
                      className="select"
                      value={topic}
                      onChange={(e) => setTopic(e.target.value)}
                    >
                      <option value="essai">Demande de séance d’essai</option>
                      <option value="adhesion">Question sur l’adhésion / Pass’Sport</option>
                      <option value="stages">Stages vacances &amp; événements</option>
                      <option value="partenariat">Partenariat / Intervention</option>
                    </select>
                  </label>

                  <label className="field">
                    <span className="field-label">Message</span>
                    <textarea
                      className="textarea"
                      rows={4}
                      required
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder="Précisez votre âge / niveau ou le groupe souhaité..."
                    />
                  </label>

                  <button type="submit" className="btn btn-dark btn-lg">
                    <Send size={16} />
                    <span>Envoyer</span>
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
