# Troubleshooting

For running ChannelPro on your own computer.

| What you see | Why, and what to do |
| :--- | :--- |
| The website opens, but logging in cannot reach the server | The backend is not running. Start it with `npm run dev` in `backend`, then open http://localhost:5000/api/health |
| The backend runs on another port | Put its address in `frontend/.env` as `VITE_API_URL` and restart the frontend |
| An account from the live website does not work | `npm run dev` uses a separate test copy. `npm run live` in `frontend` uses the live accounts, and what you do there is real |
| Accounts are gone after setting `DATABASE_URL` | Without a database they are files in `backend/.data`. They are not copied into the database |
| `JWT_SECRET must be configured in production` | Set `JWT_SECRET` to a long random value |
| Everybody is logged out | `JWT_SECRET` was changed |
| Razorpay or WhatsApp has to be connected again | `CREDENTIALS_KEY` was changed, or `JWT_SECRET` if the first is not set |
| `docker compose up` says a port is in use | It needs 3000, 5000, 5432 and 8000. Stop the program that uses the port |
| CI fails at "Check both copies of the workspace rules" | A file that exists twice was changed in one place. See [CONTRIBUTING.md](../CONTRIBUTING.md#files-that-exist-twice) |

All settings are explained in [`backend/.env.example`](../backend/.env.example).

Still stuck? Open an [issue](https://github.com/adarshhhgupta/channelpro/issues), without passwords, PINs or keys in it.
