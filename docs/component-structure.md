# Component structure (system > major component > component)

The failure hierarchy used by the Jack-knife, the Pareto and the Heatmap has three levels:

| Level | Name | Who sets it | How |
|---|---|---|---|
| 1 | System | Reason code and the release form | Pick |
| 2 | Major component | The Admin builds the list; people pick | Drop-down, filtered by the system |
| 3 | Component | The technician | Typed in (usual ones are suggested) |

- **Admin builds the structure** in Console > Component structure: add a system, add major components under it, rename or retire them.
  Rename and retire need a reason. Nothing is deleted; failures already recorded keep the name they were recorded with. Every change is in the audit log (`major_component`).
  Permission: `edit_codes` (Admin yes, reliability engineer proposes).
- **Where it is picked:** the release form (Major component, under the chosen system), the quick "failure mode or component" form when raising an unscheduled flag,
  and the repair details on the unit screen. A system with no major components set up keeps a free text field, so nothing is blocked.
- **Reports:** a failure with no major component shows under "Not recorded" at level 2. Choosing a major component later (unit screen) moves it.
- **Demo:** the file demo and the live demo site start with 22 major components under the 11 systems, every demo failure with a component has its major component, and the simulator sets it on new failures.
- **Database:** table `major_components` (SQL 44), `app_save_major_components` (Admin only), `app_load_major_components`. `demo_major_components(site)` seeds and back-fills a synthetic site; it is not callable by app users.
