# Nirooset — AI Agent UI/UX Backlog

This document contains a ready-to-use backlog for improving **Nirooset** with a modern, glassy UI/UX style.

## How to use

1. Copy each section into a separate GitHub Issue, or let an AI coding agent read this file directly.
2. Implement issues in the recommended order.
3. Keep each pull request small and focused.
4. Do not change settlement/calculation business logic unless an issue explicitly requires it.

## Recommended implementation order

1. Create a reusable glass UI design system
2. Redesign app shell with glass sidebar and top bar
3. Define accessible glass surface recipes
4. Add an energy settlement dashboard
5. Improve settlement calculation and approval workflow UX
6. Upgrade tables for large settlement datasets
7. Make validation errors actionable
8. Improve Persian typography and RTL consistency
9. Add polished light and dark themes
10. Add restrained motion and interaction feedback
11. Meet WCAG AA across primary flows
12. Optimize frontend performance for data-heavy screens

## Global rules for AI agents

- Preserve existing functionality and APIs.
- Prefer the project’s existing frontend framework, styling system, and component conventions.
- Use design tokens instead of hard-coded colors, spacing, radii, shadows, and blur values.
- Support both Persian/RTL and English/LTR where applicable.
- Maintain WCAG AA contrast and keyboard accessibility.
- Add loading, empty, error, and permission-denied states to new UI.
- Avoid excessive backdrop blur; glassmorphism must not harm readability or performance.
- Include screenshots or short recordings in pull requests when UI changes are visible.

---

## 1. Create a reusable glass UI design system

**Labels:** `design-system`, `ui/ux`, `glassmorphism`, `frontend`

### Goal

Establish a consistent visual language before changing individual screens.

### Scope

- Add design tokens for:
  - Color
  - Surface and background
  - Blur
  - Border
  - Shadow
  - Radius
  - Spacing
  - Typography
  - Motion
- Create reusable components:
  - `GlassCard`
  - `GlassPanel`
  - `GlassButton`
  - `GlassInput`
  - `GlassSelect`
  - `GlassTable`
  - `GlassModal`
  - `GlassToast`
  - `GlassTabs`
  - `GlassSidebar`
- Support light and dark themes.
- Support RTL/Persian text.

### Acceptance criteria

- [ ] Tokens are defined in a central theme/configuration file.
- [ ] Components use tokens rather than hard-coded styles.
- [ ] Each component has hover, focus-visible, active, disabled, loading, and error states where relevant.
- [ ] Components work in RTL and LTR layouts.
- [ ] Documentation explains when to use each component.
- [ ] Existing screens do not regress.

### AI-agent prompt

```text
Audit the current frontend stack, identify the component library and styling approach, then create a token-based glass design system without breaking existing functionality. Prefer CSS variables or the project’s existing theme mechanism. Add component previews or Storybook stories only if the project already has that infrastructure.
```

---

## 2. Redesign app shell with glass sidebar and top bar

**Labels:** `ui/ux`, `frontend`, `glassmorphism`

### Goal

Make the application feel modern, organized, and easy to navigate.

### Requirements

- Responsive application shell.
- Fixed glass sidebar on desktop.
- Collapsible drawer/sidebar on mobile.
- Sticky glass top bar.
- Global search.
- Notifications.
- User menu.
- Light/dark theme toggle.
- Clear active-route indication.

### Acceptance criteria

- [ ] Sidebar collapses on smaller viewports.
- [ ] Top bar remains usable while scrolling.
- [ ] Active navigation item is visually and programmatically indicated.
- [ ] All navigation is reachable by keyboard.
- [ ] Layout works correctly in RTL.
- [ ] No business logic is changed.

### AI-agent prompt

```text
Refactor the app layout into a responsive shell with a glass sidebar, sticky top bar, and content area. Preserve existing routes and data behavior. Ensure navigation works with keyboard, screen readers, and RTL.
```

---

## 3. Define accessible glass surface recipes

**Labels:** `ui/ux`, `glassmorphism`, `accessibility`

### Goal

Avoid unreadable text, inconsistent blur, and inaccessible contrast.

### Surface variants

| Variant | Use case |
|---|---|
| `subtle` | Page background layers, quiet containers |
| `medium` | Cards, panels, forms |
| `elevated` | Modals, dropdowns, toasts, popovers |

### Requirements

- Use restrained blur and semi-transparent fills.
- Add a subtle 1px light border for definition.
- Guarantee WCAG AA contrast for text, icons, and interactive controls.
- Provide fallbacks when `backdrop-filter` is unavailable.
- Respect `prefers-reduced-motion`.
- Do not reduce readability of tables, charts, or long forms.

### Acceptance criteria

