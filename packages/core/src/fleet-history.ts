// Asset history table (docs/asset-history.md): one row per place a unit sat during a stop, for the whole fleet,
// with search, date range, sorting, paging and CSV rows. Pure; the screen only draws it.
// Durations are calculated from the location intervals (rule 4); days use the site time zone (rule 7).

import { DateTime } from 'luxon';
import { lineName } from './flags.js';
import { ms } from './time.js';
import { LOCATION_LABELS, type Asset, type DownFlag, type Iso, type LocationInterval, type ShopLine } from './types.js';

export interface HistoryRow {
  /** Stable key: flag id plus the position of the location interval. */
  key: string;
  flagId: string;
  unitId: string;
  unitNumber: string;
  model: string;
  location: string;
  /** Secondary status: system (or reason) and the flag type, e.g. "Hydraulics - Unscheduled". */
  status: string;
  start: Iso;
  /** Null while the unit is still there. */
  end: Iso | null;
  hours: number;
  /** Voided and proposed stops are only listed when asked for. */
  counted: boolean;
}

export interface HistoryTableInput {
  assets: Asset[];
  flags: DownFlag[];
  shopLines: ShopLine[];
  now: Iso;
}

export interface HistoryQuery {
  from: Iso;
  to: Iso;
  includeVoided?: boolean;
}

export type HistorySortKey = 'unit' | 'model' | 'location' | 'status' | 'start' | 'end' | 'hours';
export type SortDir = 'asc' | 'desc';

export const PAGE_SIZES = [10, 25, 50, 100] as const;

/** Where the unit was, in words. A shop line reads "Shop - Line 3". */
export function placeLabel(l: LocationInterval | undefined, shopLines: ShopLine[]): string {
  if (!l) return '—';
  if (l.kind === 'shop_line') {
    const line = shopLines.find((x) => x.id === l.shopLineId);
    return line ? `${line.shop} - ${lineName(line)}` : 'Shop line';
  }
  if (l.kind === 'field') return l.fieldLocation ? `${LOCATION_LABELS.field} - ${l.fieldLocation}` : LOCATION_LABELS.field;
  if (l.kind === 'in_place' && l.functionalLocation) return `${LOCATION_LABELS.in_place} - ${l.functionalLocation}`;
  return LOCATION_LABELS[l.kind];
}

const hoursBetween = (a: Iso, b: Iso) => Math.max(0, (ms(b) - ms(a)) / 3.6e6);

/** Rows that overlap [from, to], newest first. Open rows run to `now`. */
export function historyRows(input: HistoryTableInput, q: HistoryQuery): HistoryRow[] {
  const assets = new Map(input.assets.map((a) => [a.id, a]));
  const from = ms(q.from);
  const to = ms(q.to);
  const out: HistoryRow[] = [];
  for (const f of input.flags) {
    const a = assets.get(f.unitId);
    if (!a) continue;
    const counted = f.state === 'open' || f.state === 'released';
    if (!counted && !q.includeVoided) continue;
    const status = `${f.release?.system ?? f.system ?? f.reasonCode} - ${f.type === 'scheduled' ? 'Scheduled' : 'Unscheduled'}`;
    const places: (LocationInterval | undefined)[] = f.locations.length ? f.locations : [undefined];
    places.forEach((l, i) => {
      const start = l?.start ?? f.start;
      const end = l ? (l.end ?? f.end ?? null) : f.end;
      const stop = end ?? input.now;
      if (ms(start) >= to || ms(stop) <= from) return;
      out.push({
        key: `${f.id}:${i}`, flagId: f.id, unitId: a.id, unitNumber: a.unitNumber, model: a.model,
        location: placeLabel(l, input.shopLines), status, start, end, hours: hoursBetween(start, stop), counted,
      });
    });
  }
  return sortRows(out, 'start', 'desc');
}

/** Rows containing every typed word in the unit, model, location or status. */
export function searchRows(rows: HistoryRow[], text: string): HistoryRow[] {
  const words = text.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return rows;
  return rows.filter((r) => {
    const hay = `${r.unitNumber} ${r.model} ${r.location} ${r.status}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

/** Stable sort. A row with no end (still there) counts as the latest end. */
export function sortRows(rows: HistoryRow[], key: HistorySortKey, dir: SortDir): HistoryRow[] {
  const val = (r: HistoryRow): number | string => {
    switch (key) {
      case 'unit': return r.unitNumber;
      case 'model': return r.model;
      case 'location': return r.location;
      case 'status': return r.status;
      case 'start': return ms(r.start);
      case 'end': return r.end ? ms(r.end) : Number.POSITIVE_INFINITY;
      case 'hours': return r.hours;
    }
  };
  const sign = dir === 'asc' ? 1 : -1;
  return rows
    .map((r, i) => ({ r, i, v: val(r) }))
    .sort((x, y) => {
      const c = typeof x.v === 'string' ? collator.compare(x.v, y.v as string) : x.v === y.v ? 0 : x.v < (y.v as number) ? -1 : 1;
      return c * sign || x.i - y.i;
    })
    .map((x) => x.r);
}

export interface Page<T> { rows: T[]; page: number; pages: number; total: number }

/** One page, 1-based. A page past the end is moved back to the last page; an empty list is page 1 of 1. */
export function pageOf<T>(rows: T[], page: number, perPage: number): Page<T> {
  const size = Math.max(1, Math.floor(perPage));
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const p = Math.min(Math.max(1, Math.floor(page) || 1), pages);
  return { rows: rows.slice((p - 1) * size, p * size), page: p, pages, total: rows.length };
}

/** Day in the site time zone, e.g. 2026-11-24. */
export function siteDay(iso: Iso, tz: string): string {
  return DateTime.fromISO(iso, { zone: tz }).toFormat('yyyy-LL-dd');
}

const siteMinute = (iso: Iso, tz: string) => DateTime.fromISO(iso, { zone: tz }).toFormat('yyyy-LL-dd HH:mm');

export const fmtHrs = (h: number) => `${h.toFixed(2)} Hrs`;

export const HISTORY_CSV_HEAD = ['Unit ID', 'Model', 'Location', 'Secondary status', 'Start', 'Actual out', 'Duration (h)', 'Stop state'];

/** A cell that starts with = + - @ is read as a formula by spreadsheets. Free text (field locations, codes) is typed by people, so mark it as text. */
const safeCell = (c: string) => (/^[=+\-@\t\r]/.test(c) ? `'${c}` : c);

/** Rows for the export: every row that matches, not only the page on screen. */
export function historyCsv(rows: HistoryRow[], tz: string): string[][] {
  return [
    HISTORY_CSV_HEAD,
    ...rows.map((r) => [
      r.unitNumber, r.model, r.location, r.status, siteMinute(r.start, tz), r.end ? siteMinute(r.end, tz) : 'N/A', r.hours.toFixed(2), r.counted ? 'counted' : 'voided or proposed',
    ].map(safeCell)),
  ];
}
