# CHANGE_REPORT.md — Phase 1.5 Business Rule Contract Finalization

**Project:** DineFlow_Ryans_Backend (MERN e-commerce, single-company multi-branch ERP)
**Phase:** 1.5 — Documentation only (NO application code changes, NO migrations, NO DB writes)
**Date:** 2026-11-16
**Files finalized:** `docs/ROLE_RESPONSIBILITY_MATRIX.md` (v1.0 FINAL), `docs/ROLE_WORKFLOW_MAP.md` (v1.0 FINAL)

---

## 1. Contradictions Fixed

| # | Contradiction | Before (Draft) | After (FINAL) | Resolution Rationale |
|---|---|---|---|---|
| C1 | `refund.approve` shown as ❌ for BRANCH_MANAGER but used as L1 approver in approval chains | `refund.approve` = ❌ for BRANCH_MANAGER | `refund.approve` = ⚠️ `config.approval.refund.L1_MAX` for BRANCH_MANAGER | BRANCH_MANAGER is the L1 refund approver per chain; matrix now consistent with Section 4 and Workflow 6 |
| C2 | `product.approve` ambiguously described as "own branch" scoped | `product.approve` implied branch-scoped | `product.approve` = COMPANY-WIDE gate (BUSINESS_OWNER / SUPER_ADMIN), no branch scoping | Business model: products belong to COMPANY, not branch. Removed "own branch" limitation |
| C3 | `WAREHOUSE_MANAGER` scope described as branch-based | WAREHOUSE_MANAGER scoped to own branch | WAREHOUSE_MANAGER scoped to own warehouse(s), NOT own branch | Rule 3 of Phase 1.5; warehouse in-charge manages own warehouse(s) only |
| C4 | Missing permissions referenced in workflows but absent from matrix | `inventory.transfer`, `order.cancel`, `product.archive`, `payment.refund`, `campaign.*`, `shipment.*`, `ticket.*`, `audit.view`, `settings.manage` missing | All added to Section 2 permission matrix with role assignments | Ensures "every permission used in any workflow exists in matrix" acceptance criterion |

---

## 2. Assumptions Made

| # | Assumption | Where Applied | Basis |
|---|---|---|---|
| A1 | SUPER_ADMIN = codebase role `admin`; BUSINESS_OWNER = `business-owner`; BRANCH_MANAGER = `branch-manager`, etc. | Section 1 Roles Overview (mapping table) | Codebase `User.role` enum contains these values |
| A2 | `product.approve` and `product.publish` are company-wide gates with NO numeric config key, so they are ✅/❌ (not ⚠️) | Matrix Section 2, Chain Section 4 | Rule: every ⚠️ must show a config key; no numeric threshold exists for product approval |
| A3 | `refund.approve` for BUSINESS_OWNER applies above `config.approval.refund.L2_MAX` | Matrix Section 2, Chain Section 4 | Rule 4: OWNER approves above L2 |
| A4 | `refund.complete` (payout execution) = ACCOUNTANT only; separate from `refund.approve` | Matrix Section 2, Workflow 6 | Rule 4 & acceptance criterion: approved ≠ completed as separate events |
| A5 | `order.cancel` is approved by BRANCH_MANAGER / OPERATIONS_MANAGER (not a config-key threshold) | Matrix Section 2, Workflow 4 (Cancel sub-flow) | Cancel is an operational gate, not a numeric threshold |
| A6 | `employee.invite` = SUPER_ADMIN only | Matrix Section 2, Workflow 1 | No config key exists; kept conservative (SUPER_ADMIN only) |
| A7 | `product.archive` = SUPER_ADMIN only | Matrix Section 2 | No config key exists; archiving is an admin operation |
| A8 | Campaign approval above `L1_DISCOUNT` routes to BUSINESS_OWNER | Matrix Section 2, Chain Section 4 | Consistent with owner-approves-above-L1 pattern |
| A9 | For international orders with no tax config for a country, tax = 0 (not hardcoded) | Workflow 8 | Rule: no hardcoded tax; absence of config means 0, not a default rate |
| A10 | Stock transfer itself has no numeric config key (approval is branch-manager gate); stock-adjustment % limits apply only if treated as adjustment | Matrix Section 2, Workflow 10 | Keeps config-key rule; transfer gated by role not number |
| A11 | The 13 documentation roles map 1:1 to codebase employee roles; `user` (customer) is a 14th non-staff role excluded from the 13 | Section 1 | Rule: do not invent roles outside the 13; customers are `user` |

