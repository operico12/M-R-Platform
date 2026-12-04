# Places (field locations)

Status: built, phase 1a. Ope asked for it on 4 Dec 2026: a managed list of places so units, scheduled ones too,
can be moved to a named place and everyone can see where things are in the field.

## What a place is

A named location on site: pit, bench, ramp, haul road, dump, ROM pad, crusher pad, fuel bay, wash, park-up,
yard or other. Each has a kind, an optional area (for grouping: "North pit", "Plant", "Roads") and an optional note.

## Rules

1. Only the superintendent and the Admin add, rename or retire places (`edit_places` in `permissions.ts`).
2. A name is required, at most 60 characters, and unique among open places (case does not matter).
   A retired place's name can be used again.
3. Nothing is deleted. A place is retired with a reason. It cannot be retired while a unit is at it.
4. Every change goes to the audit log (entity `place`).
5. A move stores the place's **name** on the unit's location interval. Renaming or retiring a place never
   rewrites history; the rename warns that past stops keep the old name.
6. Scheduled and unscheduled stops move the same way. Move rules are unchanged (A7 5.2): field to field is
   allowed. A move to the place the unit is already at is refused.

## Screens

- **Places** (Assets menu, `#/places`): places grouped by area, the units at each place now (scheduled or
  unscheduled, click to open the unit), stops ever recorded there and the last time. Superintendent and Admin get
  "Manage places" (add, edit, retire). Retired places are listed at the bottom.
- The move panel and the new-stop form pick a place from a list grouped by area.

## Data

`field_locations` gains `area`, `description`, `retired_reason` (migration `20261204000001_places.sql`), a kind
that is never empty, and a unique index on open names per site. `app_save_places` and `app_load_places` carry
the changes. Until the migration is run the app still works from the plain names (every place shows kind "Other").
