import React from 'react';
import { Link } from 'react-router-dom';
import { FiChevronRight, FiHome } from 'react-icons/fi';

// Header trail: home > section > page > item. `items`: [{ label, to? }]; the
// last one is the current page and doubles as the page heading. Small screens
// keep only the linked parents and the current page.
const PageBreadcrumbs = ({ items }) => (
  <nav aria-label="Breadcrumb" className="min-w-0">
    <ol className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
      <li className="hidden shrink-0 sm:block">
        <Link to="/dashboard/workspaces" aria-label="Home" className="flex rounded-sm p-1 transition-colors hover:text-foreground">
          <FiHome className="size-4" />
        </Link>
      </li>
      {items.map(({ label, to }, index) => {
        const current = index === items.length - 1;
        return (
          <li
            key={`${index}-${label}`}
            className={current ? 'flex min-w-0 items-center gap-1.5' : `${to ? 'flex' : 'hidden sm:flex'} shrink-0 items-center gap-1.5`}
          >
            <FiChevronRight aria-hidden="true" className={`size-3.5 shrink-0 text-slate-400 ${index === 0 || !items[index - 1].to ? 'hidden sm:block' : ''}`} />
            {current && <h1 aria-current="page" className="truncate text-[15px] font-semibold text-foreground">{label}</h1>}
            {!current && (to
              ? <Link to={to} className="transition-colors hover:text-foreground">{label}</Link>
              : <span>{label}</span>)}
          </li>
        );
      })}
    </ol>
  </nav>
);

export default PageBreadcrumbs;
