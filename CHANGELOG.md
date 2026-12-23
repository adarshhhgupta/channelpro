# Changelog

## 24 December 2026

### New look: ledger paper and rubber stamps
- **Run one order yourself**, at the top of the homepage: order stock from the manufacturer, approve the shop's order, deliver it, collect the money and bank it. The vehicles move, a stamp lands at each step, and the stock and money figures follow the app's own rules. A second order shows a shop over its credit limit.
- **The road in 3D**: scrolling flies over a ledger page while the manufacturer, godown, retail shop and bank rise out of it, and the goods and the money travel between them. Drawn without a 3D library, so it adds about 5 KB.
- **See the same order as each person**: pick one of the eight logins, and what that person may not see is inked out. A test compares this with what the server really sends. One button then opens the demo as that person.
- **The whole homepage moves in 3D**: the steps open like a leaflet, the comparison folds down row by row, the two lists open like a book, the plans open like doors, and answers unfold. Buttons have height: they pop up when reached and go down when pressed. Scrolling back folds everything again.
- **Stamps inside the app** when an order is approved, sent or delivered, a payment is received or banked, a purchase order moves on, or somebody checks in.
- A demo login now stays in its own tab, so looking around never signs anybody out of their own workspace.
- Works on small phones, in dark mode, with a keyboard, and with animations turned off. The homepage is 85 KB, and scrolling no longer re-renders the page.

### The dashboard is a yard you can work in
- **Your business, live in 3D**: trucks wait at the gate, the racks are as full as the stock really is, waiting orders lie on the desk, and approved ones stand at the loading bay. The four cards on top are keys that fly the camera there.
- **Work right in the picture**: check in a truck and its boxes jump onto the rack; press the rubber stamp, or pull a slip to the right, to approve it; drag a crate onto a van and it drives to the shop; choose a rack and slide to order more.
- **Start the day** plays a working day with the sample data: ten orders come in one by one, trucks arrive and drivers deliver. With real data the same buttons send the real requests, and there is no sample day.
- A new order goes under the pile, so the slip you are reading never changes while you decide.
- The sample data is now a morning in progress, so no screen is empty. What the shops owe agrees on every screen.
- Fixed: code instead of arrows on the returns page, "Request exception" offered twice, bouncing messages over the Assistant button, and a top bar that overlapped itself on phones.
- 24 new tests, one of which plays random days and checks that the picture always ends up showing what the data says.

### Faster
- **Saving takes about half a second of server time instead of 4 to 17 seconds.** The server and database are far apart, and each save made up to 47 trips between them; now it makes 2.
- **The server starts in about 3 seconds of its own time instead of 15**, and the homepage wakes it as soon as it opens.
- **The homepage downloads 73 KB instead of 384 KB.** The rest loads while people read.
- Tabs left open no longer download everything every 25 seconds when nothing has changed.

(Measured under production-like limits: a tenth of a processor, 220 ms to the database.)

### Better first visit
- "Try the demo workspace" opens the list of demo people directly, without waiting for the server.
- A clear message while the server starts, and the chosen login goes through by itself.
- Coming back with a saved login no longer shows an error when the server was asleep.
- The demo is made fresh every day, with sales, deliveries and attendance for today.

### Reliability
- Two servers can save to the same workspace at once without losing or repeating anything.
- A daily check logs in to the live site and sends an email if something is broken. It also keeps the free database in use, so it is not paused.
- The backup now shows as skipped, not successful, until its two secrets are added.
- The backup's restore test would have failed on the live database, whose classic tables are empty. It now compares every row, and accepts the database address exactly as Render shows it.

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
