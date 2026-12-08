# Store specials

Store Manager → Specials creates category mix-and-match fixed-price bundles. Rules are disabled by default. Each category can have one enabled rule at a time; distinct categories can run concurrently. Start/end are optional and saved as UTC timestamps. Only complete groups of regular catalog units qualify; custom-configured jobs do not. The most expensive eligible units qualify first. Discounts are allocated proportionally in integer cents so that the charged total is exact and individual unit prices never increase. Repeated bundles are optional. Remaining units retain regular prices.

The public banner only advertises active rules with the banner option enabled. Checkout calculates current prices on the server, rejects a stale expected total, and passes the discounted line items to Stripe. Existing shipping thresholds use the pre-discount subtotal; no change to shipping policy. No existing catalog prices are rewritten. Specials persist in gitignored data/catalog/specials.json (atomic writes with rolling backups). Include it in the normal Proxmox backup.

Run node scripts/test-specials.mjs and npm run build before deployment. Test a real cart with one item, incomplete groups, a complete group, removal after qualifying, repeated groups, two categories, expired rules and Stripe test-mode checkout. Keep production disabled until verified.
