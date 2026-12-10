import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import './legal.css';

// Same text as getnera.in: the content comes from landingpage/src/legal (#510).
export default function LegalPage({ meta, sections }) {
  useEffect(() => {
    document.title = `${meta.title} | Getnera`;
    window.scrollTo(0, 0);
  }, [meta.title]);

  return (
    <div className="gl">
      <header className="gl-nav">
        <a className="brand" href="https://getnera.in">Get<em>nera</em></a>
        <nav>
          <Link to="/privacy-policy">Privacy</Link>
          <Link to="/terms-and-conditions">Terms</Link>
          <Link to="/data-deletion">Data deletion</Link>
          <Link to="/login" className="cta">Login</Link>
        </nav>
      </header>
      <main>
        <header className="legal-hero">
          <div className="wrap">
            <h1>{meta.title}</h1>
            <p className="legal-meta">
              <span className="pill">Effective date: {meta.updated}</span>
              <span>{meta.intro}</span>
            </p>
          </div>
        </header>
        <div className="wrap legal-body">
          <aside className="legal-toc" aria-label="On this page">
            <p>On this page</p>
            <ol>
              {sections.map((s) => (
                <li key={s.id}><a href={`#${s.id}`}>{s.title}</a></li>
              ))}
            </ol>
          </aside>
          <article className="legal-content">
            {sections.map((s) => (
              <section key={s.id} id={s.id} className="legal-section">
                <h2>{s.title}</h2>
                {s.body}
              </section>
            ))}
          </article>
        </div>
      </main>
      <footer className="gl-foot">
        <span>© {new Date().getFullYear()} Afra Ventures Private Limited · <a href="mailto:support@getnera.in">support@getnera.in</a> · <a href="tel:+918015359971">+91 80153 59971</a></span>
        <div>
          <Link to="/privacy-policy">Privacy Policy</Link>
          <Link to="/data-deletion">Data deletion</Link>
          <Link to="/terms-and-conditions">Terms of Service</Link>
          <a href="https://getnera.in">getnera.in</a>
        </div>
      </footer>
    </div>
  );
}
