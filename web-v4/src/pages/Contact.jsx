import { useState } from 'react';
import { MapPin, Clock, CheckCircle2, Send, ChevronDown, HelpCircle } from 'lucide-react';
import { useSiteContent } from '../context/SiteContentContext';

export default function Contact() {
  const { content } = useSiteContent();
  const c = content.contact || {};
  const faqItems = Array.isArray(c.faq_items) ? c.faq_items : [];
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
          <div className="eyebrow">{c.hero_eyebrow || 'Aide & Équipe Bénévole AMP'}</div>
          <h1 className="display-xl mt-2">{c.hero_title || 'Contact & FAQ'}</h1>
          <p className="page-hero__lead">{c.hero_lead}</p>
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
            {faqItems.map((item, idx) => {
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
                  {c.meeting_title || 'Lieux de rendez-vous'}
                </h2>
                <p className="text-muted-light mt-1" style={{ fontSize: '0.92rem', marginBottom: 0 }}>
                  {c.meeting_text}
                </p>
              </div>

              <div className="card card-warm accent-bar-left mp-contact-info-card" style={{ flex: 1 }}>
                <Clock size={20} className="text-accent-light" />
                <h2 className="display-md mt-2" style={{ fontSize: '1.15rem' }}>
                  {c.trial_title || 'Séance d’essai'}
                </h2>
                <p className="text-muted-light mt-1" style={{ fontSize: '0.92rem', marginBottom: 0 }}>
                  {c.trial_text}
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
                    {c.form_success_text || 'Merci, un bénévole vous répondra rapidement.'}{' '}
                    (<strong>{email}</strong>)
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
