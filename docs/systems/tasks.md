# Tasks and needed items

Part of the [systems spec](./README.md): summary, flow, files, and invariants per system.

## Task search

The initial route `q` filters tasks immediately, including tasks loaded later. Search comparisons
trim whitespace and ignore case. Later typing and route changes retain the 180 ms debounce;
clearing search cancels any pending update and restores the visible list immediately.

The app-bar search (`app/features/omnibar/AppSearch.vue`) replaced the page search boxes on Tasks and
Needed Items (Resources keeps its own). There, typing writes the page's `q` (debounced 150 ms, with `router.replace`) and its dropdown
offers jump results for the other entities. Needed Items also shows all-catalog matches.
Item rows reuse stash sell protection across the active mode, including hidden tasks and alternatives.
Counts exclude shared alternatives. Focus or hover for your own alternative uses.
After applying team visibility filters, search shows a teammate's optional uses only when
they have no visible direct need for that item. Meeting a count alone never releases a protected item.
The sale label covers personal quests and hideout only. Visible teammate needs take precedence.
The craft badge indicates a recipe exists, not that its unlocks or materials are ready.
Ctrl+K (also Cmd+K with the default binding) or / focuses search outside editable fields.
On other pages the dropdown jumps to tasks, items, or hideout
stations. While results are pending, the dropdown hides previous matches. Enter applies a page
filter immediately or waits for the current query's first jump result. Editing the query cancels
that queued jump.
Opening a `?task=` link clears `q` first so the linked task is not filtered out.
Task deep-link cleanup retains the selected status filter when removing `task` from the URL, so
the focused task remains visible after route preferences synchronize.

## Task views

The List status bar offers an **Invalid** tab to a loaded, signed-in administrator only.
It is a read-only, page-local audit of the entire selected-mode task catalog after matching core, reward and successfully loaded prestige metadata
(including an empty prestige catalog), not a saved task filter or personal progress state. It reports enabled tasks whose
prerequisite references, requirement shapes or trader unlock paths cannot be resolved, including
circular or blocked prerequisite chains. It optimistically treats supported level, faction,
edition, prestige, manual confirmation and story alternatives as attainable, so normal progress
locks and intentionally disabled quests are not invalid findings. It is a potential data-quality
signal, not proof of in-game availability. While metadata is pending or has failed, the audit
withholds findings and shows an unknown count rather than treating missing data as invalid. Normal list filters do not apply, and non-admins never
run the audit.

The Tasks header switches between List at `/tasks`, By trader at `/tasks/traders`, Maps at
`/tasks/maps`, and Graph at `/tasks/graph`. The list supports a page-local multi-select trader
filter. Its chips, status counts and search respect that selection. Changing game mode or
opening a task link clears the selection. By trader shows one trader at a time in a compact
picker. Each trader's badge counts matching tasks for the current status and team. If the
selected trader has no matches, the picker selects the first trader with matches. Graph uses
the same picker with all statuses in its By trader scope once the graph is open.

`/traders` shows personal loyalty, reputation, the next tier and available reputation rewards
from any trader. The preview buttons inspect tier requirements without editing standing.
Available quests show whether their individual rewards cover the reputation gap and any
reputation lost with other traders. Overview and the personal Available tab highlight a story
objective that directly unlocks more tasks, even while an unrelated starter task is available.
Alongside available tasks, only started or auto-started chapters qualify. Each link targets
the objective in the current game mode. When no tasks are available, the unfiltered list
also explains other unmet requirements, hidden tasks or completion.
The trader hub's Overview, Trader tasks and Unlocks tabs keep the selected trader.
By trader and `/traders/tasks?trader=<id>` use the shared Tasks list and group by in-game task
section outside search. Loyalty Level sections collapse independently and start expanded; the choice
is browser-local per game mode and trader (`useTraderSectionCollapse.ts`). Focused, pinned and searched
tasks stay visible. `/traders/unlocks` lists unmet trader requirements for tasks and hideout levels,
plus purchases unlocked by completing quests. Filter by unlock type or use `?tier=<level>`
to show the corresponding loyalty level. Browsing Overview and Unlocks preserves the saved
task graph selection.
These are individual gates, not a guarantee that every prerequisite is met. The dashboard links
to Traders and summarizes maximum loyalty and locks. Old dashboard trader links open the
corresponding overview.

The Maps
view widens past the other views on large screens (`xl` and `2xl`) so the map gets the room. Its
map picker (`TaskFilterBar.vue`) wraps every map and its count onto as many rows as needed from
`sm` up; below `sm` it stays one scrolling row and scrolls the selected map into view. The selected
map and trader use the accent fill and border (`getPickerTabClass` in `app/utils/statusTones.ts`),
and the selected map also shows a marker icon. Tabs in the
page header (`app/features/tasks/TaskViewTabs.vue`) switch views and carry the search `q` across,
including a search still being debounced into the URL; sort, trader and map come back from
preferences, and so does status everywhere except Graph, which always shows every status without
overwriting the saved one. Graph also drops the sort control, since its layout follows dependencies.
The By trader graph canvas needs the `lg` breakpoint (1024px). Click a node or press Enter or
Space to inspect it. The personal Tasks page supplies the same task card, objective controls and
Undo handler as the list, never a second progress store. Other scopes do not mount the controls.
Escape returns focus to the selected node; Open in Tasks and double-click navigate to the list.
The canvas flows top to bottom by default. Horizontal layout is a local, user-scoped preference
(`taskGraphHorizontal`); only boolean `true` opts in. Switching rotates the handles, preserves
selection and isolation, then frames the focused chain or fits the whole graph.
On narrower screens its scope
shows a link to Traders carrying the selected trader, saved status, sort and search. The Kappa path
(`/tasks/graph?goal=kappa`) works at any width. It uses the active mode and personal progress,
not the selected trader or list filters. The profile links to it only when showing personal progress
for the active mode. It separates known Collector completion prerequisites from
Kappa catalog tags, organizes tasks by their in-game trader sections, and links to the full task
details. Task-count gates show their source thresholds. Tracked progress requires a counter
definition; when pool metadata exists, it must be verified and have complete coverage. The group
label is not a loyalty requirement, and the task totals aren't a minimum required for earning
loyalty. The Lightkeeper path (`/tasks/graph?goal=lightkeeper`) also works at any width.
It shows the configured Getting Acquainted route separately from any additional reward routes,
using only completion prerequisites and personal availability blockers. The three mode catalogs
reviewed for #1658 have eight To the Light prerequisites, starting with Trust but Verify (six
loyalty level 3 gates and a dialogue), but no Lightkeeper unlock reward. Tags, side branches and
completion totals do not establish access. Missing or alternate prerequisites remain unverified.
Below `sm` the tabs hide their primary icons; Graph keeps its monitor hint and
screen-reader note below `lg`. Labels can wrap within a tab. The sidebar highlights
Tasks on List, By trader and Graph, Traders on the trader hub, and Maps for `/tasks/maps`
(`DrawerLinks.vue` and `navigation.ts`).
Off the Maps view, a quest card's map badge links to `/tasks/maps` with that map and the quest
(`?map=<id>&task=<id>&focus=map`) selected (`TaskCardLocationBadge.vue`); any-map quests keep a plain badge.
No default-view selection is saved; the stored
`taskPrimaryView` preference follows the route and is kept for compatibility. Legacy `/tasks?view=<view>` links are replaced by the matching route with the other
params kept (`app/middleware/tasks-legacy-view.global.ts`).

### Screenshot position

The position updates only when the player takes a new in-game screenshot. It is not automatic or
live tracking, so UI copy must not call it that. Its watcher status reads **Watching folder**; **Live**
belongs to log sync.

