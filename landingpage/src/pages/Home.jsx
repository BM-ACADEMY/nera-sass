import { useState } from 'react'
import Layout from '../components/Layout'
import HelpWidget from '../components/HelpWidget'
import Hero from '../sections/Hero'
import Marquee from '../sections/Marquee'
import IntegrationFlow from '../sections/IntegrationFlow'
import Statement from '../sections/Statement'
import Features from '../sections/Features'
import HowItWorks from '../sections/HowItWorks'
import MoreFeatures from '../sections/MoreFeatures'
import Faq from '../sections/Faq'
import OtpPricing from '../sections/OtpPricing'
import Pricing from '../sections/Pricing'
import Contact from '../sections/Contact'

const links = [
  { href: '#features', label: 'Features', minor: true },
  { href: '#flow', label: 'How it works', minor: true },
  { href: '#pricing', label: 'Plans', minor: true },
  { href: '#otp-pricing', label: 'OTP pricing', minor: true },
  { href: 'https://app.getnera.in/login', label: 'Login' },
  { href: '#contact', label: 'Join the waitlist', cta: true },
]

export default function Home() {
  const [plan, setPlan] = useState('general')
  return (
    <Layout links={links} menu>
      <main>
        <Hero />
        <Marquee />
        <IntegrationFlow />
        <Statement />
        <Features />
        <HowItWorks />
        <MoreFeatures />
        <Pricing onPlan={setPlan} />
        <OtpPricing onPlan={setPlan} />
        <Faq />
        <Contact plan={plan} onPlan={setPlan} />
      </main>
      <HelpWidget />
    </Layout>
  )
}
