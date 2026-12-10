import LegalPage from './legal/LegalPage.jsx';
import { sections, meta } from '../../../landingpage/src/legal/terms.jsx';

export function TermsAndConditions() {
  return <LegalPage meta={meta} sections={sections} />;
}

export default TermsAndConditions;
