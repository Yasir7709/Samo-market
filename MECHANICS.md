# Village Marketplace — business rules

This is a normal marketplace app (not a game). These rules live in src/data/seed.ts (settings) and Admin can change the fees, limits, hold time and categories.

| Rule | Value | Source |
|---|---|---|
| Used items | cash only, paid directly to the seller; the app cannot refund cash sales | request |
| Fee after a used item sells | 3% | request |
| Ask to pay the balance from | SAR 10 | request |
| Reminders | after 3 and 7 days | request |
| New posts blocked after unpaid | 14 days | request |
| Unpaid fee added to the next store payment | yes, on its own line; never refunded | request |
| App balance (credit) used first | yes, can be turned off per order | request |
| Store fee per order or booking | 10% of the store total only; 0 when refunded | request |
| Free cancellation for bookings | until 2 hours before (store setting) | request |
| Orders | free cancellation until the store starts preparing | request |
| Refund choice | app balance (instant) or card (up to 14 days); card after 3 days without a choice | request |
| Unused shop products returnable | 7 days (not food or custom-made) | request |
| Store must accept a new order within | 15 minutes, else full refund | estimated |
| Hold time | 120 minutes | request |
| Minimum store order | SAR 30 (per store) | request |
| Booking time step | 15 minutes | estimated |
| Photos | 6 per post, 10 per product/service | request |
| Owner PIN (demo) | 1234 | request |
| Demo sign-in code | 123456 | request |
