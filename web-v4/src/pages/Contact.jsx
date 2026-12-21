import { useState } from 'react';
import { MapPin, Clock, CheckCircle2, Send, ChevronDown, HelpCircle } from 'lucide-react';

const FAQ_ITEMS = [
  {
    q: 'Comment faire une séance d’essai avant de m’inscrire ?',
    a: 'Les séances d’essai sont possibles sur les créneaux Débutants (Mercredi/Samedi pour les 10–14 ans, Mardi/Dimanche pour les +15 ans). Prévenez-nous via le formulaire ci-dessous afin que l’encadrant vous confirme l’arrêt de tram exact de rendez-vous.',
  },
  {
    q: 'Où ont lieu les entraînements en extérieur ?',
    a: 'Pour les cours en extérieur, le lieu de rendez-vous est un arrêt de tramway de Montpellier. L’arrêt exact est diffusé chaque semaine aux adhérents via l’Espace Membre et/ou l’application.',
  },
  {
    q: 'Quelle tenue et quel équipement faut-il prévoir ?',
    a: 'Une tenue de sport confortable (jogging ou short), une paire de baskets propres à semelle souple avec une bonne accroche, et une gourde d’eau. Le t-shirt officiel AMP est proposé en option lors de votre inscription.',
  },
  {
    q: 'Quels sont les tarifs et les aides acceptées (Pass’Sport, Coup de Pouce) ?',
    a: 'La cotisation annuelle est de 180 € (10–14 ans et +15 ans Avancé) ou 160 € (+15 ans Débutant), incluant licence FPK et assurance (t-shirt officiel AMP en option). Les aides Pass’Sport et Coup de Pouce Jeune sont applicables directement lors de votre inscription en ligne.',
  },
  {
    q: 'Faut-il un certificat médical obligatoire ?',
    a: 'Pour les pratiquants majeurs (18 ans et plus), un certificat médical mentionnant « apte à la pratique du parkour » est requis. Pour les mineurs, le questionnaire de santé (9 questions) suffit s’il comporte uniquement des réponses « Non ».',
  },
  {
    q: 'Comment récupérer une commande de la boutique ?',
    a: 'Il n’y a aucun frais de port : les articles commandés sur la boutique sont remis en main propre par les encadrants lors des entraînements hebdomadaires. Vous êtes prévenu dans votre Espace Membre dès que votre commande est prête.',
  },
];

export default function Contact() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [topic, setTopic] = useState('essai');
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState(false);
  const [openFaq, setOpenFaq] = useState(0);

  const handleSubmit = (e) => {
    e.preventDefault();
    setSent(true);
  };

  return (
    <>
      <section className="page-hero">
        <div className="container">
          <div className="eyebrow">Aide &amp; Équipe Bénévole AMP</div>
          <h1 className="display-xl mt-2">Contact &amp; FAQ</h1>
          <p className="page-hero__lead">
            Retrouvez d’abord les réponses aux questions les plus fréquentes. Si besoin,
            écrivez directement à l’équipe bénévole.
          </p>
        </div>
      </section>

      {/* Section 1 : FAQ */}
      <section className="section band-light" style={{ paddingBottom: 32 }}>
        <div className="container">
          <div className="flex-row mb-3" style={{ gap: 10 }}>
            <HelpCircle size={20} className="text-accent-light" />
            <div>
              <div className="eyebrow eyebrow--light">Questions fréquentes</div>
              <h2 className="display-md">Foire aux questions</h2>
            </div>
          </div>

          <div className="faq-list">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={idx} className="faq-item">
                  <button
                    type="button"
                    className="faq-item__btn"
                    onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                    aria-expanded={isOpen}
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      size={18}
                      style={{
                        flexShrink: 0,
                        transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                        transition: 'transform 0.2s ease',
                      }}
                    />
                  </button>
                  {isOpen && <div className="faq-item__answer">{item.a}</div>}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Section 2 : Contact direct */}
      <section className="section band-light" style={{ paddingTop: 28 }}>
        <div className="container">
          <div className="grid grid-2 mp-contact-grid" style={{ gap: 28, alignItems: 'stretch' }}>
            <div className="mp-contact-info-col" style={{ display: 'flex', flexDirection: 'column', gap: 16, justifyContent: 'space-between' }}>
              <div className="card card-offwhite mp-contact-info-card" style={{ flex: 1 }}>
                <MapPin size={20} className="text-accent-light" />
                <h2 className="display-md mt-2" style={{ fontSize: '1.15rem' }}>
                  Lieux de rendez-vous
                </h2>
                <p className="text-muted-light mt-1" style={{ fontSize: '0.92rem', marginBottom: 0 }}>
                  Les séances se déroulent en extérieur sur les spots de Montpellier : l’arrêt de
                  tram de rendez-vous est diffusé chaque semaine via l’espace membre et
                  l’application. (Les groupes Avancés disposent également d’un créneau hebdomadaire
                  au Palais Universitaire des sports le jeudi soir.)
                </p>
              </div>

              <div className="card card-warm accent-bar-left mp-contact-info-card" style={{ flex: 1 }}>
                <Clock size={20} className="text-accent-light" />
                <h2 className="display-md mt-2" style={{ fontSize: '1.15rem' }}>
                  Séance d’essai
                </h2>
                <p className="text-muted-light mt-1" style={{ fontSize: '0.92rem', marginBottom: 0 }}>
                  Prévenez-nous avant de venir sur un créneau débutant (Mercredi/Samedi pour les
                  10-14 ans, Mardi/Dimanche pour les +15 ans) afin que l’encadrant vous confirme
                  l’arrêt de tram de rendez-vous.
                </p>
              </div>
            </div>

            <div className="card card-offwhite mp-contact-form-card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: '20px 22px' }}>
              <div>
                <div className="eyebrow eyebrow--light">Formulaire</div>
                <h2 className="display-md mt-1">Envoyer un message</h2>
              </div>

              {sent ? (
                <div className="alert alert-success mt-2">
                  <CheckCircle2 size={18} style={{ flexShrink: 0 }} />
                  <div>
                    Message enregistré ! Un membre du bureau bénévole (Théo, Manon ou Floriane)
                    vous répondra rapidement à <strong>{email}</strong>.
                  </div>
                </div>
              ) : (
                <form
                  onSubmit={handleSubmit}
                  className="mt-2"
                  style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
                >
                  <div className="grid grid-2" style={{ gap: 10 }}>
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
                  </div>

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
                      required
                      rows={3}
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder="Précisez l’âge du pratiquant et le créneau souhaité..."
                    />
                  </label>

                  <button type="submit" className="btn btn-primary btn-sm mp-contact-submit" style={{ alignSelf: 'flex-start' }}>
                    <Send size={15} />
                    <span>Envoyer à l’équipe</span>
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
