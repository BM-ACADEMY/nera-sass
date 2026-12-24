import LegalPage from './legal/LegalPage.jsx';
import { sections, meta } from '../../../landingpage/src/legal/dataDeletion.jsx';

export function DataDeletion() {
  return <LegalPage meta={meta} sections={sections} />;
}

export default DataDeletion;
