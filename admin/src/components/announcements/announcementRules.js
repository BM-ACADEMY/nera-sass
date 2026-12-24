export const AUDIENCES = [['all', 'Everyone'], ['full', 'Full app'], ['api_only', 'API-only']];
export const FREQUENCIES = [['login', 'Once per login'], ['once', 'Once only']];

export const draftOf = (row) => ({
  title: row?.title || '', alt: row?.alt || '', link: row?.link || '', starts_on: row?.starts_on || '', ends_on: row?.ends_on || '',
  audience: row?.audience || 'all', frequency: row?.frequency || 'login', max_times: String(row?.max_times || 3),
});

/** What the server expects. The maximum only counts for "Once per login". */
export const bodyOf = ({ max_times, ...draft }) => ({
  ...draft, title: draft.title.trim(), alt: draft.alt.trim(), link: draft.link.trim() || null, starts_on: draft.starts_on || null, ends_on: draft.ends_on || null,
  ...(draft.frequency === 'login' ? { max_times: Number(max_times) } : {}),
});

/** A hint while typing; the server checks the link again (services/announcements.js). */
export function linkError(value) {
  const link = value.trim();
  if (!link || (/^\/(?!\/)/.test(link) && !/[\\\s]/.test(link)) || /^https:\/\/[^/\\\s@]+(\/[^\\\s]*|[?#][^\\\s]*)?$/i.test(link)) return '';
  return 'Start with https:// or, for a page of the panel, with one /';
}
