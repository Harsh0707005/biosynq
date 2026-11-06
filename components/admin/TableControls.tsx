'use client';

import { ArrowDown, ArrowUp, ChevronsUpDown, SlidersHorizontal, X } from 'lucide-react';
import Dropdown from '@/components/admin/Dropdown';

/**
 * Sorting and active-filter chrome shared by the admin list pages, so IPDs and Users behave
 * the same way: click a header to sort by it, click again to reverse, and see every filter
 * that is narrowing the list in one row above the table.
 *
 * The filter chips exist because both pages stack several independent filters — tabs, status
 * dropdowns, a date range, a search — and an empty table gave no clue which of them was
 * responsible.
 */

export type SortDir = 'asc' | 'desc';

export interface SortState<K extends string = string> {
    key: K;
    dir: SortDir;
}

/**
 * Picks the next sort state for a header click. Clicking the active column flips direction;
 * clicking a new one starts at that column's natural direction — newest-first for dates and
 * A-to-Z for text, which is what you expect before you have expressed a preference.
 */
export function nextSort<K extends string>(
    current: SortState<K>,
    key: K,
    defaultDir: SortDir = 'asc',
): SortState<K> {
    if (current.key === key) return { key, dir: current.dir === 'asc' ? 'desc' : 'asc' };
    return { key, dir: defaultDir };
}

export function SortableTh<K extends string>({
    label,
    sortKey,
    sort,
    onSort,
    defaultDir = 'asc',
    className = '',
}: {
    label: string;
    /** Omit to render a plain, non-sortable header. */
    sortKey?: K;
    sort: SortState<K>;
    onSort: (next: SortState<K>) => void;
    defaultDir?: SortDir;
    className?: string;
}) {
    const base = 'text-left px-4 py-3.5 text-xs font-semibold uppercase tracking-wider';

    if (!sortKey) {
        return <th className={`${base} text-slate-400 ${className}`}>{label}</th>;
    }

    const active = sort.key === sortKey;
    const Icon = !active ? ChevronsUpDown : sort.dir === 'asc' ? ArrowUp : ArrowDown;

    return (
        <th className={`${base} p-0 ${className}`} aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
            <button
                type="button"
                onClick={() => onSort(nextSort(sort, sortKey, defaultDir))}
                title={`Sort by ${label.toLowerCase()}`}
                className={`group inline-flex items-center gap-1 w-full ${base} transition-colors cursor-pointer ${
                    active ? 'text-slate-700' : 'text-slate-400 hover:text-slate-600'
                }`}
            >
                {label}
                <Icon
                    size={12}
                    className={active ? 'text-teal-600' : 'text-slate-300 group-hover:text-slate-400'}
                />
            </button>
        </th>
    );
}

export interface ActiveFilter {
    /** Stable key, used for React and nothing else. */
    key: string;
    /** What is being filtered, e.g. "Status". */
    label: string;
    /** What it is filtered to, e.g. "Released to user". */
    value: string;
    onClear: () => void;
}

export function ActiveFilters({
    filters,
    onClearAll,
    resultCount,
}: {
    filters: ActiveFilter[];
    onClearAll: () => void;
    /** Shown alongside the chips so the count is attached to the filters that produced it. */
    resultCount?: number;
}) {
    if (filters.length === 0) return null;

    return (
        <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs text-slate-400 mr-0.5">
                {typeof resultCount === 'number'
                    ? `${resultCount} ${resultCount === 1 ? 'result' : 'results'} ·`
                    : 'Filtered by'}
            </span>
            {filters.map((f) => (
                <span
                    key={f.key}
                    className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-lg border border-slate-200 bg-white text-xs text-slate-600"
                >
                    <span className="text-slate-400">{f.label}:</span>
                    <span className="font-medium text-slate-700">{f.value}</span>
                    <button
                        type="button"
                        onClick={f.onClear}
                        title={`Remove ${f.label.toLowerCase()} filter`}
                        className="text-slate-300 hover:text-slate-600 transition-colors cursor-pointer"
                    >
                        <X size={12} />
                    </button>
                </span>
            ))}
            {filters.length > 1 && (
                <button
                    type="button"
                    onClick={onClearAll}
                    className="text-xs font-medium text-slate-400 hover:text-slate-700 underline underline-offset-2 ml-0.5 cursor-pointer"
                >
                    Clear all
                </button>
            )}
        </div>
    );
}

