---
phase: 4
slug: dashboard-real-time-kanban-board
status: draft
nyquist_compliant: true
wave_0_complete: false
created: 2026-06-20
---

# Phase 4 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | vitest |
| **Config file** | apps/web/vitest.config.ts |
| **Quick run command** | npx vitest run apps/web |
| **Full suite command** | npm run test |
| **Estimated runtime** | ~2 seconds |

---

## Sampling Rate

- **After every task commit:** Run `npx vitest run apps/web`
- **After every plan wave:** Run `npm run test`
- **Before `/gsd-verify-work`:** Full suite must be green
- **Max feedback latency:** 5 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 04-01-01 | 01 | 1 | REQ-RT-001 | unit | `npx vitest run apps/web` | ❌ W0 | ⬜ pending |
| 04-02-01 | 02 | 1 | REQ-UI-001 | unit | `npx vitest run apps/web` | ❌ W0 | ⬜ pending |
| 04-03-01 | 03 | 1 | REQ-UI-002, REQ-UI-003 | unit | `npx vitest run apps/web` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `apps/web/vitest.config.ts` — vitest configuration for Next.js environment
- [ ] `apps/web/src/app/(root)/org/[orgId]/dashboard/__tests__/dashboard-helpers.test.ts` — test suites for maps URL formatting, connection state classes, and status transitions

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Real-time Kanban board updates | REQ-UI-001, REQ-RT-001 | Requires active Supabase Realtime channel and database inserts. | 1. Open dashboard in browser.<br>2. Manually insert an order via Twilio mock webhook or Supabase SQL editor.<br>3. Verify card appears in "Pending" column within 2 seconds without page refresh. |
| Reconnection Badge State | REQ-RT-001 | Requires turning off network interfaces. | 1. Disconnect network on dashboard tab.<br>2. Verify indicator changes from blinking green "Live" to orange "Offline/Reconnecting".<br>3. Reconnect network and verify it returns to green. |
| Detail Sheet & Maps Links | REQ-UI-002 | Requires UI interaction and external maps redirection. | 1. Click an active order card.<br>2. Verify slide-in panel displays order summary, status timeline, and "Open in Maps" links.<br>3. Click maps link and check new tab redirects to Google Maps with correct query params. |
| Driver Reassignment Dropdown | REQ-UI-003 | Requires interactive popover list and database mutation. | 1. Open order detail Sheet.<br>2. Click driver select dropdown.<br>3. Verify active drivers and their workload counts are shown.<br>4. Select different driver and verify DB status updates and active order counts sync. |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 5s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
