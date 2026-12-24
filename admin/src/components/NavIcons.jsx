import React from 'react';

// Animated sidebar icons. The moving parts carry `ni-*` classes; style.css plays
// them when the menu item is hovered, focused or becomes the active page.
const Svg = ({ children }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

// Workspaces: an office building whose windows light up.
export const WorkspacesIcon = () => (
  <Svg>
    <path d="M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16M3 21h18M10 21v-4h4v4" />
    <path className="ni-blink" d="M9 8h.01" />
    <path className="ni-blink ni-d1" d="M15 8h.01" />
    <path className="ni-blink ni-d2" d="M9 12.5h.01" />
    <path className="ni-blink ni-d3" d="M15 12.5h.01" />
  </Svg>
);

// WhatsApp Numbers: a ringing phone.
export const NumbersIcon = () => (
  <Svg>
    <g className="ni-ring">
      <rect x="7" y="3" width="10" height="18" rx="2" />
      <path d="M11 17.5h2" />
    </g>
    <path className="ni-blink" d="M3.5 9.5v5" />
    <path className="ni-blink ni-d1" d="M20.5 9.5v5" />
  </Svg>
);

// Templates: a message whose lines write themselves.
export const TemplatesIcon = () => (
  <Svg>
    <path d="M20 3H4a1 1 0 0 0-1 1v17l4-4h13a1 1 0 0 0 1-1V4a1 1 0 0 0-1-1z" />
    <path className="ni-draw" pathLength="1" d="M7.5 8h9" />
    <path className="ni-draw ni-d2" pathLength="1" d="M7.5 12h6" />
  </Svg>
);

// Campaigns: a megaphone sending out waves.
export const CampaignsIcon = () => (
  <Svg>
    <path d="M3 10v4a1 1 0 0 0 1 1h3l7 4.5v-15L7 9H4a1 1 0 0 0-1 1z" />
    <path className="ni-blink" d="M17.5 9.5a4 4 0 0 1 0 5" />
    <path className="ni-blink ni-d2" d="M20 7a8 8 0 0 1 0 10" />
  </Svg>
);

// OpenRouter usage: a gauge with a sweeping needle.
export const UsageIcon = () => (
  <Svg>
    <path d="M4.2 18.5a9.5 9.5 0 1 1 15.6 0" />
    <path className="ni-needle" d="M12 14l4-4.5" />
    <circle cx="12" cy="14" r="1.2" />
  </Svg>
);

// Payments: a card whose details are being filled in.
export const PaymentsIcon = () => (
  <Svg>
    <rect x="2.5" y="5" width="19" height="14" rx="2" />
    <path d="M2.5 10h19" />
    <path className="ni-draw" pathLength="1" d="M6.5 15h4" />
    <path className="ni-blink ni-d2" d="M16.5 15h1" />
  </Svg>
);

// Plans & prices: a price tag.
export const PlansIcon = () => (
  <Svg>
    <path d="M3 11.5V4a1 1 0 0 1 1-1h7.5L21 12.5 12.5 21z" />
    <path className="ni-blink" d="M7.5 7.5h.01" />
    <path className="ni-draw" pathLength="1" d="M10.5 13.5l3-3" />
  </Svg>
);

// Announcements: a megaphone calling out.
export const AnnouncementsIcon = () => (
  <Svg>
    <path d="M3 10v4h4l8 5V5L7 10zM7 14v5.5h3V16" />
    <path className="ni-blink" d="M18.5 9a4.2 4.2 0 0 1 0 6" />
  </Svg>
);

// Founder Reports: bars growing on a chart.
export const ReportsIcon = () => (
  <Svg>
    <path d="M3 3v16a2 2 0 0 0 2 2h16" />
    <path className="ni-grow" d="M8 17v-4" />
    <path className="ni-grow ni-d1" d="M13 17V9" />
    <path className="ni-grow ni-d2" d="M18 17V5" />
  </Svg>
);

// Waitlist: a clock with a turning hand.
export const WaitlistIcon = () => (
  <Svg>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 12l3.5 2" />
    <path className="ni-spin" d="M12 12V7" />
  </Svg>
);

// Workflow Logs: two steps being connected.
export const WorkflowIcon = () => (
  <Svg>
    <rect x="3" y="3" width="7" height="7" rx="1.5" />
    <path className="ni-draw" pathLength="1" d="M6.5 10v5a2.5 2.5 0 0 0 2.5 2.5h5" />
    <rect className="ni-pop" x="14" y="14" width="7" height="7" rx="1.5" />
  </Svg>
);

// Users & Team: a teammate stepping in.
export const UsersIcon = () => (
  <Svg>
    <circle cx="9" cy="7.5" r="3.5" />
    <path d="M2.5 20.5v-1.5a4.5 4.5 0 0 1 4.5-4.5h4a4.5 4.5 0 0 1 4.5 4.5v1.5" />
    <path className="ni-join" d="M16 4.2a3.5 3.5 0 0 1 0 6.6M21.5 20.5v-1.5a4.5 4.5 0 0 0-3.3-4.3" />
  </Svg>
);

// Support Tickets: a life ring turning.
export const SupportIcon = () => (
  <Svg>
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="3.5" />
    <path className="ni-spin" d="M5.6 5.6l3.9 3.9M14.5 14.5l3.9 3.9M18.4 5.6l-3.9 3.9M9.5 14.5l-3.9 3.9" />
  </Svg>
);
