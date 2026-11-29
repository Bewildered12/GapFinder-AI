# UI design system

GapFinder AI uses a single light-theme design system across every screen. The goal is to make a student's knowledge state obvious in seconds: what is known, what is weak, why it is weak, what to study first, and whether it is improving.

The gap report is the centrepiece; the rest of the app feeds it and acts on it.

## Visual language

| Token | Value | Usage |
| --- | --- | --- |
| `--color-navy` | `#172554` | Primary buttons, dark overlays, high-emphasis text |
| `--color-brand` | `#6366F1` | Indigo accents, focus rings, active states |
| `--color-lavender` | `#EEF2FF` | Active navigation, soft emphasised surfaces |
| `--color-canvas` | `#F8FAFC` | Page background |
| `--color-ink` | `#0F172A` | Headings and primary body text |
| `--color-muted` | `#64748B` | Secondary text and metadata |
| `--color-weak` | `#EF4444` | Weak topics / high priority |
| `--color-medium` | `#F59E0B` | Medium topics / developing skills |
| `--color-strong` | `#10B981` | Strong topics / mastered skills |
| `--font-sans` | Inter | All UI text, with tabular numerals for scores and dates |

Tokens are declared in `src/index.css` with Tailwind CSS 4's CSS-first `@theme` block. There is no `tailwind.config.*`. Component classes live in `@layer components`, and one-off motion utilities live in `@layer utilities`.

Surfaces use subtle borders (`slate-200/80`), small radii (`rounded-xl` / `rounded-2xl`), and restrained shadows. Gradients and glass effects are used only for hero areas, overlays, and the sticky top bar.

## App shell

`src/components/Layout.jsx` owns the persistent shell:

- **Sidebar** — grouped into Workspace, Diagnose, and Improve, with Settings and the account card pinned at the bottom. It becomes a drawer below the `lg` breakpoint.
- **Top bar** — page title and context, search trigger, notifications, help, profile menu, and sign-out.
- **Command palette** — `⌘K` / `Ctrl+K` opens a searchable list of screens; `Escape` closes it.
- **Demo banner** — shown in the sidebar when demo mode is active, so judges know sample data is loaded.

The content area is capped at a comfortable reading width and animates gently on route changes.

## Routes

| Path | Screen | Purpose |
| --- | --- | --- |
| `/login` | Sign in / sign up | Email auth, direct profile sign-up, Google sign-in as an option, and **Continue as demo student** |
| `/` | Overview | Knowledge score, weak topics, next actions, recent activity |
| `/upload` | My materials | Drag/drop upload, source list, indexing states, and analysis summary |
| `/topic-map` | Topic map | Syllabus hierarchy with mastery and exam frequency |
| `/quiz` | Diagnostic tests | Quiz setup, timed-style exam flow, detailed results |
| `/gap-report` | Gap analysis | Prioritised weak/medium/strong diagnosis with reasons |
| `/revision-plan` | Revision planner | Day-by-day sessions with completion tracking |
| `/explain` | AI study assistant | Grounded chat with citations or explicit not-found state |
| `/progress` | Progress analytics | Score trends, topic movement, attempt history |
| `/settings` | Settings | Profile, preferences, demo reset, sign-out |

Unknown routes redirect to `/`. Protected routes redirect to `/login` when signed out.

## Shared components

`src/components/ui.jsx` keeps pages visually consistent:

- **Layout:** `Logo`, `Card`, `PageHeader`, `SectionHeader`, `Breadcrumb`
- **Status:** `StatusBadge`, `PriorityBadge`, `ProgressBar`, `ScoreRing`, `StatCard`
- **Interaction:** `Tabs`, `Modal`, `Toast`
- **States:** `EmptyState`, `Skeleton`, `LoadingBlock`

Reusable CSS primitives in `src/index.css` include `.gf-card`, `.gf-panel`, `.gf-glass`, `.gf-btn-primary`, `.gf-btn-indigo`, `.gf-btn-secondary`, `.gf-btn-ghost`, `.gf-icon-btn`, `.gf-input`, `.gf-label`, `.gf-badge-*`, `.gf-title`, `.gf-subtitle`, `.gf-heading`, `.gf-kicker`, `.gf-nav-link`, `.gf-nav-active`, `.gf-track`, `.gf-fill`, `.gf-skeleton`, and `.gf-empty`.

Status colours are centralised again in `STATUS_META`, so badges, dots, and progress bars agree on what weak, medium, strong, and unassessed mean.

## State patterns

Every data-driven screen is expected to show more than a spinner:

- **Loading** — skeleton blocks that match the final card layout.
- **Empty** — an icon, a short explanation, and a next action.
- **Error** — a toast with a clear message, never a silent failure.
- **Success** — a confirmation toast after actions such as submissions and resets, plus a structured analysis card after a document is indexed.
- **Progress** — animated bars, rings, and tabular percentages with bounded values.
- **Auth options** — Google sign-in is one option beside email and the demo workspace; email sign-up completes in one step because OTP verification is paused.
- **Confirmation** — a modal for destructive actions such as deleting a source.

Simulated latency in demo mode is intentional; it makes these states visible during a presentation.

## Responsive behaviour

- Desktop uses multi-column dashboards and a persistent 248 px sidebar.
- Tablet grids reduce to two columns; the sidebar becomes a drawer.
- Mobile uses a single column, larger touch targets, and a compact top bar.
- Charts and tables are contained in cards so they do not break the page grid.

## Demo data and persistence

Demo mode is a presentation path, not a separate frontend. `src/api.js` checks `localStorage['gapfinder-demo-mode']`; when enabled, every exported API function calls `src/data/demoApi.js` instead of Axios. The adapter mirrors live response shapes and adds simulated latency.

Mutable demo state lives in `localStorage['gapfinder-demo-state-v1']` and includes materials, quiz attempts, the revision plan, completed tasks, chat messages, and locally created accounts. The active profile is kept in `gapfinder-demo-user-v1`; `gapfinder-demo-registration-v1` is reserved for the paused OTP flow. **Settings → Reset demo data** restores the original ECE sample dataset and clears all three. Exiting demo clears the mode flag and active user but leaves saved demo state until it is reset.

The seeded student is an ECE final-year preparing for **18 Dec 2026**, with four subjects, 42 syllabus topics, 11 assessed topics, five sources, four diagnostic attempts, and a five-day plan. Registration asks for full name, username, mobile number, email, password, and confirmation, then signs the student in directly. The Google button uses Google Identity Services when `VITE_GOOGLE_CLIENT_ID` is configured, and otherwise opens a demo Google profile.

## Extending the UI

1. Use existing tokens and `gf-*` primitives before inventing new colours or surfaces.
2. Add new route screens to both `navGroups` and `pageTitles` in `Layout.jsx` if they belong in the shell.
3. Keep new API calls behind `src/api.js` so demo mode and live mode stay symmetrical.
4. Include loading, empty, error, and success states in the same change as the feature.
5. Check the result at desktop, tablet, and mobile widths before opening a PR.
6. Because Tailwind 4 here is CSS-first, custom component classes from `@layer components` cannot be reused inside another custom class with `@apply`; expand the underlying utilities instead (see `.gf-badge-weak`).
