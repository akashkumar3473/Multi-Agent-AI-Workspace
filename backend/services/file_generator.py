from pathlib import Path

from services import ai_provider


def contained_path(root: Path, name: str) -> Path:
    """Resolve local generator paths, including symlinks, before writing."""
    base = root.resolve()
    relative = Path(name)
    path = (base / relative).resolve()
    if (
        relative.anchor
        or ".." in relative.parts
        or ":" in name
        or path == base
        or not path.is_relative_to(base)
    ):
        raise ValueError("Expected a path inside the generated project")
    return path


def generate_file(project_path: str, filename: str, prompt: str) -> str:
    path = contained_path(Path(project_path), filename)
    content = ai_provider.ask_ai(prompt)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding="utf-8")
    return str(path)
