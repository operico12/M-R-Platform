// History of all units, one row per downtime event (docs/asset-history.md, Ope 3 Dec 2026). The place table in
// fleet-history.ts stays; this is the event view: linked flags are one event, a type switch is tagged Multi with the
// time of both types. Pure; durations are calculated (rule 4), days use the site time zone (rule 7).

import { DateTime } from 'luxon';
import { placeLabel } from './fleet-history.js';
import type { FlagRulesConfig } from './config.js';
import { buildEvents, eventHours, stageHours } from './kpis.js';
import { ms } from './time.js';
import type { Asset, DownFlag, Iso, ShopLine } from './types.js';

export type HistoryEventKind = 'scheduled' | 'unscheduled' | 'multi';

export interface EventHistoryRow {
  /** The first flag's id; the event page opens from it. */
  key: string;
  unitId: string;
  unitNumber: string;
  model: string;
  fleet: string;
  kind: HistoryEventKind;
  /** System (or reason code). */
  what: string;
  /** First place, and the latest when it moved. */
  place: string;
  start: Iso;
  end: Iso | null;
  state: 'open' | 'released' | 'voided' | 'proposed';
  downH: number;
  scheduledH: number;
  unscheduledH: number;
  inRepairH: number;
  waitingH: number;
  workOrders: string[];
  isFailure: boolean;
  flagCount: number;
  /** Voided and proposed stops are listed only when asked for. */
  counted: boolean;
}

export interface EventHistoryInput { assets: Asset[]; flags: DownFlag[]; rules: FlagRulesConfig; shopLines: ShopLine[]; now: Iso }

export function eventHistoryRows(input: EventHistoryInput, q: { from: Iso; to: Iso; includeVoided: boolean }): EventHistoryRow[] {
  const assets = new Map(input.assets.map((a) => [a.id, a]));
  const from = ms(q.from);
  const to = ms(q.to);
  const out: EventHistoryRow[] = [];
  const place = (flags: DownFlag[]) => {
    const locs = flags.flatMap((f) => f.locations);
    if (!locs.length) return '—';
    const first = placeLabel(locs[0], input.shopLines);
    const last = placeLabel(locs[locs.length - 1], input.shopLines);
    return first === last ? first : `${first} → ${last}`;
  };
  const add = (flags: DownFlag[], state: EventHistoryRow['state'], isFailure: boolean, counted: boolean) => {
    const head = flags[0]!;
    const a = assets.get(head.unitId);
    if (!a) return;
    const last = flags[flags.length - 1]!;
    const end = last.end ?? null;
    if (ms(head.start) >= to || ms(end ?? input.now) <= from) return;
    const eh = eventHours({ flags }, input.now);
    const sh = flags.reduce((t, x) => t + stageHours(x, { from: x.start, to: x.end ?? input.now }, input.now).in_repair, 0);
    const down = counted ? eh.total : (ms(end ?? input.now) - ms(head.start)) / 3.6e6;
    out.push({
      key: head.id, unitId: a.id, unitNumber: a.unitNumber, model: a.model, fleet: a.fleet,
      kind: eh.multi ? 'multi' : head.type, what: flags.map((f) => f.release?.system ?? f.system).find(Boolean) ?? head.reasonCode,
      place: place(flags), start: head.start, end, state, downH: down, scheduledH: eh.scheduled, unscheduledH: eh.unscheduled,
      inRepairH: sh, waitingH: Math.max(0, down - sh), workOrders: [...new Set(flags.flatMap((f) => f.workOrders))], isFailure, flagCount: flags.length, counted,
    });
  };
  for (const ev of buildEvents(input.flags, input.rules, input.now)) {
    add(ev.flags, ev.flags[ev.flags.length - 1]!.state === 'open' ? 'open' : 'released', ev.isFailure, true);
  }
  if (q.includeVoided) {
    for (const f of input.flags) if (f.state === 'voided' || f.state === 'proposed') add([f], f.state, false, false);
  }
  return sortEventRows(out, 'start', 'desc');
}

export type EventSortKey = 'unit' | 'model' | 'kind' | 'what' | 'place' | 'start' | 'end' | 'down' | 'repair' | 'waiting';

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

export function sortEventRows(rows: EventHistoryRow[], key: EventSortKey, dir: 'asc' | 'desc'): EventHistoryRow[] {
  const val = (r: EventHistoryRow): number | string => {
    switch (key) {
      case 'unit': return r.unitNumber;
      case 'model': return r.model;
      case 'kind': return r.kind;
      case 'what': return r.what;
      case 'place': return r.place;
      case 'start': return ms(r.start);
      case 'end': return r.end ? ms(r.end) : Number.POSITIVE_INFINITY;
      case 'down': return r.downH;
      case 'repair': return r.inRepairH;
      case 'waiting': return r.waitingH;
    }
  };
  const sign = dir === 'asc' ? 1 : -1;
  return rows.map((r, i) => ({ r, i, v: val(r) })).sort((x, y) => {
    const c = typeof x.v === 'string' ? collator.compare(x.v, y.v as string) : x.v === y.v ? 0 : x.v < (y.v as number) ? -1 : 1;
    return c * sign || x.i - y.i;
  }).map((x) => x.r);
}

/** Every typed word must be in the unit, model, fleet, system, place, work order or kind. */
export function searchEventRows(rows: EventHistoryRow[], text: string): EventHistoryRow[] {
  const words = text.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return rows;
  return rows.filter((r) => {
    const hay = `${r.unitNumber} ${r.model} ${r.fleet} ${r.what} ${r.place} ${r.kind} ${r.workOrders.join(' ')}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

export const EVENT_KIND_LABELS: Record<HistoryEventKind, string> = { scheduled: 'Scheduled', unscheduled: 'Unscheduled', multi: 'Multi' };

const siteMinute = (iso: Iso, tz: string) => DateTime.fromISO(iso, { zone: tz }).toFormat('yyyy-LL-dd HH:mm');
const safeCell = (c: string) => (/^[=+\-@\t\r]/.test(c) ? `'${c}` : c);

export const EVENT_CSV_HEAD = ['Unit ID', 'Model', 'Equipment type', 'Type', 'System or reason', 'Place', 'Start', 'Out', 'Down (h)', 'Scheduled (h)', 'Unscheduled (h)', 'In repair (h)', 'Waiting (h)', 'Work orders', 'Failure', 'State'];

export function eventHistoryCsv(rows: EventHistoryRow[], tz: string): string[][] {
  return [
    EVENT_CSV_HEAD,
    ...rows.map((r) => [
      r.unitNumber, r.model, r.fleet, EVENT_KIND_LABELS[r.kind], r.what, r.place, siteMinute(r.start, tz), r.end ? siteMinute(r.end, tz) : 'N/A',
      r.downH.toFixed(2), r.scheduledH.toFixed(2), r.unscheduledH.toFixed(2), r.inRepairH.toFixed(2), r.waitingH.toFixed(2), r.workOrders.join(' '), r.isFailure ? 'yes' : 'no', r.counted ? r.state : `${r.state} (not counted)`,
    ].map(safeCell)),
  ];
}
