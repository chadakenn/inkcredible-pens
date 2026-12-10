# Shippo v0.5.0 sandbox foundation

This draft introduces a test-only adapter with mocked tests for shipment rates and explicit test label creation. It is not mounted in the production server and does not access real orders, create customer emails, store tracking or purchase live postage.

- Use the existing Shippo account only after the owner confirms it.
- Generate a TEST token in Shippo's API token settings. Store it on the server only as INKCREDIBLE_SHIPPO_TEST_TOKEN; never put it in Android, Git, chat, or logs.
- Confirm account/carrier test mode. No separate paid tracking or address validation API.
- Sandbox requests use sample public business addresses and an example 8 x 6 x 2 in, 8 oz parcel. Test labels must not be mailed.
- Test the actual API against a test key before wiring the Android order screen.
- Future stages: admin-only quote flow bound to a paid shipping order; explicit review of carrier, service and cost; durable purchase intent and duplicate-purchase reconciliation; private label storage and reprinting; separate confirmation of shipment and customer email. Enable live mode only after approval of pricing, privacy and test results.
- Shipping label format defaults to 4 x 6 PDF for the initial sandbox. Letter-size support and printer compatibility still need testing.

References: https://support.goshippo.com/hc/en-us/articles/360026412791-Managing-Your-API-Tokens-in-Shippo
https://support.goshippo.com/hc/en-us/articles/4404415886491-Get-started-with-the-Shippo-API
https://goshippo.com/pricing/api

### Authenticated sandbox HTTP API

Disabled by default. Set `INKCREDIBLE_SHIPPO_SANDBOX_ENABLED=1` and provide `INKCREDIBLE_SHIPPO_TEST_TOKEN` in the server service environment only. Do not commit either credential or real customer data. `GET /api/admin/shippo-sandbox` reports availability. POST `/quote` with `{parcel:{length,width,height,weight}}` (inches/ounces), then POST `/label` with the returned `quoteId` and selected `rateId`. Quotes expire after ten minutes, are scoped to the signed-in admin, and are consumed before the label request. Sandbox addresses only; no order writes, customer messages or real postage. Restart clears outstanding quotes. This is not a production purchase ledger.
