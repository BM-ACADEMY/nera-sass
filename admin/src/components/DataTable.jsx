import React, { useEffect, useMemo, useState } from 'react';
import { FiChevronLeft, FiChevronRight, FiChevronUp, FiChevronDown, FiInbox } from 'react-icons/fi';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Empty, TableSkeleton } from './layout/PageKit';

// Small client-side table on top of the shadcn Table primitives. Columns take
// { key, title, render(row), sorter(a, b), className, width }. On a phone every
// row is a block: the first column on top, the rest as label and value, and
// `wide` columns over the full width.
const DataTable = ({ columns, data = [], rowKey = 'id', loading = false, pageSize = 10, emptyText = 'No data found.' }) => {
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState(null); // { key, dir: 1 | -1 }

  const sorted = useMemo(() => {
    if (!sort) return data;
    const col = columns.find((c) => c.key === sort.key);
    if (!col?.sorter) return data;
    return [...data].sort((a, b) => col.sorter(a, b) * sort.dir);
  }, [data, sort, columns]);

  const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize));
  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  const rows = sorted.slice((page - 1) * pageSize, page * pageSize);

  const toggleSort = (key) => {
    setSort((s) => {
      if (!s || s.key !== key) return { key, dir: 1 };
      if (s.dir === 1) return { key, dir: -1 };
      return null;
    });
  };

  if (!rows.length) return loading ? <TableSkeleton /> : <Empty icon={FiInbox} title={emptyText} />;

  const cell = (col, row) => (col.render ? col.render(row) : row[col.key]);
  const [main, ...others] = columns;
  const facts = others.filter((col) => col.title && col.key !== 'actions');
  const actions = others.find((col) => col.key === 'actions');

  return (
    <div aria-busy={loading} className={cn('transition-opacity', loading && 'opacity-60')}>
      <ul className="divide-y divide-border md:hidden">
        {rows.map((row) => (
          <li key={row[rowKey]} className="flex flex-col gap-3 px-5 py-4">
            <div>{cell(main, row)}</div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
              {facts.map((col) => (
                <div key={col.key} className={cn('min-w-0', col.wide && 'col-span-2')}>
                  <dt className="mb-0.5 text-xs text-muted-foreground">{col.title}</dt>
                  <dd className="text-sm break-words">{cell(col, row)}</dd>
                </div>
              ))}
            </dl>
            {actions && cell(actions, row)}
          </li>
        ))}
      </ul>
      <Table className="max-md:hidden">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            {columns.map((col) => (
              <TableHead key={col.key} style={col.width ? { width: col.width } : undefined} className={col.headClassName}>
                {col.sorter ? (
                  <button type="button" onClick={() => toggleSort(col.key)} className="inline-flex cursor-pointer items-center gap-1 hover:text-foreground">
                    {col.title}
                    {sort?.key === col.key && (sort.dir === 1 ? <FiChevronUp /> : <FiChevronDown />)}
                  </button>
                ) : col.title}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row[rowKey]}>
              {columns.map((col) => (
                <TableCell key={col.key} className={col.className}>
                  {cell(col, row)}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>

      {pageCount > 1 && (
        <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3 sm:px-6">
          <span className="mr-2 text-xs text-muted-foreground">
            Page {page} of {pageCount}
          </span>
          <Button variant="outline" size="icon" className="size-8" aria-label="Previous page" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            <FiChevronLeft />
          </Button>
          <Button variant="outline" size="icon" className="size-8" aria-label="Next page" disabled={page >= pageCount} onClick={() => setPage((p) => p + 1)}>
            <FiChevronRight />
          </Button>
        </div>
      )}
    </div>
  );
};

export default DataTable;
