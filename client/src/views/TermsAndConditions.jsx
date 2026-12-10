import { useEffect } from 'react';

// The legal pages live on getnera.in only, so the app and the website never drift apart (#510).
const TARGET = 'https://getnera.in/terms/';

export function TermsAndConditions() {
  useEffect(() => { window.location.replace(TARGET); }, []);
  return (
    <div style={{ padding: 40, fontFamily: 'sans-serif', textAlign: 'center' }}>
      Opening <a href={TARGET}>Terms of Service</a>…
    </div>
  );
}

export default TermsAndConditions;