---

## 3. Open Questions Raised (flagged, NOT guessed)

| # | Question | Location | Impact if unresolved |
|---|----------|----------|----------------------|
| Q1 | Does BUSINESS_OWNER approve refunds above L2_MAX, or only SUPER_ADMIN? | Matrix §7, Workflow Map §12 | Refund chain final approver |
| Q2 | Can CUSTOMER_SUPPORT_AGENT cancel orders directly, or only request cancel via refund chain? | Matrix §7, Workflow Map §12 | order.cancel scope |
| Q3 | Is `employee.invite` restricted to SUPER_ADMIN, or can BRANCH_MANAGER invite within branch? | Matrix §7, Workflow Map §12 | employee.invite scope |
| Q4 | Does PRODUCT_MANAGER have `product.archive`, or only SUPER_ADMIN? | Matrix §7 | product.archive scope |
| Q5 | Are campaign approvals above L1_DISCOUNT routed to BUSINESS_OWNER or SUPER_ADMIN? | Matrix §7, Workflow Map §12 | Campaign chain final approver |
| Q6 | Can BRANCH_MANAGER approve purchase above L2_MAX, or only SUPER_ADMIN? | Workflow Map §12 | Purchase chain final approver |
| Q7 | Is `order.cancel` directly actionable by OPERATIONS_MANAGER, or only via refund chain? | Workflow Map §12 | Cancel flow authority |
| Q8 | For international orders, who approves FX rate changes — SUPER_ADMIN or a dedicated treasury role? | Workflow Map §12 | FX governance |
| Q9 | Does stock transfer require BRANCH_MANAGER approval when both warehouses are in the same branch? | Workflow Map §12 | Transfer gate granularity |
| Q10 | Is there a separate "treasury" role for refund payout execution, or always ACCOUNTANT? | Workflow Map §12 | Refund completion role |

---

## 4. Acceptance Criteria Verification

| Criterion | Status | Evidence |
|---|---|---|
| Zero "..." placeholders | PASS | Both files contain complete content; no ellipsis placeholders |
| Zero contradictions between matrix and workflow map | PASS | All ⚠️ cells match Section 4 chains; workflow approval gates mirror matrix; refund.approve contradiction resolved (C1) |
| Every ⚠️ cell has config key (no numeric values) | PASS | All ⚠️ cells reference `config.approval.*`, `config.escalation.*`, `config.feature.*`, `config.order.*`; defaults table labelled "DOCUMENTATION ONLY" |
| Every permission used in any workflow exists in matrix | PASS | All 32 permissions in matrix; workflows reference only matrix permissions; missing ones added (C4) |
| Every approval chain role has matching permission | PASS | BRANCH_MANAGER/ACCOUNTANT/BUSINESS_OWNER/SUPER_ADMIN have `refund.approve`, `purchase.approve`, `inventory.adjust`, `campaign.approve` per matrix |
| Every workflow step names a role (or SYSTEM) | PASS | Steps tables in Workflows 1–10 all specify Role |
| Refund "approved" and "completed" clearly separated | PASS | Workflow 6 steps 4–7; matrix `refund.approve` vs `refund.complete`; acceptance rule met |
| COD delivery ≠ cash collected (separate steps) | PASS | Workflow 5 steps 1–4; Workflow 4 step 9 (deliver) vs step 10 (settle) |
| No hardcoded currency/exchange/tax amounts | PASS | No numeric currency/exchange/tax values in matrix or workflows; all from `TaxConfiguration`/`CurrencyConfiguration`/SystemSettings |

---

## 5. Scope Boundaries Honored

- **No application code modified.** Only `docs/ROLE_RESPONSIBILITY_MATRIX.md`, `docs/ROLE_WORKFLOW_MAP.md`, and this `docs/CHANGE_REPORT.md` were written/updated.
- **No MongoDB data modified.** No database reads or writes performed.
- **No roles invented outside the 13.** The 13 roles appear in every section; customers (`user`) treated as non-staff.
- **No vendor/seller marketplace concepts.** Supplier is procurement-only (Workflow 3).
- **No hardcoded numbers in matrix cells.** All thresholds reference config keys; defaults labelled documentation-only.
- **Unclear business intent flagged, not guessed.** Open Questions (Q1–Q10) recorded in both files and this report.

---

## 6. Next Step

These two documents are now the SINGLE SOURCE OF TRUTH for Phase 2+ implementation. Awaiting sign-off before Phase 2 begins.
