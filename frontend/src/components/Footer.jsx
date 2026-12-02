import { Link } from 'react-router-dom';
import { PPAC_TABLE_URL, PPAC_TERMS_URL } from '../content/site';
import identity from '../content/identity.json';
import snapshot from '../generated/snapshot.json';

export default function Footer() {
  const { person, project } = identity;
  return (
    <footer className="site-footer">
      <div className="wrap footer-grid">
        <div>
          <p className="footer-byline">
            {`${project.name} · Built and maintained by `}
            <a href={person.url} target="_blank" rel="noopener noreferrer">
              {person.name}
            </a>
          </p>
          <p>
            {snapshot.meta.attribution}. Prices are the figures in{' '}
            <a href={PPAC_TABLE_URL} rel="noopener noreferrer">
              PPAC&rsquo;s metro price table
            </a>
            , reused under PPAC&rsquo;s{' '}
            <a href={PPAC_TERMS_URL} rel="noopener noreferrer">
              terms
            </a>
            . This service is not run by PPAC or by any oil marketing company.
          </p>
        </div>

        <nav aria-label="Footer navigation" className="footer-nav">
          <Link to="/docs">Docs</Link>
          <Link to="/playground">Playground</Link>
          <Link to="/guides">Guides</Link>
          <Link to="/about">About &amp; Contact</Link>
          <Link to="/status">Status</Link>
          <a href={project.repo} target="_blank" rel="noopener noreferrer">GitHub</a>
          <a href="/llms.txt">llms.txt</a>
          <a href="/openapi.json">OpenAPI</a>
        </nav>
      </div>
    </footer>
  );
}
