# Changelog

## 22 December 2026

93+ files changed, over 10,000 lines added. Checked by the automated tests and a crash test on every push.

### New for users
- **Forecast & reorder**: expected sales for the next four weeks, and purchase orders suggested from them.
- **Delivery routes**: plans short round trips for each van and sends stops, in order, to the delivery agent.
- **Risk alerts**: unusual orders, large write-offs, cash not deposited, and shops likely to pay late.
- **Ask a question**: answers about stock, dues, staff and policies, in English or Hinglish, without paid AI.
- **WhatsApp orders**: turns shop messages into orders. Paste a message, or connect a business number.
- **Online payments**: "Pay now" for shops through the distributor's own Razorpay account (needs connecting).
- **Change history**: who changed what and when, in a trail that shows tampering.
- **Map locations** for shops and godowns, which staff can save while standing at the shop.

### Reliability and security
- The server survives losing its database, traffic floods, bad input and failed calculations.
- Repeated taps and repeated payment notices are booked only once.
- Row security on every database table, security headers, rate limits, encrypted credentials.
- Broken versions are not put live: tests must pass and the new version must start healthy.
- Nightly encrypted backups with a restore test (needs two GitHub secrets).
- AI service locked to our own backend, with a daily limit on paid calls.

### Fixed
- The public website called `localhost`, so logins worked only on the developer's laptop.
- A short database outage signed everybody out.
- Login limits were shared by all visitors.
- Sign-up failed when the random workspace code was already taken.
- The owner's screen for 6,000 bills: 1,657 ms down to 46 ms.

How the algorithms work and how they were measured: [docs/engineering.md](docs/engineering.md).
