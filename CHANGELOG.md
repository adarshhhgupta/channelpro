# Changelog

## 24 December 2026

### Logging in that can be trusted
- **On your own computer, accounts stay.** Without a database the server used to keep them only in memory, so every restart forgot them. Now each account is a file in `backend/.data`, written before the answer is sent. On the live site accounts are in the cloud database, as before, and the server refuses to make one when it could not keep it.
- **One account in both places**: `npm run live` in `frontend` opens the site on your computer with the live server behind it. `npm run dev` stays a test copy. The browser keeps the two apart.
- **The login remembers people, not passwords.** Whoever has logged in on a device before is greeted by name and only types the password or PIN. Several people can share a phone.
- **A recovery code** at sign-up, and `/login/forgot` to choose a new password with it. Older accounts are reminded to make one.
- **You stay logged in for 90 days** from the last visit, or only until the tab is closed if you prefer that. A new password or PIN logs out all other devices. Settings has a card for all of it, and says where the data is kept.
- Email and phone numbers are understood however they are typed ("+91 98450 12345", capital letters, a space at the end), and "gmial.com" is asked about.
- Signing up twice with the same email and password opens the account instead of refusing. Ten wrong tries in a quarter of an hour are the limit.

### Login and free trial are two places
- **`/login`**: a truck at the closed gate of your godown at night, and your pass to it. When the password is right, the gate opens and the truck drives in.
- **`/free-trial`**: an empty page in the morning. Your own yard goes up on it while you fill in three short steps. Back goes one step back, and a reload keeps what was typed.
- Staff, shops and manufacturers get a link that fills in the code and the number, so only the PIN is left.

### A logo
- The road that builds the godown, in the header, the apps, the tab, the home screen icon and the picture that LinkedIn and WhatsApp show with a link. The files are in `docs/logo`.

### A new header
- On the main page it floats, shows which part is being read, and its lower edge is a road on which a van drives along with the reader. "Live demo" opens a menu with the four ways to look at it.
- In the app it has a **search for everything** (Ctrl K or `/`): shops, products, orders, bills, people, pages and tasks. "New" starts any task from any page, and the profile menu holds the rest.

### A bank in the yard
- Cash and cheques wait in boxes in front of it, one for everybody who still has money of the shops. Choose what goes, write down the number of the slip, and it is deposited. UPI payments fly straight in.

### Quick and smooth
- **What the owner does is on the screen at once**, instead of after the server's answer, which takes a second on the live site. If the server says no, the change is taken back and the reason is shown.
- One place melts into the next, and **Back returns to the same line of the page**, also after a reload.
- The fonts come from our own site and are 43 KB instead of about 190 KB, so the first text is there earlier. Files that were downloaded once are never asked for again, and the app opens without a connection.
- **The 3D pictures move smoothly on slow computers too.** While something moves they are drawn with thinner lines there, which takes half the time, and get all of them again when they stand still. On a test computer slowed down four times and without a graphics card, the yard went from about 24 to about 42 frames per second.
- **On phones, lists are cards**: orders, products, shops, purchase orders, bills and payments, with the buttons in reach and nothing to scroll sideways.

### The yard has a page of its own (earlier the same day)
- **A big picture to work in** at `/demo/yard` and `/app/yard`, in the menu under "3D yard". It fills the window, has a full-screen button, and can be moved and zoomed like a map. It fits every screen from a small phone to a large monitor; a phone on its side gives it the whole screen. The overview shows the yard too, and whatever is pressed there opens the page at that place.
- **A press takes exactly what is under it.** Before, many presses on a rack took the rack beside it, most of all on phones, and the gate, the platform and the ground did nothing. Now the ground leads to its place, and labels in the picture say how many things wait where.
- **Every task is finished right there.** All forms open in the yard. What can be done stays in sight at the bottom, and when a place is done, the button leads to the next task.
- **Several things with one press**: check in all trucks, order everything that runs low, approve all orders that are fine, mark a whole round as delivered. The owner can choose which slip or truck to look at first, and note a payment in the new place for shops.
- When the goods of an order lie in two godowns, the desk says so and moves them with one press. When a truck's load does not fit, the gate offers the godown where it does, or to make more room.
- "New order" at the top opens the form on every page, instead of only leading to the list of orders.
- **A double press does everything once, on every page.** Before, pressing "Save payment" twice while the server was slow booked two payments, and a form opened with a double press closed again at once.
- Fixed: messages that covered the buttons on phones, a page that scrolled by the height of the demo bar, a blurred picture on slow phones, and sample orders in the wrong order between 8 and 11 in the morning.