- [ ] `GlassSurface` component exists with `subtle`, `medium`, and `elevated` variants.
- [ ] Contrast passes WCAG AA in light and dark themes.
- [ ] A no-backdrop-filter fallback is implemented.
- [ ] Focus states are visible on glass surfaces.
- [ ] Long text and data-heavy content remain readable.

### AI-agent prompt

```text
Create a GlassSurface primitive with subtle, medium, and elevated variants. Include hover, focus-visible, disabled, loading, and error states. Add reduced-motion and no-backdrop-filter fallbacks.
```

---

## 4. Add an energy settlement dashboard

**Labels:** `feature`, `ui/ux`, `frontend`

### Goal

Give users an immediate view of settlement status and key operational metrics.

### Dashboard content

- KPI cards:
  - Total energy
  - Pending settlements
  - Completed settlements
  - Exceptions
  - Financial totals
- Charts:
  - Energy usage trend
  - Settlement trend
  - Exception distribution
- Filters:
  - Date range
  - Region
  - Contract
  - Settlement period

### Acceptance criteria

- [ ] KPI cards are clickable and navigate to filtered detail views.
- [ ] Charts have accessible labels and tooltips.
- [ ] Filters update the dashboard without a full-page reload where practical.
- [ ] Loading skeletons are shown during data fetches.
- [ ] Empty, error, and no-permission states are implemented.
- [ ] Numbers and dates use appropriate localization.

### AI-agent prompt

```text
Add a dashboard page using existing data sources where available. If backend endpoints do not exist, create clearly typed mock services and mark them with TODOs. Use glass cards and charts consistent with the design system.
```

---

## 5. Improve settlement calculation and approval workflow UX

**Labels:** `feature`, `ux`, `frontend`

### Goal

Make complex energy settlement calculations understandable, reviewable, and auditable.

### Workflow stages

1. Input data
2. Validation
3. Calculation
4. Review
5. Approval/export

### Requirements

- Show current stage, status, responsible party, timestamps, and errors.
- Add side-by-side comparison of input values and calculated results.
- Allow users to inspect individual calculation lines.
- Add tooltips or explanations for formulas, tariffs, losses, adjustments, and exceptions.
- Provide an audit trail for changes and approvals.
- Preserve all existing calculation behavior.

### Acceptance criteria

- [ ] Users can see where a settlement is in the workflow.
- [ ] Users can identify why a settlement failed validation or calculation.
- [ ] Users can inspect calculation inputs and outputs.
- [ ] Approval and changes are traceable.
- [ ] Existing settlement results are unchanged.

### AI-agent prompt

```text
Map the existing settlement flow, then redesign it as a guided workflow with clear states and traceability. Preserve all existing calculation behavior. Add tests for state transitions where test infrastructure exists.
```

---

## 6. Upgrade tables for large settlement datasets

**Labels:** `ui/ux`, `performance`, `frontend`

### Goal

Make dense energy data readable, fast, and actionable.

### Requirements

- Sticky headers.
- Column sorting.
- Column filtering.
- Pagination or virtualization for large datasets.
- CSV and Excel export.
- Numeric alignment and localized number/date formatting.
- Row selection and bulk actions where appropriate.
- Loading skeletons.
- Mobile-friendly behavior through responsive columns or a detail drawer.

### Acceptance criteria

- [ ] A reusable data-table component exists.
- [ ] Large datasets remain responsive.
- [ ] Export does not block the UI.
- [ ] Persian and English number/date formats are handled correctly.
- [ ] Table actions are keyboard accessible.
- [ ] Empty and error states are implemented.

### AI-agent prompt

```text
Audit current tables and implement a reusable high-performance data table. Use virtualization only if the dataset or existing dependencies justify it. Ensure export and filtering do not block the UI.
```

---

## 7. Make validation errors actionable

**Labels:** `ux`, `frontend`, `accessibility`

### Goal

Help users identify and fix data problems quickly.

### Requirements

- Inline field-level errors.
- Summary of validation failures at the top of long forms.
- Links from summary items to the relevant fields.
- Distinct handling for:
  - Validation errors
  - Calculation warnings
  - Permission errors
  - System/API failures
- Preserve user input after an error.
- Announce errors to assistive technology.

### Acceptance criteria

- [ ] A shared error-message catalog exists.
- [ ] Error messages are specific and actionable.
- [ ] Users are not scrolled away from the field they need to fix.
- [ ] Form state is preserved after failed submission.
- [ ] Errors are announced accessibly.
- [ ] Persian and English messages are available.

### AI-agent prompt

```text
Standardize form and API error handling. Create a shared error-message catalog and ensure all validation failures are visible, specific, and recoverable.
```

