import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './shadcn.css'
import './index.css'
import './alliance.css'
import App from './App.jsx'
import { installFriendlyAxiosErrors } from './services/axiosFriendly.js'
import { API_URL } from './services/api.js'
import { startTheme } from './theme/runtime.js'

// Direct axios calls show plain-language errors too.
installFriendlyAxiosErrors()

// Colours chosen in the admin panel; the app does not wait for them.
startTheme('customer', API_URL)

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
