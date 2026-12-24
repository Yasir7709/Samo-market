# Samorai — numbers that shape how the app works

This is a normal marketplace app (not a game); these are its business rules. They live in src/data/seed.ts (settings) and Admin can change them.

| Rule | Value | Source |
|---|---|---|
| Used items | cash only between buyer and seller | request |
| Fee the seller owes after a used item sells | 3% of the sale price | request |
| Ask for payment when the balance reaches | SAR 10 | request |
| Reminders after the balance is due | 3 and 7 days | request |
| New posts blocked after unpaid for | 14 days | request |
| Seller can edit a sold price for | 7 days | request |
| Buyer has to confirm the price within | 3 days (then the seller's price is kept) | request |
| Store fee per order or booking (paid in the app) | 10% | request |
| Store listing | free | request |
| Hold time | 120 minutes, live countdown | request |
| Minimum store order | SAR 30 | request |
| Undo after "Didn't sell, remove post" | 5 seconds | request |
| Demo sign-in code | 123456 | request |
| Photos per post | up to 6 | request |
| In-app alert time | 3 s (Undo alert 5 s) | request |
| Booking slot step | 30 minutes | estimated |
