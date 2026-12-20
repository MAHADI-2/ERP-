# Demo Guide

## Sign-in and navigation

- Use an employee account at `/staff/login` to demonstrate the ERP workspace; each role sees only its assigned menu and scoped data.
- Start the walkthrough at `/staff/dashboard`, then open a module from the workspace menu.
- Customer journeys start at `/` and use `/login`; customer accounts cannot access staff pages.
- Old `/admin` bookmarks redirect into the matching `/staff` route.

## Demo data

No demo accounts or demo records are created by this guide. Use a dedicated test environment and approved test accounts; do not use production credentials or seed production data.

## Metric consistency walkthrough

- Sign in with an employee account that has `finance.view`, choose a date range and warehouse, then compare the summary on Finance, Dashboard, Reports, and the Orders list using the same filters.
- Confirm collected payments and pending COD are based on verified collection records and eligible delivered COD orders; record a test refund through the normal workflow before comparing refund totals.
- Open Inventory and Finance inventory valuation to compare the current stock-at-cost value; this is a current snapshot, not a date-range metric.
- Use an order with a missing item cost snapshot to demonstrate the Finance cost warning; profit should be unavailable rather than displayed as zero.

## Barcode label walkthrough

- Sign in as a staff account with `inventory.view`, open **Barcode Labels**, scan or type an existing product/variant barcode or SKU, and add multiple items for a bulk print.
- Print once with the A4 layout and again with the 40×25 mm option; the local Code 128 and QR graphics require no external image service.
- Try an unknown code to demonstrate the product-create link with the barcode prefilled, then open Inventory and scan a known code to filter that product within the employee's warehouse scope.
- On Warranty Claims, scan a serial number and press Enter to search the existing serial-number lookup.
- To demonstrate GRN receiving, open Goods Receiving, choose New GRN, select a receivable purchase order, scan one of its product/variant codes repeatedly for the received quantity, and submit.
- To demonstrate picking, open Pick List, select an instruction, and scan one unit repeatedly until Picked. Open Pack and scan again; packing cannot begin until all ordered units are picked.