/** Empty-table row that says why the table is empty and offers the way out. */
export function EmptyRow({
    colSpan,
    icon,
    hasFilters,
    emptyLabel,
    onClearAll,
}: {
    colSpan: number;
    icon?: React.ReactNode;
    hasFilters: boolean;
    emptyLabel: string;
    onClearAll: () => void;
}) {
    return (
        <tr>
            <td colSpan={colSpan} className="text-center py-16">
                <div className="flex flex-col items-center gap-2 text-slate-300">
                    {icon}
                    <p className="text-sm text-slate-400">
                        {hasFilters ? `No ${emptyLabel} match these filters.` : `No ${emptyLabel} yet.`}
                    </p>
                    {hasFilters && (
                        <button
                            type="button"
                            onClick={onClearAll}
                            className="text-xs font-medium text-teal-600 hover:text-teal-700 underline underline-offset-2 cursor-pointer"
                        >
                            Clear all filters
                        </button>
                    )}
                </div>
            </td>
        </tr>
    );
}

/** One labelled control inside a filter panel. */
export function FilterField({
    label,
    children,
    className = '',
}: {
    label: string;
    children: React.ReactNode;
    className?: string;
}) {
    return (
        <div className={`flex flex-col gap-1 ${className}`}>
            <label className="text-[11px] font-medium text-slate-400 uppercase tracking-wider">
                {label}
            </label>
            {children}
        </div>
    );
}

/**
 * The button that opens the full filter set, with a count so you can tell at a glance that
 * something is narrowing the list even when the panel is shut.
 *
 * The panel holds every filter the API supports rather than a chosen few: the quick chips above
 * the table cover the common passes, and anything rarer lives here instead of being unreachable.
 */
export function FilterToggle({
    open,
    onToggle,
    activeCount,
}: {
    open: boolean;
    onToggle: () => void;
    activeCount: number;
}) {
    return (
        <button
            type="button"
            onClick={onToggle}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-sm font-medium transition-colors cursor-pointer ${
                activeCount > 0 || open
                    ? 'border-teal-300 bg-teal-50 text-teal-700 hover:bg-teal-100'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:border-slate-300'
            }`}
        >
            <SlidersHorizontal size={14} />
            Filters
            {activeCount > 0 && (
                <span className="ml-0.5 min-w-[18px] px-1 py-px rounded-full bg-teal-600 text-white text-[10px] font-bold text-center">
                    {activeCount}
                </span>
            )}
        </button>
    );
}

export function FilterPanel({
    open,
    children,
    onReset,
}: {
    open: boolean;
    children: React.ReactNode;
    onReset: () => void;
}) {
    if (!open) return null;
    return (
        <div className="rounded-2xl border border-slate-200 bg-white px-4 py-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">{children}</div>
            <div className="flex justify-end mt-3 pt-3 border-t border-slate-100">
                <button
                    type="button"
                    onClick={onReset}
                    className="text-xs font-medium text-slate-400 hover:text-slate-700 underline underline-offset-2 cursor-pointer"
                >
                    Reset all filters
                </button>
            </div>
        </div>
    );
}

/**
 * Sort control for keys that have no column of their own — cycle number, order amount, age.
 * The clickable headers stay the fast path for the columns you can see; this makes the rest
 * reachable rather than leaving them as API-only parameters.
 */
export function SortMenu<K extends string>({
    sort,
    onSort,
    options,
}: {
    sort: SortState<K>;
    onSort: (next: SortState<K>) => void;
    options: { value: K; label: string }[];
}) {
    return (
        <div className="flex items-center gap-1.5">
            <Dropdown
                value={sort.key}
                onChange={(v) => onSort({ key: v as K, dir: sort.dir })}
                options={options.map((o) => ({ value: o.value, label: o.label }))}
                className="flex-1 min-w-0"
            />
            <button
                type="button"
                onClick={() => onSort({ key: sort.key, dir: sort.dir === 'asc' ? 'desc' : 'asc' })}
                title={sort.dir === 'asc' ? 'Ascending — click for descending' : 'Descending — click for ascending'}
                className="shrink-0 p-2 rounded-xl border border-slate-200 bg-white text-slate-500 hover:text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer"
            >
                {sort.dir === 'asc' ? <ArrowUp size={14} /> : <ArrowDown size={14} />}
            </button>
        </div>
    );
}
