// Same palette as the admin panel (Tailwind slate + blue), so inline-styled
// pages match the shadcn components.
export const C = {
  bg: "#f8fafc",
  surface: "#ffffff",
  card: "#ffffff",
  border: "#e2e8f0",
  accent: "#2563eb",
  accentDim: "#eff6ff",
  blue: "#2563eb",
  green: "#16a34a",
  red: "#ef4444",
  purple: "#7c3aed",
  pink: "#db2777",
  text: "#1e293b",
  muted: "#64748b",
  dim: "#94a3b8",
};

// The same palette with the teal accent of the sidebar (components/layout/panel.css).
export const PANEL = { ...C, accent: "#086561", accentDim: "#f0fdfa" };

// Brand actions (main buttons, active tabs, links) in inline styles: they follow
// the panel's theme (src/theme) and keep the page's own accent without one. CSS
// only; charts and status colours stay on C.
const brandOf = (accent) => ({
  fill: `var(--brand-600, ${accent})`,
  onFill: "var(--primary-foreground)",
  text: `var(--brand-text, ${accent})`,
});
export const BRAND = brandOf(C.accent);
export const PANEL_BRAND = brandOf(PANEL.accent);

export const STYLE = [
  "@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap');",
  "*, *::before, *::after { box-sizing: border-box; }",
  "body { font-family:'Inter',sans-serif; background:#f8fafc; color:#1e293b; }",
  "::-webkit-scrollbar{width:6px;height:6px}",
  "::-webkit-scrollbar-track{background:transparent}",
  "::-webkit-scrollbar-thumb{background:#cbd5e1;border-radius:4px}",
  "input,textarea,select{font-family:'Inter',sans-serif}",
  "button{cursor:pointer}",
  "/* Responsive Classes */",
  "@media (max-width: 768px) {",
  "  .grid-responsive { grid-template-columns: 1fr !important; }",
  "  .grid-responsive > * { min-width: 0; }",
  "  .flex-responsive { flex-direction: column !important; }",
  "  .hide-mobile { display: none !important; }",
  "  .show-mobile { display: block !important; }",
  "  .mobile-overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.6); z-index: 1000; }",
  "  .mobile-sidebar { position: fixed !important; z-index: 1001 !important; height: 100vh; left: 0; top: 0; transform: translateX(0); transition: transform 0.3s; }",
  "  .mobile-sidebar.closed { transform: translateX(-100%); }",
  "  .table-responsive { overflow-x: auto !important; -webkit-overflow-scrolling: touch; width: 100%; }",
  "  .table-responsive table { min-width: 700px; }",
  "  .table-responsive th, .table-responsive td { white-space: nowrap; }",
  "  .p-mobile { padding: 16px !important; }",
  "  .gap-mobile { gap: 12px !important; }",
  "  .h-auto-mobile { height: auto !important; }",
  "  .flex-col-mobile { flex-direction: column !important; align-items: stretch !important; }",
  "  .flex-col-mobile > * { min-width: 0; }",
  "  .w-full-mobile { width: 100% !important; }",
  "}"
].join("\n");
