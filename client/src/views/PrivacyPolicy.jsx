import LegalPage from './legal/LegalPage.jsx';
import { sections, meta } from '../../../landingpage/src/legal/privacy.jsx';

export function PrivacyPolicy() {
  return <LegalPage meta={meta} sections={sections} />;
}

export default PrivacyPolicy;
