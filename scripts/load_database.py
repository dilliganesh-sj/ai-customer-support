import shutil
import subprocess
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]


def main() -> None:
    supabase_cli = shutil.which("supabase")
    if supabase_cli is None:
        raise SystemExit(
            "Supabase CLI was not found. Install it and link this project before loading the database."
        )

    subprocess.run(
        [supabase_cli, "db", "push"],
        cwd=PROJECT_ROOT,
        check=True,
    )


if __name__ == "__main__":
    main()