On desktop browsers with `showDirectoryPicker`, **Screenshot position** requests read-only access to
the player's Tarkov Screenshots folder. While the page is visible, the watcher waits 500 ms after
each scan before checking again. It waits 1,500 ms when a scan finds 1,000 or more entries. It reads
coordinates and heading from the filename and uses the file's modified time to order captures
created since folder access was granted. Image contents and filenames stay on the device, and so
does the position unless the player shares it through [team positions](#team-positions). The Maps document runs without [session replay](../architecture.md#environment-variables).
The app shell keeps one watcher across tracker pages. **Center on new screenshots** is saved in this
browser and survives reloads, pauses, and reconnects. It only pans to an active raid position and
does not start the watcher. Switching game modes clears the marker
without disconnecting the folder. With Live Log Sync, the current raid capture is hidden on other
maps and reappears on the confirmed map until the raid ends. Without a confirmed raid map, changing
maps clears the capture rather than showing it on a potentially unrelated map. Leaving and returning
to the same map does not require folder access again. When **Remember this folder in this browser**
and the watcher toggle are enabled, app startup checks `queryPermission` on the saved handle: if
`'granted'`, watching resumes automatically; if `'prompt'` or revoked (including `NotAllowedError`
during scans), the watcher enters `needs_permission` with a 1-click resume prompt in the app bar,
Maps toolbar, and Settings → Imports.

Players can opt into **Remember this folder in this browser** (enabled by default in the map
control and always used by the app bar and Settings → Imports) before choosing their screenshots
folder. TarkovTracker stores the browser's directory handle in local IndexedDB. **Reconnect** /
**Resume screenshot position** checks or requests read permission when clicked. **Stop watching** /
toggling the Screenshot watcher off pauses scanning and clears `v2_raid_position_watch_enabled`
while keeping the saved folder handle. **Forget folder** stops tracking, clears the toggle, and
removes the saved handle.

Pick the raid map manually or opt into **Auto-switch map** under **Screenshot position**, the unified
app-bar Live Sync popover, or Settings → Imports. Live Log Sync must be connected to detect the map
from a confirmed raid start. Choose to switch at the start or on the next in-raid screenshot, which
also requires the Screenshots folder. Both the app bar and Settings surface readiness hints when the
chosen mode needs an inactive watcher. Screenshot mode opens the raid map from any Tracker page
in the same visible tab, even if the game has keyboard focus on another monitor. At raid start works
from Dashboard or Maps only. Neither mode opens new tabs or navigates while the tab is hidden: an
event that arrives while the game covers the tab waits until the tab is seen again, and is dropped
when the raid or its latest event has moved on. Each event opens the map in one Tracker tab only.
Map detection uses the game's location or scene path from the already-loaded catalog; screenshots
are used only for the position.
When entering Maps requires a new document to protect replay privacy,
the same tab briefly keeps a one-time capture timestamp, a salted local file fingerprint, and its
map/account/mode scope. Maps waits for a confirmed local account state, then re-reads that one
capture only if the remembered folder is still authorized and the file fingerprint matches.
The cursor expires after 30 seconds and contains no screenshot name or coordinates.
No logs, images, or coordinates are uploaded for this feature. Only
[team positions](#team-positions) sends coordinates, and only while the player shares them.

In Settings → Imports → Screenshot position, **Screenshot cleanup** is off by default. Leave it off
to review screenshots in Explorer. You can explicitly allow permanent deletion for the current
tab's tracking session; the browser asks for write access separately. This does not use the Windows
Recycle Bin. It applies only to fresh screenshots captured after opt-in and successfully plotted on
a visible map. This can include screenshots you meant to keep. The filename records only the minute,
so cleanup starts with the next full minute after you allow it and leave the map visible.
Captures from earlier or hidden intervals and unreadable, changed, incomplete, or unplotted
files are kept. Saving an old file again does not make it a new capture. When the clock repeats
an hour and the filename cannot safely establish a fresh capture, the file is kept.
Cleanup does not persist across reloads, folder changes, or stops. Write errors disable it without
interrupting position tracking. The map's position control shows when cleanup is on and can turn it off.

The **You** marker shows the position and heading from the last detected in-game screenshot.
In Map options → Settings, **Your position marker** adjusts size and switches between Standard
(the default pulsing halo when motion is enabled) and Arrow only. Arrow only removes the halo
and label without removing the floor indicator. Appearance is saved in this browser and does
not change tracking, follow, or screenshot cleanup. Follow mode centers the map
and switches floors when the position matches one selectable floor. Inline and fullscreen maps
share the same session.

### Team positions

Teammates can see each other's last screenshot position on the map. Sharing is off by default and
is turned on per account and team in this browser. A new or returning team member pauses it until the
player turns it on again, and rejoining a team starts with it off. While it is on, each screenshot taken since then sends the map ID, coordinates,
heading and capture age to the team over a private Realtime topic. Nothing is stored: a teammate who opens a map later asks the sharers to send their position again. Access,
supporter rules and the topic are owned by [teams](./teams.md).

Each teammate gets their own ring color, arrow and name label. The color comes from the sorted team
roster, so everyone sees the same player in the same color. A marker fades after 2 minutes and is
removed after 10, when the player stops sharing, when their capture is cleared (map change, raid end,
game-mode change or stopped watching) or when they leave the team. It shows only on the map the
position belongs to and on that map's merged variants. Without a confirmed raid map, that is the map
the sharer has open, so a sharer on the wrong map appears on the wrong map. Browsers without folder
access can follow teammates but not share. Turning sharing off, or signing out, withdraws the marker
from teammates who are connected. A player who is offline at that moment can't withdraw it until
the browser reconnects with a map open, so it can stay until the 10 minutes end. A viewer who is
offline at that moment can also keep showing it until the 10 minutes end. A viewer keeps no positions once it closes the channel, for
example by leaving the map. The choice to share is per browser.

The game usually covers the tab, so a sharing tab keeps working while it is hidden. It reads new
screenshots when the browser reports a change in the folder (`FileSystemObserver`), with a slower
poll where that is missing. Browsers can slow that poll to about once a minute. Without sharing, or
in a team without a supporter, a hidden tab still pauses scanning. Auto-switch map waits until the tab is visible again, and
Screenshot cleanup keeps files captured while it was hidden. The Realtime socket stays up for 60
minutes hidden instead of 60 seconds, and its heartbeats run in a Web Worker because browsers slow
timers down in hidden tabs.

## Filters and page settings

Tasks, Needed Items and Hideout share controls from `app/components/ui/`. The Tasks toolbar
combines them in `app/features/tasks/TaskOptionsMenu.vue`.

- **Filters & Display** (`TaskOptionsMenu`) opens beside the sort control on desktop or as a bottom
  sheet on phones. All task views, including Traders, start on Filters. Display controls the content
  and collapse behavior of task cards. Preferences controls status tabs, impact sorting and manual
  fail actions. Changes apply immediately.
- **Filters** (`FilterSection`, `PreferenceSwitch`) narrow tasks and needed items. The toolbar count
  reflects active filters. Reset clears saved filters, including ones idle in the current view,
  and leaves display and behavior preferences intact. Needed Items uses `FiltersPopover`.
- **Active filter chips** (`ActiveFilterChips`): one removable chip per filter that is narrowing the
  current view. Clear all, shown when there are several, clears only those visible filters. A
  filter that cannot apply to the current view gets no chip and does not count: team-shared off the
  whole team's Available tab, map-only filters off Maps, and the Kappa-only filter on the Hideout
  scope, where it is disabled.
- **Settings** on Hideout uses `SettingsDrawer`, docked beside the content on wide screens and
  overlaid otherwise. Needed Items keeps its appearance options in the toolbar.
- Navigation stays in the toolbar, including task status tabs, the team view selector on Tasks,
  and the All, Tasks and Hideout scope tabs on Needed Items.
- The team selector is one checklist of you and your teammates. One checked person is a personal
  view; several are combined into one list. The choice follows from who is checked, so there is no
  separate whole-team option: **Show everyone** checks everybody and **Only** leaves one person.
  Maps start with everyone checked until you choose, and later choices are remembered.
- The team selector flags settings that hide team tasks or map objectives. Its restore action
  shows the team again and removes the broad visibility restrictions, without changing which
  individual teammates you have hidden or what they share.
- **Sort** (`SortControl`): the sort select plus a direction button.

Task types (`useTaskContentFilters`) are additive: a task shows when it belongs to any selected type.
An empty saved selection already means every type, so the last selected type stays locked on. Card
display, status tab visibility and behavior preferences live in `useTaskDisplaySettings`; the
failed-task repair action shows under Behavior only while failed tasks exist. The Hideout drawer's
switches are read-only while the help tour points at it. Hideout always lists stations whose next
level has its station, skill and trader prerequisites met first (item requirements do not count),
keeping upstream order within each group, so it has no sort setting. Maxed cards already show only
"Max station level reached", so there is no page-wide collapse setting either; each card keeps its
own collapse toggle. The drawer holds only the availability requirements. The legacy
`hideout_sort_ready_first` and `hideout_collapse_completed` columns are no longer read or written.

## Quest links

The Quest links chip works on both collapsed and expanded cards. Hover over it, or activate it
with a click, tap, or keyboard, to see links to named quests in the selected mode. It groups mutual
choices, quests that fail when this one is completed, and quests whose completion fails this one.
It also shows follow-up quests and previous quests according to the corresponding card settings.
Previous quests already linked in the visible Requirements are omitted from the popover.
Downstream impact appears inside Quest links when a relationship is listed, or in the header when
there is impact without a visible relationship.

## Hidden tasks

The eye button in a task card's header (or its right-click menu) hides the task from task lists (`useTaskHiding`, stored in the
synced `hiddenTaskIds` preference / `user_preferences.hidden_task_ids`). Hiding is view-only: it
never completes, fails or unlocks anything, so a hidden task still gates its successors. A toast
offers Undo, and the same button unhides it. On the Maps view the card also shows a map-marker
button (`TaskMapVisibilityToggles`) for the separate map-view-only hidden state
(`mapHiddenTaskIds`, keyed by task ID, so it applies on every map); it uses a distinct icon so it
is not confused with the eye.

- All, Available and Locked move hidden tasks into a collapsed "Hidden tasks (N)" section
  (`MapHiddenTasksSection` with `variant="list"`) whose Unhide all clears them.
- Completed and Failed list hidden tasks normally, as does any search, so every hidden task stays
  findable. A deep-linked task is never hidden (`getListHiddenTaskIds` in
  `app/features/tasks/hiddenTasks.ts`).
- The map shows exactly what the list shows: a hidden task draws no markers and leaves the
  completed-objectives notice count, except where the list shows it (search, Completed, Failed, a
  deep link). Hidden tasks leave the All, Available and Locked status and trader counts;
  Completed and Failed counts still include them (`useTaskCounts`).
- Needed Items drops the user's own objectives of hidden tasks from every tab and count until the
  task is completed; completed (not failed) hidden tasks stay on the Completed tab. Hiding is
  personal: a hidden task's objective stays while a teammate still needs it (the same pending
  teammates `NeededItem` shows, unless team items are hidden), so the team can still supply it.
  That objective is tagged `hiddenForSelf` and its card or row shows "Hidden for you" in place
  of the user's own count, progress and controls. Row and expanded card list the teammates; the
  compact card shows their count, and every style's tooltip (and screen-reader text) names who
  still needs it (`hiddenForSelfHint`). It adds nothing to tab counts, Group by item totals or
  Smart Fill targets (`countsForSelf`); Group by item shows only the user's own totals, so it
  leaves these needs out, and its "unique (total)" count uses `groupedNeedCount`. Hide owned
  ignores the user's own count for these needs, since a teammate still lacks the item.
  Hideout requirements and the dashboard's overall item progress are unaffected
  (`useNeededItems` `allItems`).

