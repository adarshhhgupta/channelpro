# Glossary

Words of the trade and of the code, for anybody new to either.

## The trade

| Word | Meaning |
| :--- | :--- |
| Distributor | Buys from manufacturers and supplies many small shops. The customer of ChannelPro |
| Retailer | A shop the distributor supplies |
| Godown | Warehouse. Called `warehouse` in the code |
| Credit limit | The most a shop may owe at one time |
| Purchase order (PO) | The distributor's order to a manufacturer |
| Deposit | Cash and cheques collected by staff, taken to the bank |
| GSTIN | A business's registration number for GST, the Indian goods and services tax |
| UPI | Instant bank payments by phone in India |
| Lakh, crore | 1,00,000 and 1,00,00,000. Amounts are written with Indian digit grouping |

## The code

| Word | Meaning |
| :--- | :--- |
| Tenant, workspace | One distributor with all its data, kept apart from every other |
| Workspace code | Staff, shops and manufacturers type it with phone and PIN to log in |
| Role | `owner`, `staff`, `retailer` or `manufacturer` |
| Staff category | `labour`, `delivery`, `sales`, `collection`, `banking` or `supervisor` |
| Paise | 100 paise are one rupee. Money is stored as whole paise, so nothing is lost to rounding |
| Yard | The 3D view of the business on the owner's first page |
| Idempotency key | Marks a request, so that sending it twice does the work once |
| Outbox | Messages saved together with the change that caused them, and sent afterwards |
| First version | The older routes and tables that no page uses any more |

## Statuses

| Record | Statuses |
| :--- | :--- |
| Order | `placed`, `approved`, `out_for_delivery`, `delivered`, `cancelled` |
| Purchase order | `sent`, `accepted`, `dispatched`, `received`, `cancelled` |
| Payment | `with_staff`, `deposited` |
| Task | `todo`, `in_progress`, `done` |