### One site, three places
- **`/` is the main page, `/demo` the live demo, `/app` a distributor's own account.** Every place and every page in it has an address of its own, so it can be shared, opened again and left with the Back button.
- **One live demo instead of two.** It is the real app with a sample company. It opens at once, without a login and without waiting for the server, and every visitor has a copy that nobody else sees. "See it as" shows it as any of the eleven people who work there, and "Start your own" leads to the sign-up. It survives a reload and works in two tabs, say as the owner beside the shop.
- **The 3D yard is in every account.** A new owner starts with an empty page and builds the yard: godown, manufacturers, products, stock, shops and team each have a plot on it, and rise when they are added. Before the first order it says what to do next.
- At the desk, an order above its limit or from a shop with overdue bills can be approved anyway or cancelled. At the loading bay, several crates go with one van.
- **Owners no longer end up in the sample company's data.** The button that led there by mistake is gone.
- Books, GST invoices, payment reminders, damage returns and clearance are not part of an account yet. The demo shows them under "Coming next".
- The old shared sample company is removed from the database, and its public login stops working (migration 0008; it held sample data only).
- Visitors of the demo can never cause a paid AI answer, even when paid AI is switched on.
- Fixed: a van that stayed in the picture after its driver had left, a van that flashed for a moment at the end of its drive, a product without a rack when an order was short of it, and a keyboard that lost its place after an action or a dialog. A test that plays random days through the real rules found the first three.

### New look: ledger paper and rubber stamps
- **Run one order yourself**, at the top of the homepage: order stock from the manufacturer, approve the shop's order, deliver it, collect the money and bank it. The vehicles move, a stamp lands at each step, and the stock and money figures follow the app's own rules. A second order shows a shop over its credit limit.
- **The road in 3D**: scrolling flies over a ledger page while the manufacturer, godown, retail shop and bank rise out of it, and the goods and the money travel between them. Drawn without a 3D library, so it adds about 5 KB.
- **See the same order as each person**: pick one of the eight logins, and what that person may not see is inked out. A test compares this with what the server really sends. One button then opens the demo as that person.
- **The whole homepage moves in 3D**: the steps open like a leaflet, the comparison folds down row by row, the two lists open like a book, the plans open like doors, and answers unfold. Buttons have height: they pop up when reached and go down when pressed. Scrolling back folds everything again.
- **Stamps inside the app** when an order is approved, sent or delivered, a payment is received or banked, a purchase order moves on, or somebody checks in.
- Works on small phones, in dark mode, with a keyboard, and with animations turned off. The homepage downloads 86 KB, and scrolling no longer re-renders the page.

### The dashboard is a yard you can work in
- **Your business, live in 3D**: trucks wait at the gate, the racks are as full as the stock really is, waiting orders lie on the desk, and approved ones stand at the loading bay. The four cards on top are keys that fly the camera there.
- **Work right in the picture**: check in a truck and its boxes jump onto the rack; press the rubber stamp, or pull a slip to the right, to approve it; drag a crate onto a van and it drives to the shop; choose a rack and slide to order more.
- **Start the day** plays a working day with the sample data: ten orders come in one by one, trucks arrive and drivers deliver. With real data the same buttons send the real requests, and there is no sample day.
- A new order goes under the pile, so the slip you are reading never changes while you decide.
- The sample data is now a morning in progress, so no screen is empty. What the shops owe agrees on every screen.
- Fixed: code instead of arrows on the returns page, "Request exception" offered twice, bouncing messages over the Assistant button, and a top bar that overlapped itself on phones.
- 24 new tests, one of which plays random days and checks that the picture always ends up showing what the data says.

### Simpler
- **Removed the second copy of 13 old screens** (dashboard, orders, deliveries, forecast and others) and the "live mode" behind them, which never worked on the live site. With the clean-up below, the project is about 6,000 lines smaller than this morning.
- **Removed** what nothing used or what only showed made-up figures: the scarce-allocation and profit & loss screens of the older demo (the workspace has the real profit & loss) with their server code, the old password login, three Python endpoints the server never called, an outdated schema file, an old homepage mockup, old screenshots and two unused components.
- The Python service no longer installs numpy, scikit-learn and requests, which it did not use.

### Faster
- **Saving takes about half a second of server time instead of 4 to 17 seconds.** The server and database are far apart, and each save made up to 47 trips between them; now it makes 2.
- **The server starts in about 3 seconds of its own time instead of 15**, and the homepage wakes it as soon as it opens.
- **The homepage downloads 73 KB instead of 384 KB.** The rest loads while people read.
- Tabs left open no longer download everything every 25 seconds when nothing has changed.

(Measured under production-like limits: a tenth of a processor, 220 ms to the database.)

### Better first visit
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
