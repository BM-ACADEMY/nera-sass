// Animated sidebar icons. The moving parts carry `ni-*` classes; shadcn.css plays
// them when the menu item is hovered, focused or becomes the active page.
const Svg = ({ children }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

// WhatsApp Number: a ringing phone.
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

// Usage & Plan: a gauge with a sweeping needle.
export const UsageIcon = () => (
  <Svg>
    <path d="M4.2 18.5a9.5 9.5 0 1 1 15.6 0" />
    <path className="ni-needle" d="M12 14l4-4.5" />
    <circle cx="12" cy="14" r="1.2" />
  </Svg>
);

// Reports: bars growing on a chart.
export const ReportsIcon = () => (
  <Svg>
    <path d="M3 3v16a2 2 0 0 0 2 2h16" />
    <path className="ni-grow" d="M8 17v-4" />
    <path className="ni-grow ni-d1" d="M13 17V9" />
    <path className="ni-grow ni-d2" d="M18 17V5" />
  </Svg>
);

// Team: a teammate stepping in.
export const UsersIcon = () => (
  <Svg>
    <circle cx="9" cy="7.5" r="3.5" />
    <path d="M2.5 20.5v-1.5a4.5 4.5 0 0 1 4.5-4.5h4a4.5 4.5 0 0 1 4.5 4.5v1.5" />
    <path className="ni-join" d="M16 4.2a3.5 3.5 0 0 1 0 6.6M21.5 20.5v-1.5a4.5 4.5 0 0 0-3.3-4.3" />
  </Svg>
);

// Dashboard: tiles appearing one by one.
export const DashboardIcon = () => (
  <Svg>
    <rect className="ni-blink" x="3" y="3" width="7" height="9" rx="1.5" />
    <rect className="ni-blink ni-d1" x="14" y="3" width="7" height="5" rx="1.5" />
    <rect className="ni-blink ni-d2" x="14" y="12" width="7" height="9" rx="1.5" />
    <rect className="ni-blink ni-d3" x="3" y="16" width="7" height="5" rx="1.5" />
  </Svg>
);

// Leads: a funnel with a lead dropping through.
export const LeadsIcon = () => (
  <Svg>
    <path d="M3 4h18l-7 8.5V17l-4 2v-6.5z" />
    <path className="ni-drop" d="M12 22h.01" />
  </Svg>
);

// Sales Task: a clipboard being ticked off.
export const TasksIcon = () => (
  <Svg>
    <path d="M9 4H6a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-3" />
    <rect x="9" y="2.5" width="6" height="4" rx="1" />
    <path className="ni-draw" pathLength="1" d="M8.5 13.5l2.5 2.5 4.5-5" />
  </Svg>
);

// Campaigns: a paper plane taking off.
export const CampaignsIcon = () => (
  <Svg>
    <g className="ni-fly">
      <path d="M21.5 2.5L11 13M21.5 2.5L15 21l-4-8-8-4z" />
    </g>
  </Svg>
);

// AI Brain: sparkles.
export const BrainIcon = () => (
  <Svg>
    <path className="ni-pulse" d="M10 5l1.8 5.2L17 12l-5.2 1.8L10 19l-1.8-5.2L3 12l5.2-1.8z" />
    <path className="ni-blink ni-d1" d="M18.5 3v4M16.5 5h4" />
    <path className="ni-blink ni-d3" d="M18.5 17v4M16.5 19h4" />
  </Svg>
);

// Plugins: a plug going in.
export const PluginsIcon = () => (
  <Svg>
    <path className="ni-plug" d="M9 7V2.5M15 7V2.5" />
    <path d="M6 8h12v3a6 6 0 0 1-12 0zM12 17v4.5" />
  </Svg>
);

// Calendar: booked days lighting up.
export const CalendarIcon = () => (
  <Svg>
    <path d="M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM3 10h18M8 2.5V6M16 2.5V6" />
    <path className="ni-blink" d="M8 14h.01" />
    <path className="ni-blink ni-d1" d="M12 14h.01" />
    <path className="ni-blink ni-d2" d="M16 14h.01" />
    <path className="ni-blink ni-d3" d="M8 17.5h.01" />
  </Svg>
);

// API Keys: a key turning.
export const KeysIcon = () => (
  <Svg>
    <g className="ni-ring">
      <circle cx="7.5" cy="15.5" r="4.5" />
      <path d="M10.8 12.2L20.5 2.5M16 7l3 3M18.5 4.5l2 2" />
    </g>
  </Svg>
);

// Delivery Log: messages ticked as delivered.
export const DeliveryIcon = () => (
  <Svg>
    <path className="ni-draw" pathLength="1" d="M3 6l1.5 1.5L7.5 4.5" />
    <path className="ni-draw ni-d1" pathLength="1" d="M3 12.5L4.5 14l3-3" />
    <path className="ni-draw ni-d2" pathLength="1" d="M3 19l1.5 1.5 3-3" />
    <path d="M12 6h9M12 12.5h9M12 19h9" />
  </Svg>
);

// API Docs: code being written.
export const DocsIcon = () => (
  <Svg>
    <path d="M8 6l-6 6 6 6M16 6l6 6-6 6" />
    <path className="ni-draw" pathLength="1" d="M13.5 4.5l-3 15" />
  </Svg>
);

// Support: a life ring turning.
export const SupportIcon = () => (
  <Svg>
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="3.5" />
    <path className="ni-spin" d="M5.6 5.6l3.9 3.9M14.5 14.5l3.9 3.9M18.4 5.6l-3.9 3.9M9.5 14.5l-3.9 3.9" />
  </Svg>
);
