import { useEffect } from 'react';

// The legal pages live on getnera.in only, so the app and the website never drift apart (#510).
const TARGET = 'https://getnera.in/data-deletion/';

export function DataDeletion() {
  useEffect(() => { window.location.replace(TARGET); }, []);
  return (
    <div style={{ padding: 40, fontFamily: 'sans-serif', textAlign: 'center' }}>
      Opening <a href={TARGET}>Data Deletion</a>…
    </div>
  );
}

export default DataDeletion;
