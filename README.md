# AI Customer Support Agent

An email support agent for a fictional shop, Harbor & Pine, that sells
inflatable paddle boards and shelving. It watches a Gmail inbox, works out what
each customer is asking, and either replies in the same thread or hands the
case to a human. An admin dashboard shows every email, ticket and knowledge
base entry.

## Features

- Reads new mail from a Gmail inbox and records each message once, so nothing is answered twice
- Classifies each email by product, problem and knowledge base section
- Applies business rules to decide the next step: reply, ask for more details, or escalate
- Writes replies from the matching knowledge base section, in the customer's language
- Sends the reply in the same Gmail thread and labels the original as processed
- Stores events, tickets and conversations in Postgres (Supabase)
- Admin dashboard with login: events, tickets with full conversations, and an editable knowledge base
- Evaluation suite of 18 golden emails that checks the chosen section and action
- Playground for running a single question through the pipeline without sending email
- Model-agnostic: the classifier and reply agent are configured as `provider:model` strings

## How it works

```
                         Gmail inbox -> poller -> events table (one row per email)
                                                            |
                                       classifier (product, problem, section)
                                                            |
                                     rules -> reply / ask for details / escalate
                                                            |
                               reply agent (tone + escalation rules + selected section)
                                                            |
                                  Gmail reply in thread + "ai-processed" label
                                                            |
                                  tickets and messages in Supabase -> dashboard
```

1. **Poller.** Checks Gmail for messages without the `ai-processed` label and records each one in an `events` table with a unique Gmail message ID.
2. **Classifier.** A Pydantic AI agent extracts the product, the problem and which knowledge base section applies.
3. **Rules.** Plain Python (`app/ai/rules.py`) turns the classification into a next step. Business decisions such as escalating a missing part stay in code.
4. **Reply agent.** Writes the answer using the shared tone and escalation guidelines plus only the selected knowledge base section.
5. **Delivery.** The reply is sent in the same thread and the event is marked processed. Cases that need a person are escalated with a proposed action.

## Tech stack

Python 3.13 · uv · FastAPI · Pydantic AI · pydantic-evals · Supabase (Postgres, psycopg) · Gmail API · React · Vite · Tailwind CSS · shadcn/ui · Docker · GitHub Actions

## Getting started

Requirements: Python 3.13, [uv](https://docs.astral.sh/uv/), Node.js (for the dashboard), a Supabase project, a Google Cloud project with the Gmail API and OAuth credentials, and an API key for a model provider (this project uses Groq).

```
uv sync
copy .env.example .env
```

On macOS or Linux use `cp` instead of `copy`. Fill in `.env` (see Configuration), then create the Gmail refresh token and check the connection:

```
uv run python -m scripts.get_refresh_token
uv run python -m scripts.gmail_check
```

### Database

The migration in `supabase/migrations` creates the tables. Link the Supabase CLI to your project, then load and seed the database:

```
supabase link --project-ref <your-project-ref>
uv run python -m scripts.load_database
uv run python -m scripts.seed_knowledge_base
```

The seed script reads the Markdown files in `knowledge_base`. Running it again replaces database edits, including edits made in the dashboard, with the file contents.

### Run the app

Use three terminals:

```
uv run python -m fastapi dev app/main.py
```
```
uv run watchfiles "uv run python -m app.poller" app .env
```
```
cd dashboard
npm install
npm run dev
```

Open the address Vite prints (usually `http://localhost:5173`) and log in with the dashboard username and password from `.env`. Run only one poller at a time, because two pollers on one inbox work against each other. Use a demo inbox.

## Configuration

| Variable | Purpose |
|---|---|
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN` | Gmail API access |
| `DATABASE_URL` | Supabase session pooler connection string |
| `GROQ_API_KEY` | API key for the model provider |
| `CLASSIFIER_MODEL`, `AGENT_MODEL` | `provider:model-name`, for example `groq:<model-name>` |
| `POLL_INTERVAL_SECONDS` | Seconds between checks when running the poller loop |
| `DASHBOARD_USERNAME`, `DASHBOARD_PASSWORD` | Dashboard login. Login is refused while the password is empty |

Switching to another provider means changing the two model strings and adding that provider's API key.

## Dashboard

The dashboard lives at `/dash`. Two implementations are served by FastAPI:

- **Python (default):** server-rendered Jinja pages under `dashboard/python_dash/`, styled by plain CSS at `dashboard/static/app.css` with no build step. When the `dashboard/python_dash` package is present, FastAPI mounts these routes automatically.
- **React:** the original build under `dashboard/`, mounted at the root for anything still linking there. To rebuild it, run `npm run build` in `dashboard/`.

Both are protected by login. The Python version uses an HTTP-only signed cookie scoped to `/dash/`; unauthenticated page requests redirect to `/dash/login`, while `/api/*` and fetch-style calls keep returning `401`.

- **Events:** every processed email with its status, attempts and errors, plus a button that checks the inbox immediately
- **Tickets:** each conversation with the proposed action for escalated cases
- **Knowledge base:** edit entries, and the agent uses the new text on the next email

To serve the built dashboard from FastAPI, run `npm run build` in `dashboard/` and start the API.

![Dashboard Screenshot](dashboard/data.png)

## Evaluation

```
uv run python -m evals.run_evals
uv run python -m evals.run_evals --case <name>
```

`evals/golden_emails.py` holds 18 test emails covering paddle boards, shelving, returns and warranty, shipping, and out-of-scope requests, including a German-language email, an angry refund demand and a prompt-injection attempt. Each case states the expected knowledge base section and action, and the runner checks both. Cases run one at a time with a short pause, and model calls use a 90-second timeout and retry once on a timeout or HTTP 429.

## Deployment

The poller can run on a schedule in GitHub Actions, so no server is needed. `.github/workflows/poll.yml` checks the inbox every `every 10 minutes` minutes and reads its configuration from GitHub Secrets. Each run is a fresh process, so the cron schedule sets the timing.

A `Dockerfile` and `docker-compose.yml` are also included. They package the API (with the built dashboard) and the poller as two services from one image, for any Linux server with Docker.

## Project structure

```
app/            poller, Gmail client, pipeline, database helpers, FastAPI routes
app/ai/         classifier, rules, decide, reply agent, schemas
dashboard/      React dashboard
knowledge_base/ Markdown source for the knowledge base
scripts/        Gmail token, database load, seed, Gmail check
supabase/       migrations
evals/          golden emails and eval runner
playground/     run the pipeline without sending email
```