## Canonical task progression

### Raid server details

On Maps, expand **Raid server** in the tab that owns Live Log Sync. The panel can show the
current raid or the most recent ended raid without needing to be opened before matchmaking.
Live Log Sync keeps at most one address in that tab’s memory and labels an ended raid. A new
watch can read recent records in the existing five-minute raid lookback; older addresses are
not restored. Starting another raid, changing profiles, enabling Streamer Mode, or stopping
Live Log Sync clears the previous address.

The IPv4 address and port are hidden until revealed. Copy IP and port does not reveal it on
screen. Closing details, changing pages, or hiding the tab hides the address again. The tracker
does not save the address, send it to another tab, or submit it to a geolocation or analytics
service. Maps is excluded from session replay.

The fixed, same-origin DB-IP Lite asset is loaded only when opening details for an eligible
online raid. It estimates country, with US Census region where the
source has a recognized state. The result describes the logged network endpoint,
not necessarily an official matchmaking region, physical datacenter, or measured ping.
Uncertain or unavailable results display **Server area unknown**.

Source, attribution, and reproducible updates are documented in
[\`scripts/raid-server/README.md\`](../../scripts/raid-server/README.md).

### Server-side start requirements

`app/utils/tasks/requirements.ts` preserves published start gates. `app/utils/tasks/serverGates.ts`
evaluates global-variable comparisons literally, separately from quest edges. Missing or malformed
values stay unknown, including for `== 0`. Unknown gates stay locked and share explanations
across cards and recommendations. Finish/fail conditions do not become start gates.

Story gates use recorded objectives or the producer's tutorial baseline. Missing mode-scoped
chapters/objectives become unknown. Mark available, complete, fail, implied prerequisite
completion and EFT imports record the relevant story objective. An explicitly accepted, completed,
manually failed or confirmed-available task proves its supported gates. Automatic branch failure does not. Repair
backfills ordinary objectives after the latest unmark without fabricating baseline timestamps.
Undo releases only the objectives that action introduced unless another task still proves
them. Manual uncomplete keeps them. All mark/unmark writes advance the objective clock.

`app/server/utils/overlayCounters.ts` applies the
[global-variable registry](https://github.com/tarkovtracker-org/tarkov-data-overlay/blob/main/docs/GLOBAL_VARIABLES.md)
last. A counter requires verified, complete, supported-revision mode data and every contributor
in the task payload. Distinct tasks count individually. Groups count once for all members, or
once for any member of an explicit `anyOf` group. A task cannot belong to multiple groups.
Unresolved, partial, wrong-mode and unsupported entries create no counter. Unknown registry
shapes fail validation. An explicit valid account value wins; an invalid value stays unknown.
A recognized derived count with no completions is a known shortfall.

Optional pool metadata explains trader/loyalty candidates without inventing a counter or
loyalty gate. Pool labels and contributor lists distinguish tracked progress, in-game values
and unverified candidates. Available unfinished contributors rank first; the task itself is
never suggested as its own unlock. Counter/pool metadata is excluded from the confirmation
signature. Deploy compatible consumers before publishing new optional registry fields.

### Availability confirmations

`app/utils/taskAvailabilityConfirmation.ts` stores per-mode `taskAvailability[taskId]` with the
normalized gate signature and timestamp. A clear uses an empty-signature tombstone.
Confirmation never changes a task status and is invalid if older than the current status or
if the signature changed. Status changes advance beyond confirmation clocks. Clocks cap at
3000-01-01; a confirmation at the cap never counts. Confirmation-only progress is syncable.

Mark available is shown only for the player's own evaluation and when its supported changes
can clear every blocker. It can confirm unknown/conversation gates, override a derived
shortfall, and backfill unambiguous level/trader/quest requirements. It cannot clear explicit
unmet values, malformed gates, faction/prestige gates, unknown task data or independent story
trader gates. Ambiguous prerequisite statuses never manufacture outcomes. An already open
story route does not backfill quests. EFT starts confirm the current gate signature. Shared
profiles use their owner's confirmations. Clearing affects only that confirmation.

Select same-epoch winners by task timestamp before count/byte eviction. Historical snapshot
candidates are field-valid and capped at 1,000 per mode. They never enter applied state,
serialization or acknowledgement. Preserve one original oversized owned payload in its recovery
slot, idempotently. If divergent sources cannot fit that rule, keep both originals and block
destructive writes until owned reconciliation. Send bounded eviction tombstones before the
final bounded map, using the highest known local/remote clocks so newer concurrent records win.
Failed or superseded reconciliation leaves recovery pending. Reject NUL and lone surrogates;
task-ID ties follow PostgreSQL C/code-point order. Standalone imports sanitize and bound maps.

### Trader, story and prestige gates

`app/utils/tasks/requirements.ts` normalizes trader loyalty and reputation comparisons. Apply
declared operators literally and default a missing legacy operator to `>=`. Preserve upstream
type and record unknown diagnostics for malformed explicit task, trader or prestige gates.
Only absent optional inputs omit a gate. Overlay and localized patches retain original IDs
and diagnostics. An objectives-only merge cannot replace core gates. A malformed prestige
diagnostic blocks independently of inference. The overlay's supported id-less New Beginning
gate uses the authoritative prestige task map.

`app/utils/tasks/availability.ts` memoizes per-task/user evaluations with cycle protection.
`useProgress.taskEvaluations` drives locked cards, sorting and recommendations. Known trader
gates can be disabled; unknown data stays locked. Required status `complete|failed` accepts
either terminal outcome. A story route permits **independent gates AND (quest prerequisites
OR recorded progress in an explicitly wired chapter)**. Chapter order never grants access.
For Preserve a Valuable Piece, eligibility alone does not prove Cut Down to the Root was
accepted. An imported EFT start or explicit in-game availability confirmation is required.
Live sync records a trusted start even when the task is already accepted in Tracker.
A reset invalidates the confirmation even when the reset device runs behind. A terminal Jaeger
status closes the route. The five-second game delay is informational because the tracker does
not have an authoritative acceptance clock.
Other active prerequisites allow planning when the prerequisite is available. Explicit
acceptance remains recorded separately for integrations.

Eligibility and caches use the selected mode. An isolated profile uses its own metadata and
progress and ignores superseded requests. Required core/objective failures are fatal;
edition, prestige and story failures can stay partial. Edition/story validation is independent.
Profile objective normalization keeps task-qualified IDs authoritative without writes.

Public and private profile trader standings and task gates both use
`effectiveTraderStanding` from `app/utils/traderProgress.ts`, the same calculation as
the personal trader pages and map eligibility. Profiles load their viewed mode's quest
rewards through the existing mode-keyed cache, merge only the reward fields, and compute
standing once for both consumers. An incomplete reward catalog falls back to recorded
standing; no progress is saved or copied from the viewer's active mode.

Explicit story-objective trader unlocks apply to all tasks for that trader. Resolve only a
unique objective placement and a unique same-name chapter trader when no ID is supplied.
Exact objective completion or the tutorial baseline opens it. Chapter summaries, standing,
task completion and disabling loyalty do not. When no clear story placement exists, the dashboard and evaluator share configured and
reward-derived unlock tasks. Any completed unlock task opens that trader. It never gates itself. A configured but missing task stays a gate
that recorded progress or [EFT import](imports.md#eft-log-import) may satisfy. Ref uses only
the current mode's ID. Missing catalog data explains a blocker without exposing a raw ID.

Explicit Mark available and guided setup can record trader lower-bound implications. Never
infer upper-bound, inequality or strict reputation increments from those actions.
Strict integer loyalty advances one level. A built hideout module stays built when current
or a lower valid loyalty satisfies an equality/upper-bound gate. Lower-bound downgrades can
revoke a build. Disabled trader gating bypasses both checks. Ordinary quest completion and
EFT imports do not save inferred PMC level or trader standing, so undo can reverse the
quest's standing changes without leaving a new saved minimum.
EFT cannot infer the quest branch from a completion with a story alternative. Tarkov.dev
profile import has no quest-completion backfill.

Personal quest gates and trader cards use standing derived from successful task IDs
in the selected run. Finish rewards add signed reputation to each named recipient. Repeated
completions contribute once, and undo removes the contribution. Standing starts from the owned
edition's `traderRepBonus`, which the overlay keys by normalized trader name. Manual and legacy
balances are absolute: they are used as saved and the bonus is not added. A loyalty-only choice
keeps the bonus. While the owned edition's data is unavailable, hideout reconciliation keeps built
upgrades that depend on reputation or automatic loyalty. A manual reputation edit
captures the completed IDs already included in that standing. Existing saved standing is
captured at account startup or before the next local quest change. Dated EFT completions earlier
than an explicit standing correction are treated as already included, including when the log
and the correction were recorded on different devices. An undated or newer
completion contributes when first recovered. Players can turn off quest reputation for a
trader and edit the held value directly. Re-enabling applies future quest changes, and later
reputation edits retain the distinction between quests completed before and after resuming.

Standard loyalty defaults to the highest tier supported by PMC level and reputation.
Tiers requiring trade volume need manual verification. Editing reputation sets an absolute
baseline, including any untracked daily rewards. Choosing a tier with insufficient reputation
offers a correction to the minimum or a manual override without changing PMC level. The editor
previews any hideout resets before applying a manual change. An override above calculated
loyalty resumes automatic calculation once the selected tier is earned, including after sync.
Lower and legacy manual choices stay manual until the player resumes automatic loyalty.
Quest reward tracking remains independent. Specialized traders keep their existing rules. Hideout
reconciliation uses calculated standing. Public API reads use saved standing, so quest rewards and
edition bonuses do not change the public response contract.

### Presentation and ordering

The Available view lists unfinished quests the player can work on. EFT starts and integrations
can record acceptance for API consumers. The tracker uses the same Available view and Complete
action for quests with or without a recorded start. When only a recorded start makes a quest
available, its requirements section says so, because the tracker's level, loyalty or task progress
is behind the game. Completion, failure and a neutral reset clear
acceptance. Undo restores prior acceptance, including unknown acceptance and alternatives
affected by completion.

Cards show a short collapsed blocker list and shared requirement explanations. Expanded rows
put blockers first and group equivalent trader gates. Show story routes as independent
alternatives. Time-gate notes display finite positive upstream min/max delay for unfinished
tasks, with no countdown or effect on sorting, availability, or Mark available.

`app/utils/tasks/sort.ts` progression sorts available, single numeric gate by distance,
quest-chain gate, multiple gates, completed, terminal-blocked and unknown. All-users views use
the best visible rank. Trader sorting uses trader/loyalty/readiness then stable name/ID.
Pinned partitions, map/status groups and Kappa chains stay intact. Partial-rank chains take
their best rank and unranked groups go last. Impact remains the default. Legacy `level`
means player-level sort and invalid settings fall back to `none`.

Up next counts only eligible follow-ups across edition, prestige and faction regardless of
dashboard display settings. It can suggest one incomplete started or auto-started Storyline
chapter, skip optional/tutorial progress, and leave unresolved route choices to the player.
Missing objective data asks the player to review the chapter. “Opens” counts eligible pending
tasks whose only remaining gate is the exact objective. The unfiltered personal Available
empty state reuses this guidance. Known story blockers deep-link to their objective.

Tracker’s internal endpoint returns eligible quest IDs as `activeTaskIds` and identifies the
snapshot actually evaluated in `X-Catalog-Release`. It rereads the KV manifest on every request.
Each isolate keeps at most one public snapshot per mode in a shared least-recently-used cache.
The 8 MiB admission budget charges the full uncompressed batch plus 1 KiB per task for indexes;
this is an estimated retention weight, not a measurement of V8 heap usage. Oversized or stale
snapshots are evaluated without admission. Prestige, failure edges, invalidation, trader unlocks
and edition exclusions are indexed once per snapshot. Preferences, saves and evaluations stay
request-local. Browser evaluations still derive indexes from the current mutable inputs.
The personal progress API returns the unfiltered Available set for the token's
game mode. Tracker's server evaluates the current catalog and saved progress, including the
account's trader-level preference. The API marks eligible quests with `active: true`, including
quests without a saved task row. The view applies game eligibility and skips local display
filters such as Kappa, map, and search.

### Invariants

- PvP/PvE/Seasonal never borrow other modes' metadata or progress. No new runtime dependency
  on the removed upstream `alternatives` field.
- Requirement diagnostics, server gates, pool labels and delay fields remain additive to
  `tasks-core-json-v3`. Older payloads that dropped source gates require successful precompute
  and edge/browser refresh. Twelve-hour scheduling is not a recovery deadline. Failed writes
  can leave old KV entries up to their seven-day TTL.
- Deploy the compatible consumer first. After publishing pool data use unfiltered trusted-main
  precompute and verify all 48 entries and provenance before cache invalidation.
  See [overlay release verification](overlay-and-precompute.md#release-verification) for
  incompatible producer/preseed/consumer ordering.

### Internal availability revalidation

Authenticated gateway evaluations may supply a boolean `requireTraderLevels` from the same
progress snapshot. Omission retains the preference lookup. Only a fresh matching evaluation
returns `X-Availability-Release` when the evaluator build commit is known. The opaque token is
`v2:<full lowercase build SHA>:<URI-encoded manifest batch identity>`. An evaluator-only deploy
therefore invalidates saved tokens even when the catalog has not changed.
For a matching progress revision, edition, mode and preference, the gateway can send only
`{ mode, knownRelease }`. The private, no-store reply is `{ unchanged, release }` and reads
only the current manifest. Missing evidence yields `false` and `null`. On any mismatch send the
full evaluation, never reuse IDs from a stale or unverified snapshot. Deploy Pages before enabling
this gateway path.

## Map transit layer

The map's independent **Transit** layer shows transit locations from the active mode's
`json.tarkov.dev` map payload. It defaults on and the toggle appears only when the selected
map has transit coordinates. Labels use upstream localized descriptions (with the existing
English fallback), the transit glyph, and a dashed border; the marker color is configurable
alongside the extract and spawn colors. Extract and spawn toggles do not affect transits.
Extract and transit labels remain visible across floors. Elevation arrows point toward the
marker from the selected floor as a single badge (the level count is added beyond one level); no
badge is shown for unknown
height or a volume spanning the selected floor. Transit conditions are not displayed;
this layer identifies locations, not whether a particular player can use them in a raid.
No overlay additions or additional upstream requests are required.

`app/features/maps/LeafletMap.vue` renders the layer and `useLeafletMapControls` derives its
visibility. `app/composables/useLeafletMap.ts` owns layer creation and cleanup. Popups, tooltips
and marker icons take DOM elements, never strings: Leaflet writes strings to `innerHTML`.
`patches/@types__leaflet@1.9.23.patch` makes typecheck enforce this; carry it to each new version of
`@types/leaflet`.

## Map location accuracy and elevation

`mapLocations.ts` rejects missing/non-finite horizontal positions for extracts and transits
before layer availability and rendering. Ground Zero also checks its render bounds: upstream
`regular`, `pve`, and `pvp-season` catalogs checked on 2026-11-10 incorrectly included UN Roadblock,
Scav Bunker (Woods), and Pinewood Basement (Streets). Their coordinates are not repaired or moved.
Transits belong to their containing source map; their `map` field identifies the destination.
Other maps retain edge extracts outside artwork bounds. Existing cached catalogs receive the
same presentation validation, without waiting for a server cache refresh.

**Layers → Landmarks** is a row of its own that starts off and remembers the player's choice. Upstream place names sit below pins on both basemaps. Overlapping names yield to earlier
entries at the current zoom. The source is the interactive maps' `labels` in
[tarkov.dev maps.json](https://github.com/the-hideout/tarkov-dev/blob/1ad8184dd784a878235ce7be2445e0b1e0c49934/src/data/maps.json)
([MIT notice](../../public/licenses/tarkov-dev.txt)). To refresh, review the upstream license and
revision, update the pin in `scripts/import-map-landmarks.mjs` and this link, then run
`pnpm run maps:import-landmarks`. Review the generated `app/data/mapLandmarks.json` against
the artwork keys and floor extents below. Positions are game [x, z], with optional bottom/top
heights. Check any new position dimensions before accepting an update.

`app/data/mapFloors.json` contains reviewed height ranges and spatial extents from
[the-hideout/tarkov-dev maps.json at a7cb849](https://github.com/the-hideout/tarkov-dev/blob/a7cb849a9c881bb1fa12ffb666c20e46aa5d1038/src/data/maps.json).
The `order` is lowest to highest **selectable** floor, independent of SVG stacking order.
Layer names map to our existing floor IDs (Labs `Second Level` becomes `Second_Level`).
Keep spatial bounds with the heights when refreshing this metadata: low outdoor Ground Zero
locations are not necessarily in Garage, and the showroom has a local second-floor exception.
Maps lacking reviewed floor metadata, including Terminal, show no inferred arrows.

Icebreaker uses the hosted floor tiles credited to TarkovBOT.eu and the deck heights from
[Tarkov.dev's Icebreaker map settings](https://github.com/the-hideout/tarkov-dev/blob/bc4ed844accb259a4ec07ed0077176fa91975908/src/data/maps.json#L1014).
The published transform projects the helicopter extract outside the raster. The local transform was
fitted to the zoom-2 tile artwork using Tarkov.dev's spawn, loot, and lock positions and checked
against the helipad and 42 held-out boss positions at their published deck heights. All 42 project
within 10 pixels of visible deck artwork at that zoom. Boss coordinates and configured chances
come from the catalog. The chance is per spawn entry, including entries whose in-raid conditions
are unspecified. The floor picker shows only the floors in the selected Main Decks or Engine Room
group. Switching groups selects Infirmary or Engine Room, and the selected floor drives the artwork
and pin elevation indicators. The groups follow [TarkovBOT's Icebreaker map](https://tarkovbot.eu/tools/interactive-maps/icebreaker).

The catalog fills empty boss position lists only when the map ID, boss role, and raw zone name
match a verified fallback. Tarkov.dev supplies the encounter rows, probabilities, and any
available positions.

On Icebreaker this covers Knight's Mash_t1 on Storage/Security and The Wedge's RoomsThird and
RoomsThirdKitchen on Gym/Canteen. The positions come from the game-data import's
unmodified bot spawn entries. All 12 project onto the visible artwork of their recorded decks.
[Retail import provenance](https://github.com/danauraborealis/ManimalIcebreaker/blob/4effee7c5d0efa1943aa250c29ef031fe24a7c03/analysis/remap_retail_spawns.py#L36-L40)
[Imported SpawnPointParams](https://github.com/danauraborealis/ManimalIcebreaker/blob/4effee7c5d0efa1943aa250c29ef031fe24a7c03/icebreaker-server/db/base.json#L1600-L3110)

The other fallbacks cover Reshala at Dorms and New Gas on Customs, Sanitar at Pier and the
Cultist Priest northeast of the Sunken Village on Shoreline, and the shared port spawn for
Reshala, Glukhar, Killa, Sanitar, and Tagilla on Terminal. The 34 positions match retail bot
spawn entries across game-mode captures. The pinned public archive corroborates their zone
IDs and horizontal coordinates. Shoreline uses the elevations from the newer captures.
[Retail location archive](https://github.com/carlsmei/tarkovdata/blob/08649f48a43fe8f4bea311b23a224a278a26492b/locations.json)

The Lab and The Lab (Dark) are one map, like Factory and Night Factory. The Lab names it and
supplies its extracts; boss rows say which variant they belong to. An objective that upstream
lists for The Lab but not The Lab (Dark) reads "Lab lights on" in the task list and its map popup,
and one listed for The Lab (Dark) alone reads "Lab lights off". Objectives listed for both carry
no label. Neither does a dark-only listing next to other maps, which says nothing about the lights.

Infected Lab and Infected Factory reuse the backgrounds that Tarkov.dev declares for those
variants. Each keeps its own boss rates, locations and extracts.

`mapElevation.ts` classifies points and vertical volumes using half-open height intervals and
scoped spatial exceptions before the base layer. A volume spanning several levels uses the
nearest supported level toward the selected floor; a selected floor within that span needs no
arrow. Before grouping task zones, the map treats a small overlap with one adjacent level
as part of the center floor when that floor covers at least 70% of the trigger height and
the overlap is at most one meter. This keeps Factory tunnel objectives below Ground Floor.
Unknown and ambiguous ranges keep their original coverage. Pin arrows and requirement
icons scale with the pin and sit on its left and right shoulders. Task-zone positions and
vertical bounds survive mark construction and participate in mark hashes. Legacy two-dimensional GPS has unknown height, never a fabricated zero.
Extract/transit pins and task markers update floor badges on floor changes: a solid up/down arrow,
plus the level count when it is more than one, with translated accessible descriptions. Markers
on another floor stay visible but fade (pins also desaturate and return to full strength on hover
or tap); their floor badge keeps full contrast. Counts describe displayed levels, not stair routes
or guaranteed in-game access. Raw coordinates and their upstream provenance remain unchanged.

Off-floor task zones use 25% of the fill and 40% of the outline opacity that the same zone
would have on its own floor. [Zone styles](../../app/features/maps/utils/objectiveZoneOutline.ts)
apply this reduction after hover and task highlighting.

On multi-floor maps, **Map options → Settings → Hide off-floor pins and zones** filters
task points, zones and location markers before rendering and stacking. While active, the floor picker
shows **This floor only**. Select it to restore off-floor pins and zones without changing floors.
The option defaults to off and is saved locally as `map_current_floor_only`. Unknown heights
remain visible. The filter follows the selected floor, including changes from raid Follow
when the position resolves to one floor. The player marker stays visible so users can return
to their position.

## Extract requirement cues and details

Extract pins show always-visible requirement icons beside the pin head, in the map Legend tab's
"Extract icons" order; the on-demand name label sits centered under the pin tip. Up to three icons show, then `+N`;
the co-op handshake is skipped on co-op pins because the glyph already shows it. Selecting an
extract (or pressing Enter on its marker) opens a compact plain-text popup above the pin head, so
the pin and its name stay visible: one icon row per requirement with a short instruction and an
optional qualifier (price variance, train window). A timed extract shows its approximate opening
time, plus the raid time left at that point when the map's `raidDuration` is known. It never shows
its few-second range or claims how long it stays open. The data source and the not-live notice
appear once per map, in a line at the map's lower-left corner, instead of in every popup. It names the
game client version for the current mode, says when the map also uses curated cues, and gives
the full client build and curation note on hover. Money, item handover, keys, gear, empty
backpack/armor slots, flares, activation, green smoke, train, timer, skill level, conditional
availability, and unknown requirements have distinct icons. These cues supplement faction glyphs and floor
badges; they never indicate live raid availability or replace the in-raid extraction list.

The rules come from the data overlay, because the public static API omits equipment
restrictions, opening chances, timers, and requirement references. The overlay's `eft:extracts`
generates its `extractRequirements` section from the game client's `/client/locations` and
`/client/globals` definitions, read from the private RemoteSession worker, and keys each entry by
map ID and the tarkov.dev extract ID matched on the raw exit name. Hand-curated scene cues live in
its separate `extractCues` section, each with a public reference. Both record only client builds
and a definitions hash, never capture dates, hosts, or session data. Production never contacts
the capture tooling.

`GET /api/tarkov/extract-requirements` serves both sections together for every mode
([overlay ownership](./overlay-and-precompute.md#endpoint-ownership-and-precedence)). Its `data`
is null until the overlay publishes valid sections, and the route returns 503 without an overlay.
`useExtractRuleData` requests the route once per page load and holds no rule data until a
payload passes the shared `app/utils/extractRuleData.ts` checks; the app ships no bundled copy
. Without rule data
(still loading, a null `data`, a malformed payload, or an unavailable overlay, including local
runs without `OVERLAY_TOKEN`) every extract shows the unknown-requirements cue plus any tarkov.dev
transfer cost, never the "No requirements listed" line, and the map omits the source line. Co-op
classification then falls back to the extract name. The map redraws extract pins and the source
line when the data arrives.

Rules shared by the Regular and Seasonal captures sit in `rules`; otherwise `pvp` and `seasonal`
keep their own lists, and a mode without a capture has no rules (an unknown-requirements cue).
tarkov.dev serves one extract list for every mode, so an extract whose entry lists rules only for
the other capture is hidden from the map and its Layers rows. Extracts without an entry stay
visible in every mode, as does everything before the rules load or when the current mode has no
capture. A `skill` rule carries the game skill ID and required `level`; the popup uses the
skill name the task catalog provides and falls back to the ID.
PvE has no session of its own, so it reads the regular definitions' `countPve` / `percentPve` /
`minPve` / `maxPve` values. A chance that is 100% in the current mode shows nothing, so an exit closed only in PvE shows its chance only in PvE. Never join translated names or assume a
same-named exit on another map has the same requirements. Unmatched or incomplete exits keep an
unknown-requirements cue, and raw switch references alone do not imply a power requirement.

`Reference` resolves through `globals.config.RequirementReferences`, including Alpinist's
Paracord, Red Rebel, and empty `ArmorVest` slot. `Empty` uses its actual `RequiredSlot`.
`TransferItem` is distinct from `HasItem`, and a shared-timer transfer is a vehicle. Train counts
are never treated as money. Costs are base configuration amounts, not reputation-adjusted prices.
In particular Ground Zero's vehicle is 20,000 roubles in regular/Seasonal and 5,000 in the PvE
field; Interchange's PvE base cost is still 20,000. A configured `Chance` is not a live status
signal. Timers describe the configured arrival/activation window, not a guarantee an exit remains
usable afterward. Lighthouse's PvE train window differs from PvP's and is shown per mode.

Curated cues cover what the definitions do not describe: green flares for
Mira Avenue,
Railroad Passage,
Power Line Passage, and
Klimov Street; a flare of
unconfirmed color for Path to River; green smoke for
ZB-016,
ZB-014 (with its key), and
Old Gas Station;
and the Factory emergency exit key beside ZB-013's activation requirement. Smoke is an
availability signal, not a flare the player must bring. Additional activation steps and cues are
not invented when data is missing. Refresh both sections in the overlay; the app keeps no copy.

## Overlapping map zones

The map combines overlapping polygons within one task objective or one hazard type when they
cover the same rendered floors. Each connected area gets one outline and one fill. Separate
objectives remain selectable even when their boundaries match. Interior gaps stay clear and
are excluded from hit testing. Point markers and the underlying artwork are unchanged.

`app/features/maps/utils/mapZoneUnion.ts` uses `polygon-clipping` in game coordinates before
projecting the rings into Leaflet. If clipping fails, the original areas remain visible.

## Map detail layers

Five opt-in layers show minefields, sniper zones, other hazards, switches and locked doors from the
map's own `hazards`, `switches` and `locks` lists in `tasks-core`. All start off, have no account
sync, and get no Layers row on a map without usable data. The hazard row follows the upstream type;
anything that is not a minefield or sniper zone is an other hazard, never a guess. `app/utils/maps/tacticalLocations.ts` validates the
lists, and `app/features/maps/composables/useTacticalMapLayers.ts` draws them.

- An outline needs at least three finite points; otherwise the hazard falls back to a pin at its
  position. An entry without a drawable position is dropped.
- Areas sit in their own pane below objectives, so an objective always takes the click. Areas on
  another floor fade; pins get the usual floor badge and fade.
- Switches show their translated upstream name ("D-2 Power Switch"). A missing translation leaves
  the internal scene name (`switch_…`); it reads "Switch" instead. The Lab's water surface is
  dropped by ID, since the pump button is its control.
- Upstream links every Customs extract, and every switched Lab extract, to the same switches, so the
  app does not claim which extract a switch opens.
- Only `door` locks are shown. `trunk` locks (cars and safes) often carry a placeholder key.
- Door pins name the key. The popup shows its image, a wiki-linked name when available and a
  Tarkov.dev icon linking to the item.
- Doors may already be unlocked in a raid; the layer is not live status.
- A door takes the regular objective color and names the task when a visible objective the player
  still needs (`selfNeedsObjective`) uses its key. Completed, locked and teammate-only objectives do
  not count. When a task accepts any of several keys, the text says so.
- Pins and hazard areas are named buttons in the tab order, and Enter or Space opens their details.

## Map markers, legend, and sizing

The map links to the creator of the active artwork using the credits in
[`app/data/maps.json`](../../app/data/maps.json). Maps with a `satellite` entry offer a two-icon Map style
switch (Satellite or Illustrated) in the same card as the floor buttons, or on its own when the map
has a single floor. The choice is stored locally as
`map_basemap_style` and shared by every map, inline and full screen. Satellite mode uses a shared basemap
and a raster floor overlay when one is configured. The drawing stays visible until the satellite
basemap loads and on floors without imagery. If the basemap has no loaded tiles in the current
view after requests settle, the drawing returns. Moving back to a supported floor restores
the selected style. Both styles use the same map projection, viewport, quest markers and extracts.

**Map options → Settings** changes wheel zoom, the floor-wheel shortcut, double-click zoom, and hint
frequency for every inline and full-screen map on this browser. Defaults are Shift + Scroll for
zoom, Ctrl + Scroll on multi-floor maps, and double-click zoom on. Unmodified wheel can be set
to zoom instead of scrolling the page. The nonblocking hint appears once by default, and only
when zoom needs a modifier. Help lists active shortcuts; floor buttons and zoom buttons stay
available when their gestures are disabled.

[Map pins](../../app/features/maps/utils/markerGlyphs.ts) grow with [map zoom](../../app/features/maps/LeafletMap.vue)
while their hit areas and text size stay constant. Extracts have smaller pins and compact labels.
When an extract shares a spot with an objective, its head moves above the objective and its name below it.
PMC, Scav,
co-op and transit use distinct glyphs. Shared and unknown extracts share the exit glyph but
keep their classification and colors. Names show on hover, tap, zoom or Always show names.
Zoom and Always show names skip spawn pins (every one reads "PMC Spawn") and pins on other
floors; those name themselves on hover and tap only.
Enter opens extract details. Transit pins stay out of the tab order. PMC spawns draw one pin per
spawn location (`app/features/maps/utils/spawnLocations.ts`): points on the same floor (from the map's floor data) within 12 m of each
other join, usually the five points of one squad spawn, and the pin sits at their center. Points
the floor data cannot place join only neighbors within 3 m in height, and their group spans at
most 5 m. Points are sorted by height and position first, so catalog order never moves a pin.
Grouping uses 12 m grid cells and reads at most 1,000 points, so an oversized catalog cannot
stall the page. Accessible labels include
name, floor direction and requirements.

`app/features/maps/utils/objectiveGlyphs.ts` draws high-contrast 26 px chips by upstream type.
The transparent same-size dot or zone owns hover, click and stacked hit-testing. Keep the chip
above its zone and below extract pins. Distant-floor chips fade and regain contrast on hover.
Zone outlines appear at two chip widths/heights or on hover at any size. Close objective chips
and their floor arrows share a numbered marker. Click, tap, or focus it and press Enter to
choose an objective; zooming in separates markers as space becomes available. Jumping to an
objective from a task card or the required items summary scrolls the page only as far as showing the
whole map needs, centers the objective and zooms in until its marker
stands alone. If another objective shares its spot, such as one directly above on another floor, the
marker shows the jump target instead of the number while the popup is open.
At most one jump or objective link is pending (`useMapObjectivePopup.ts`). Its popup opens when the
finished map reports a marker draw through `objectiveDraw`, which stays 0 while the map or its
artwork loads. A new jump replaces the pending one. Choosing another map, closing the map or leaving
the page drops it, but the jump's own map switch does not. After 10 seconds it is dropped with a
warning. A jump to a merged variant, such as Night Factory, selects the map that the picker lists.
Task-card jump buttons, markers and jump targets share the drawable-location rules in
[mapLocations.ts](../../app/utils/maps/mapLocations.ts), so a button appears only when the map can
draw the objective.
An objective with several places is framed with all of them in view and highlighted, clear of the
popup and an open options panel (small maps close the panel). Opening any place's
popup also closes panels that would leave too little room to read it. When a plant or
mark objective needs one item and has several places, `objectiveSpots.ts` counts the choices, and the
summary and popup say that any one works. Copies of one place count once.

In the whole-team view, `ObjectiveNeedsBadge.vue` shows who still needs an objective inside its item
row, or after the description without one. Its color is the map's Regular, Pinned or Team color.

`app/utils/maps/objectiveColors.ts` owns category, quest and objective-type colors,
color-blind-safe palettes and overrides. Stable automatic colors use pre-hide `mapTaskIds`.
Hiding, show-only and manual overrides cannot recolor other quests. Changing the eligible
set may reassign colors. Category rows still filter in other color modes. Glyphs always identify
types and the Quests panel shows each quest's color.

`app/features/maps/utils/objectivePopup.ts` builds trader, task, trusted links, level, action,
item/gear, quantity, FIR and key-group details. Multi-count objectives show progress. Read-only
popups omit toggles/progress. Editable popups mark/unmark, jump to the task list and hide or
show only that quest. Compact density uses icon-only footer controls.

What the map draws is chosen in the left rail (`MapRail.vue`, `MapRailPanel.vue`): **Quests**
lists the quests on the open map and **Layers** lists its markers. Each opens down and to the right
inside the rail, one at a time, only as far as its rows need, and scrolls once it reaches the bottom of
the map. Opening one never moves the map. **Map options**
(`MapOptionsPanel.vue`) holds the rest: Legend (reference only) and Settings, whose foldable sections
apply to the open map at once. `useMapPanels.ts` owns what is open. A map at least 880 px wide
starts with Layers open, can show the rail and Map options together, and remembers the rail choice in
this browser. A smaller map starts with both closed, shows one at a time and remembers nothing. The
first fit and Reset keep a fixed strip for the rail on a map at least 880 px wide, zooming out up to
one level past the map's lowest zoom. On a smaller map the rail lies over the map. A map that still
does not fit uses the full width. Map options always lies over the map, beside the zoom buttons, and
opening it moves neither.

**All layers** is a checkbox above the list: checked, unchecked or mixed from what is shown. Pressing it
shows every layer listed for the map, storyline objectives included, or hides them all once
everything shows. Only a press changes or saves choices; opening the list never does.

Layers rows nest: each group's rows sit indented under a line from its checkbox, with checkboxes on
the left and folding arrows on the right. Folding a group or settings section only hides its rows; the
group checkbox is what changes the map. A group checkbox is mixed while some rows are hidden;
clicking it shows the hidden rows, or hides the group once all show. Layers is the key for marker
colors, so Legend mentions chip colors only when they follow the quest or objective type. Legend lists
only objective icons present in the map's marks. Zoom, reset, full screen and the controls help share the
bottom-right corner.

`app/features/maps/utils/mapLayerGroups.ts` owns the Layers rows. Task rows are always
listed; extract/location/detail rows depend on drawable markers. Hidden rows remain listed.
Landmarks, Hazards and Interactables start off and follow Spawns.
Shared/unknown and co-op start visible when either faction's extracts starts visible.
The shared row shows “unknown” only when the map contains unclassified markers. Local
`mapLayerVisibility` overrides defaults across refresh, navigation and fullscreen. Changing
the extract default clears remembered extract rows locally. Synced changes update unremembered
rows only. The former single hazards choice seeds all three hazard rows once. Folded groups and the
options tab are local. In narrow containers controls stack above the map and the panel scrolls
within its height cap.

Inline height follows 75% of the window, bounded by 320 px and 85%, until an explicit
drag/keyboard resize. Enter/double-click reset it. The resize bar sits below the required
items, so the list stays next to the map. Dragging the bar well past the minimum height, or pressing
Home, hides the map; the bar stays, and a click, drag, Enter or Arrow Down brings the map back at its
last height. The raid clock stays above the map either way. Migrate legacy `tasks_map_height` unless
it equals the old untouched default of 520. Keep panned or zoomed views on resize. Otherwise
refit via ResizeObserver with Leaflet native resize disabled.

The two live map clocks estimate game time from UTC at seven game seconds per real second,
with a 12-hour alternate clock. Do not add the historical UTC+3 offset: the [December 19
clock correction in Tarkov.dev](https://github.com/the-hideout/tarkov-dev/commit/78484c9589985c11268a823b521b7c5f77945dfe)
matches the in-game Jan 1 comparison. Fixed-time Factory (including its merged night variant)
and Lab readings stay fixed down to the seconds; extract countdown hints are separate.

## Recommended maps

The dashboard and Team page rank up to three maps by incomplete objectives on unlocked
tasks. Map variants share one ranking entry. The task map draws zones, points and GPS
markers from all of its variants on the selected map. Identical locations for one objective
appear once. Locations on different floors stay separate. The required items summary
includes requirements from every variant on the selected map, subject to the same
visibility and progress rules.
Cards show shared and remaining tasks instead of the ranking score. Squad cards leave out
objective totals, which count each player's copy.
The dashboard starts in Solo and offers Squad
when teammates are visible, even if only teammates have objectives.

Hiding a task in the list or on the map excludes it from every member's contribution to
your recommendations. Turning off **Show team members' map objectives** leaves only Solo
on the dashboard. The Team page hides its recommendation card when no teammate is visible.
Marker layer toggles only affect the map display.

Links to `/tasks/maps?map=<id>&recommendation=solo` open the player's available objectives.
`recommendation=squad` opens the whole team, including tasks needed by only one member.
The linked map and scope stay active if sign-in finishes after the page opens.
Opening the link leaves the saved map, player, status and shared-only filters intact.
Selecting another player ends the override and keeps the current map on screen.
Ordinary map links use the saved player selection.
If the map in a recommendation is missing or no longer in the catalog, keep the saved
map and filters, including when the catalog loads after the link opens.

Whole-team maps evaluate edition and prestige together for each visible member before
building the task list, counts and marker users. A teammate can qualify for a task that the
viewer cannot. Changing a teammate's edition or prestige refreshes the list on the open
map. A missing or empty task faction allows either faction. Other task views keep their
existing edition and prestige filters.
A recorded start does not override permanent task invalidation. The team list, marker
users and objective hints exclude ineligible players. Players can inspect teammate-only
tasks without changing their own progress from the card, grouped objectives or map popup.

**Shared by whole team** requires every visible member to qualify for the task and still
need it. If even one visible member cannot take a quest, it stays out of this filtered
view. The Available badge, map totals and trader counts use the same rule.

Each map in the picker counts the distinct tasks the selected status shows there. With several
people checked, small chips add how many of those tasks each person has; a task two people share
counts once in the total and once per person. In the Maps view the status totals count the
distinct tasks found on at least one listed map, so a task on three maps counts once, and the
tooltip says how many more have no map location. List and Traders keep counting every task.
`calculateMapTaskCounts` and `calculateMapStatusCounts` in `useTaskFiltering.ts` own both.
Restoring team tasks from the player picker exits the recommendation and clears
the saved shared-only filter. Individually hidden teammates stay hidden.

`app/composables/useRecommendedMaps.ts` selects tasks and members using the account rules
in `app/composables/useTaskAccountScope.ts`.
`app/utils/mapRecommender.ts` scores them using the same map objective types as the task list.

## Map objective visibility and required items

`app/composables/useMapObjectiveMarks.ts` derives marks and shared objective visibility from the
same selected-map tasks. Pin by task ID before self/team classification. Locked/All may show
unowned locked objectives as self markers, never failed tasks. Pinned, self and team preferences
control markers separately. The summary lists each task once with its required equipment and keys,
using `neededBy` from the same visibility records. Items are used up, so an item shows the squad's
total across all players and objectives, then each player's share. Quantities stay
at each objective's full amount until it is complete: its saved count also goes up when an item is
only collected in Needed Items, so it cannot say how many are placed. A key can be shared, so a
quest's key is listed once, without a count, with everyone who needs it for any of its objectives.
Pinned tasks lead, then tasks the local player needs items for. Task names link to the task card.
Items with a marker on the map open it, moving to the next objective on each click. Both start at an
objective the local player still needs, or at a teammate's when only teammates need it. Pinned tasks
follow the Pinned toggle, other players' shares follow Self or Team, so hidden teammates and Solo
recommendations leave only the player's own items.
Player names appear only when a teammate has items to bring.
[Objective equipment](../../app/features/tasks/task-objective-equipment.ts)
owns which items count as bring items and which are alternatives.

Apply local hidden task IDs after filters and categories. Hidden tasks leave visible marks and
summaries and move into a collapsed list, without being dropped from the filtered task set.
A direct-linked task stays in focus. Jumping to an objective unhides its task. Show only hides
other current `mapTaskIds`, show all unhides current map tasks, and new unlocks are shown.
The hidden list, layer choices and quest colors stay user-local.

Quest highlights prioritize marker hover, then hover/focus of a row in the Quests panel, then a row
locked with a click.
Hover channels clear independently on redraw, fullscreen switch or disposal. Hiding or losing
a quest, or changing color mode, drops its lock without automatic restoration. Share state
across inline/fullscreen and update chip classes without rebuilding markers.

Trader reputation filters the same tasks, marks and item summary by mode-scoped completion
rewards. `useMapReputationFilter.ts` offers All quests, Grants trader reputation, and one minimum
per larger reward among the quests the open map could list before this filter, so every choice changes
the result. A map without such rewards disables the filter and says so. A chosen minimum is kept while
switching maps: it reads as the next reward offered, or as All quests when no quest reaches it. Clear
the filter when leaving Tasks → Maps. Preserve hidden state and direct-link focus. The empty state can
reset the filter even with the map closed.

Hit-test visible points and zones in container pixels. Count a zone/center as one. For
overlap, list points then zones smallest first. Choosing one pins its full popup. Hover opens
the popup without moving the map. A pinned popup can pan the map to fit.

### Files

- `app/composables/useMapObjectiveMarks.ts` — objective users, categories, map marks, and shared
  visibility state.
- `app/features/maps/LeafletMap.vue` — marker category filtering and map rendering.
- `app/features/maps/utils/objectiveHitTest.ts` and `LeafletObjectiveStack.vue` — stacked
  objective hover list.
- `app/features/maps/MapRequiredItemsSummary.vue` — required item list and player name gate.
- `app/features/maps/MapRequiredItemPlayers.vue` — each player's share beside an item.
- `app/features/maps/composables/useMapRequiredItems.ts` — selected-map item/key totals per task,
  player shares and preference gates.
- `app/features/tasks/task-objective-equipment.ts` — canonical bring-mode equipment extraction.
- `app/pages/tasks.vue` — passes filtered tasks and shared visibility into the map components.
- `app/utils/maps/mapTaskVisibility.ts` — hidden-quest helpers and popup action type.
- `app/features/maps/MapTaskVisibilityPanel.vue` and `app/features/tasks/TaskMapVisibilityToggles.vue`
  — hide / "show only" controls in the map's Quests panel and on task cards (via `mapTaskVisibilityKey`).
- `app/utils/maps/objectiveColors.ts`, `app/features/maps/MapObjectiveColorControls.vue`,
  `app/features/maps/MapQuestRow.vue` and `app/features/maps/composables/useMapTaskHighlight.ts` —
  objective color modes, quest colors and quest highlight.
- `app/features/tasks/MapHiddenTasksSection.vue` — collapsed list section for hidden map quests.

## Task list and Needed Items

### Storyline map layer

**Layers → Storyline objectives** starts off until the player turns it or All layers on, and this browser remembers
the choice. The toggle is shared by inline and fullscreen maps. It hides only storyline markers. The count stays visible when the
layer is off and counts each objective once across alternate spawns. Search matches chapter or
objective text.

The existing task status tabs select one view at a time. A fresh profile starts on Available.
Search temporarily selects All unless the player selects a tab during search. Clearing search
restores the saved tab. Storyline markers follow that same selection.

- **Available** shows actionable incomplete steps (✦) in the **Your Objective** marker color.
- **Locked** shows future steps (purple ◆) and steps labeled **Availability unknown** (purple ?).
- **All** shows Available, Locked (including uncertain) and Completed steps, matching the task list.
  A search therefore also finds steps the player already completed.
- **Completed** shows recorded completed objectives (green ✓). Finishing a chapter alone does
  not confirm every optional pickup.
- **Failed** shows no storyline objectives. Excluded branches stay hidden in every view.

Locked, unknown, and completed markers keep fixed colors and distinct glyphs.

Choose a step in the list under the toggle to locate its marker; the step stays marked as selected.
Select it again to cycle through local alternatives. A numbered cluster says how many of its
objectives are storyline steps and names them on hover and to screen readers; ✦ marks a cluster of
storyline steps only. The popup links to Storyline for completion. All possible spawns share one completion
record across maps. Markers do not guarantee a spawn. Teammate progress does not grant availability.

### Storyline status

Tasks shows a collapsed chapter overview outside Maps and Graph. Its available count and per-objective
statuses use the same mode-scoped storyline progress as the map. Open a chapter to see individual
objectives and follow an objective link to edit its canonical progress in Storyline. A completed
chapter does not count an unrecorded objective as completed; its row shows **Not recorded**. Unknown
availability and route exclusion have separate statuses. Storyline has no independent persisted
failure state. Trader filters apply to ordinary task cards. The storyline overview is hidden during
task search.

The dashboard's **Up Next** already links to a storyline recommendation and can point from blocked
trader tasks to their storyline gates. The chapter-by-chapter progress view stays on Storyline and
the profile's Storyline tab.

Needed Items still covers task and hideout requirements. The storyline catalog describes pickup
alternatives. It does not publish a structured handover contract.
To add remaining storyline handovers, publish each handover's chapter and objective IDs, accepted
item IDs, count, found-in-raid rule, and mode coverage. Then read canonical storyline completion
by chapter and objective ID. A pickup marker, localized description, or alternate spawn does not
establish a handover quantity.

### Task list loading

Completing, failing, unlocking or reordering a quest is not a filter change: loaded batches are
preserved (clamped to the new length, refilling from below) instead of resetting, while a
deliberate context change still resets to one batch. For the page's own task actions, the anchor
card — or its nearest surviving rendered neighbour — is restored to its pre-change position;
background/teammate updates keep their batches without moving the viewport. Restoration only
adjusts scroll (never focus), uses the genuine scroll root when the list is height-constrained
(otherwise the window), and never runs while a `?task=` deep link owns scrolling. See
`app/pages/tasks.vue`, `app/features/tasks/composables/useTasksPageEffects.ts` and
`app/features/tasks/taskListScrollAnchor.ts`.

`app/composables/useInfiniteScroll.ts` loads eight-card batches only for connected, laid-out
sentinels. Hidden/detached elements use no budget. Keep preload margin and auto-load caps.

The tasks page waits on core, edition revalidation, objectives, rewards, items-lite, objective
mode counts and the first visible-task refresh. Other pages keep idle detail scheduling.
Metadata registers every in-flight core phase synchronously through success or failure.
Core replacements advance `tasksCoreRevision` even on a cache hit; incremental details do
not. Edition readiness reuses settled success/failure and joins in-flight work. Explicit
retry refreshes it. New requests supersede queued idle callbacks. Apply normalized replies
and errors only to the current mode/language/version.

Once core settles, a three-second gate bounds optional details and mode-count readiness.
Retry the count only when task replacement makes its response stale. Empty data skips the
gate. Errors or timer expiry unblock rendering. Scope changes invalidate old waits. Keep
old loaded objectives visible after retryable failures. A warm cache or empty-to-populated
recovery still refreshes filters before empty states and deep-link effects settle.

### Task card layout and legacy density preferences

Task cards always use compact spacing. There is no density selector or persisted density
preference. Hydration discards legacy `taskCardDensity` values, including comfortable; remote
`task_card_density` values are ignored and new preference writes omit that column. Keep the
database column for older clients; this UI change requires no column removal or data rewrite.

Collapse-by-default and hide-rewards remain independent preferences, both off by default.
Collapse-by-default applies to list cards. Map cards start expanded. With two or more listed tasks,
one button shows **Collapse all** whenever any card is open. When every card is collapsed, it
shows **Expand all** and opens every listed card. Newly listed tasks inherit the last bulk action.
Hidden sections and the map panel stay independent. Changing map, view or mode resets the cards.
Following a deep link opens its card. Players can still collapse it individually or with the group.
If a linked quest is absent from the current mode's catalog, the Tasks page explains
why and offers to switch to any mode where the quest ID matches. The link stays active until
the quest opens or the player dismisses the notice.

The dedicated chevron controls card expansion in both views. When rewards are visible, the footer
shows rewards in labeled rows for progression with cash, items, and purchase unlocks. Only
categories with rewards appear. Items use the same thumbnail and links as objective items.
Short labels use catalog names with variant qualifiers where available, and full names when
the short labels would be ambiguous.
Every reward stays visible. Thumbnails show the full item name and larger image on hover, keyboard
focus, or tap. The Wiki and tarkov.dev links sit next to the image. Currency rewards use the same
thumbnails and links with a localized amount and currency symbol. Hide-rewards applies to both list
and map cards.
Missing database columns use the existing preference-sync fallback, so new settings remain local
until the compact-list preference migration is deployed.

### Needed Items views

Two independent toolbar choices replace the former list, grid and combined views and the grid
card-style toggle:

- **Show each item once** (`groupByItem`): when enabled, every quest and hideout need for an
  item is added together. When disabled, each task objective or hideout requirement has its own
  entry. The switch defaults on only when no grouping choice was saved; existing true/false
  choices, layouts and filters are preserved.
- **Layout**: _List_ (divided rows) or _Grid_ (tiles), stored as `neededItemsViewMode`.

Every combination is built from the same pieces in `app/features/neededitems/`: `NeededItemEntry`
(one need, `row` or `tile`), `NeededItemGroupEntry` (one item), `NeededItemThumb`,
`NeededItemSource` (quest or station link, lock and level hints, status, teammates) and
`NeededItemCounter`. Each requirement uses a collect toggle for single
items, a stepper for counted ones, a read-only count once the parent is done, and a teammate
note for needs kept only for teammates. Phones keep the stepper inline under the item name; no
layout opens a modal to track a single need. Grouped entries use `NeededItemGroupTracking` with
inline steppers and typed counts for the available FIR and Non-FIR totals, alongside the remaining
quantity (clamped at zero). Only the changed quantity is distributed: additions follow existing task/hideout priority,
and removals use reverse priority, preserving other allocations. Finished parent quests and
built modules stay read-only and contribute a protected minimum. Counts and Undo are scoped to
the current account and game mode; Undo survives a filtered-out card and rejects newer progress.
The optional _See where it’s needed_ action opens per-need details and the existing Smart Fill
replacement flow. The source badges count requirements in both modes; the result summary
always states its units and also counts unique items when the switch is enabled.
A checked handover displays its full quantity on the quest and moves to Completed in Needed
Items, even while the quest is still open. A pending teammate's requirement can still appear in
Needs. Unchecking restores the player's saved count.

With Hide owned enabled, grouped counters and their source breakdown retain the full matching
requirements, keeping tracked quantities and denominators stable as allocations fill. The
remaining count determines whether an item is still needed; fully collected items disappear.

`neededItemsCardStyle` remains a synced preference column for compatibility but no longer
affects rendering. The `needed_items_view` analytics event keeps `view_mode`
(`combined`, `list` or `grid`) and adds `layout`; switching layout in Items mode is tracked.
Entries render in batches of 24 after an initial 30 rows or 24 tiles (half on narrow screens).
Each entry looks up its task with the metadata store's indexed `getTaskById` instead of scanning
every task; the station lookup scans the short hideout station list.

### Needed Items pooled objective search and grouping

Pooled "any of these" task objectives (`NeededItemTaskObjective.acceptedItems` with more than one
entry) have two identities on the Needed Items page, and they must not be conflated. Progress and
counts are always keyed to the objective itself (`id` for `getObjectiveCount`, the primary item for
legacy grouping); the visible item identity is display-only. The list and grid views rotate or pin
the displayed item, the "Any of N" popover marks pool membership, and the combined view aggregates
counts per displayed item.

Search must match any accepted item's name or short name, not just the primary item, so a valid
turn-in item like Augmentin surfaces quests such as Pets Won't Need It. While such a match is
active, the combined view re-keys the pooled objective under the matched accepted item (identified
by name or short name) and registers it in `objectivesByItemId` under the same key; list and grid
views pin the display to the matched item. Without an accepted match, the primary item stays
canonical under the grouped-view rule that nameless items are not grouped. A pooled objective
contributes to at most one group, so search-time re-keying never double-counts. When the matched
item already has direct needs (needs whose own primary item is that item), re-keyed pooled
objectives are dropped from the combined view instead of joining that group, so the searched
item's displayed total stays aligned with its visible direct needs. Progress writes stay bound to the objective ID regardless
of which item identity is displayed.

Result membership and underlying grouped data use `filteredItems`, including the ownership filter.
Rendered grouped counters, their source breakdown and modal targets use the matching need list
without ownership filtering, so owned direct needs remain counted, editable and resettable while
the item is still needed. Resolve the modal's accepted-item suppression against the
visible `filteredItems` set; recalculating it over the expanded modal targets can incorrectly hide a
pooled objective that the card displays. Snapshot modal targets and collected totals when the modal
opens, and close it if the active game mode changes. Mutations must be guarded against writing the
snapshot into a different mode's progress profile.

Keep `findAcceptedItemMatchIndex` (search filter and display pin) and the grouped-view accepted
match aligned: if one matches by name-or-short-name and the other does not, the grouped view shows
a pooled objective under a different item than the list pins, which contradicts the searched
identity.

### Needed Items priority ordering

In descending priority order, active tasks rank above buildable hideout modules, followed by
available tasks and all other needs. A hideout module is buildable only when it is the station's
next level and its station, skill, and trader prerequisites pass under the user's corresponding
requirement settings. Grouped-by-item sorting and smart-fill distribution keep their own behavior.
