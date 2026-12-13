from pathlib import Path

from services.file_generator import contained_path


class ProjectGenerator:
    def __init__(self, project_name: str):
        self.project_name = project_name
        self.root = contained_path(Path("generated_projects"), project_name)

    def create_structure(self) -> Path:
        for folder in (
            "frontend",
            "backend/routes",
            "backend/services",
            "backend/database",
            "docs",
        ):
            contained_path(self.root, folder).mkdir(parents=True, exist_ok=True)
        return self.root

    def write_file(self, relative_path: str, content: str) -> None:
        path = contained_path(self.root, relative_path)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content, encoding="utf-8")
