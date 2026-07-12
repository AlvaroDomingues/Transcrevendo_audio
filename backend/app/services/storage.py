import shutil
from pathlib import Path
from typing import Protocol

from app.core.config import settings


class StorageService(Protocol):
    def path_for(self, stored_filename: str) -> Path: ...
    def delete(self, stored_filename: str) -> None: ...


class LocalStorageService:
    def __init__(self, root: Path | None = None) -> None:
        self.root = (root or settings.storage_path).resolve()
        self.root.mkdir(parents=True, exist_ok=True)

    def path_for(self, stored_filename: str) -> Path:
        candidate = (self.root / Path(stored_filename).name).resolve()
        if candidate.parent != self.root:
            raise ValueError("Caminho de armazenamento inválido")
        return candidate

    def delete(self, stored_filename: str) -> None:
        self.path_for(stored_filename).unlink(missing_ok=True)

    def delete_workdir(self, workdir: Path) -> None:
        resolved = workdir.resolve()
        if self.root not in resolved.parents:
            raise ValueError("Diretório temporário inválido")
        shutil.rmtree(resolved, ignore_errors=True)


storage = LocalStorageService()
