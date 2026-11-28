# AI Customer Support

## Database setup

The Supabase migration in `supabase/migrations` creates the application tables.
Link the Supabase CLI to your project if it is not linked already:

```powershell
supabase link --project-ref <your-project-ref>
```

Set the application's required environment variables, including `DATABASE_URL`,
then apply the migrations and seed the knowledge base from the project root:

```powershell
uv run python -m scripts.load_database
uv run python -m scripts.seed_knowledge_base
```

The seed script reads the Markdown files in `knowledge_base`. It can be run
again to update existing entries; doing so replaces database edits with the
contents of those files.

## AI pipeline playground

Edit `QUESTION` in `playground/run_pipeline.py` and run its `# %%` cells in
VS Code's Python Interactive window using the project's `.venv` interpreter,
or run the whole file with
`uv run python playground/run_pipeline.py`. The playground calls the classifier
and support agent, then prints the classification, agent reply (if reached),
and final decision. It does not send email.

The support agent reads the knowledge base from the database, so the database
must be configured and seeded as described above. Set `GOOGLE_API_KEY` in
`.env`; the AI calls may incur API charges.

## Golden evals

Run `uv run python -m evals.run_evals` to evaluate the golden email cases.
Cases run sequentially with a five-second pause between them. Model requests
use a 90-second timeout and retry once on a timeout or HTTP 429. The report
includes provider-reported input token counts for the classifier and reply
agent. The reply agent receives the shared tone and escalation sections plus
only the knowledge base section selected by the classifier.
To rerun only selected cases, pass `--case <name>`; it can be repeated.