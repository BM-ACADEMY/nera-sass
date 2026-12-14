const clients = [
  ['bm-techx-logo-black.png', 'BM TechX'],
  ['the-plot-logo-on-white.png', 'The Plot One'],
  ['core-talent-logo.png', 'Core Talents'],
  ['bm-academy-logo.png', 'BM Academy'],
  ['dadas.png', "Dada's Kitchen"],
  ['edu-consultant.png', 'EDU Consultants'],
  ['travellers-need.png', 'Travellers Need'],
  ['velaivaaipu.png', 'Velaivaaipu'],
  ['afra-ventures.png', 'AFRA Ventures'],
]

export default function Marquee() {
  const row = [...clients, ...clients]
  return (
    <section className="marquee" aria-label="Businesses that sell on WhatsApp with Getnera">
      <p className="marquee-label">Built for businesses that sell on WhatsApp</p>
      <div className="marquee-mask">
        <div className="marquee-row">
          {row.map(([file, name], i) => (
            <span key={i} className="mq-logo" aria-hidden={i >= clients.length}>
              <img src={`/clients/${file}`} alt={i < clients.length ? name : ''} loading="lazy" draggable="false" />
            </span>
          ))}
        </div>
      </div>
    </section>
  )
}