---

## 8. Improve Persian typography and RTL consistency

**Labels:** `i18n`, `ui/ux`, `accessibility`

### Goal

Make the Persian-first experience feel native and polished.

### Requirements

- Use a high-quality Persian font with sensible fallbacks.
- Set correct `dir`, alignment, punctuation, numerals, and mixed Persian/English handling.
- Test forms, tables, charts, modals, toasts, and breadcrumbs in RTL.
- Avoid mirroring direction-sensitive icons.
- Prevent clipping or overflow with longer Persian labels.

### Acceptance criteria

- [ ] All primary screens render correctly in RTL.
- [ ] Mixed Persian/English content is readable.
- [ ] Icons with directional meaning are not incorrectly mirrored.
- [ ] No major text overflow or clipping.
- [ ] Typography hierarchy is consistent.

### AI-agent prompt

```text
Audit every screen for RTL and Persian typography issues. Fix layout mirroring, icon direction, number formatting, and overflow. Add visual regression checks if the project has a testing setup.
```

---

## 9. Add polished light and dark themes

**Labels:** `ui/ux`, `glassmorphism`, `frontend`

### Goal

Provide a premium dark experience without losing readability.

### Requirements

- Theme toggle persisted in user preferences.
- Default to the operating-system preference.
- Use tokens rather than hard-coded colors.
- Tune glass opacity, blur, borders, and shadows separately per theme.
- Ensure charts, tables, badges, and status indicators remain legible.

### Acceptance criteria

- [ ] Users can switch between light and dark themes.
- [ ] Theme preference persists across sessions.
- [ ] All major screens are verified in both themes.
- [ ] Hard-coded colors are replaced with tokens.
- [ ] Glass surfaces remain readable in dark mode.

### AI-agent prompt

```text
Implement theme tokens and a persisted light/dark toggle. Refactor hard-coded colors into tokens. Verify all major screens in both themes.
```

---

## 10. Add restrained motion and interaction feedback

**Labels:** `ui/ux`, `glassmorphism`, `accessibility`

### Goal

Make the interface feel responsive without distracting users.

### Requirements

- Subtle transitions for page changes, drawers, modals, toasts, and hover states.
- UI feedback animations should generally be 200–300ms or less.
- Loading skeletons.
- Success and error toasts.
- Optimistic updates only where safe.
- Respect `prefers-reduced-motion`.

### Acceptance criteria

- [ ] Motion tokens are centralized.
- [ ] Interactive components have consistent transitions.
- [ ] Reduced-motion users receive a non-animated equivalent.
- [ ] Animations do not delay comprehension of critical data.
- [ ] No excessive or decorative animation is added.

### AI-agent prompt

```text
Add a motion token set and apply consistent transitions to interactive components. Ensure reduced-motion users get a non-animated equivalent.
```

---

## 11. Meet WCAG AA across primary flows

**Labels:** `accessibility`, `ui/ux`

### Goal

Ensure the redesigned interface is usable by everyone.

### Requirements

- Visible focus rings on all interactive elements.
- Keyboard-only operation for navigation, tables, forms, modals, and menus.
- Semantic HTML, landmarks, labels, and ARIA only where necessary.
- WCAG AA contrast, including text over glass surfaces.
- Screen-reader testing for the main settlement workflow.

### Acceptance criteria

- [ ] All interactive controls are keyboard accessible.
- [ ] Focus is visible and logically managed.
- [ ] Modals trap focus appropriately and restore focus on close.
- [ ] Color is not the only means of conveying status.
- [ ] Primary flows pass WCAG AA checks.

### AI-agent prompt

```text
Run an accessibility review of primary pages and fix issues without changing backend behavior. Prioritize keyboard navigation, focus management, contrast, and semantic structure.
```

---

## 12. Optimize frontend performance for data-heavy screens

**Labels:** `performance`, `frontend`

### Goal

Keep the glass UI fast on ordinary hardware.

### Requirements

- Avoid excessive nested backdrop filters and large blur radii.
- Lazy-load routes, charts, and heavy components.
- Memoize expensive table calculations where appropriate.
- Add skeleton loaders and avoid layout shift.
- Measure Core Web Vitals before and after changes.

### Acceptance criteria

- [ ] Heavy routes and components are code-split or lazy-loaded where appropriate.
- [ ] Glass effects do not cause severe scroll or interaction jank.
- [ ] Layout shift is minimized.
- [ ] Before/after performance metrics are documented.
- [ ] No functional regressions are introduced.

### AI-agent prompt

```text
Profile the heaviest pages, identify render and bundle bottlenecks, then optimize without changing functionality. Document before/after metrics in the pull request.
```
