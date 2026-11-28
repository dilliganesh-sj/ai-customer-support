from pathlib import Path

from app import db

PROJECT_ROOT = Path(__file__).resolve().parents[1]
KNOWLEDGE_BASE_DIR = PROJECT_ROOT / "knowledge_base"


def parse(path: Path) -> list[tuple[str, str, str]]:
    """Split a section file into (section, title, content) rows, one per ## heading."""
    entries = []
    for block in path.read_text(encoding="utf-8").split("\n## ")[1:]:
        title, separator, content = block.partition("\n")
        if not separator or not title.strip() or not content.strip():
            raise ValueError(f"Invalid knowledge-base entry in {path}")
        entries.append((path.stem, title.strip(), content.strip()))
    if not entries:
        raise ValueError(f"No knowledge-base entries found in {path}")
    return entries


def main() -> None:
    paths = sorted(KNOWLEDGE_BASE_DIR.glob("*.md"))
    if not paths:
        raise FileNotFoundError(f"No Markdown files found in {KNOWLEDGE_BASE_DIR}")

    with db.connect() as conn:
        for path in paths:
            rows = parse(path)
            for section, title, content in rows:
                conn.execute(
                    """
                    insert into knowledge_base (section, title, content) values (%s, %s, %s)
                    on conflict (section, title) do update
                      set content = excluded.content, updated_at = now()
                    """,
                    (section, title, content),
                )
            print(f"{path.stem}: {len(rows)} entries")


if __name__ == "__main__":
    main()
