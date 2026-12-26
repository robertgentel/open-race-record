"""Bundle the repository's published schemas in a locally installed wheel."""

from pathlib import Path

from setuptools import setup
from setuptools.command.build_py import build_py


class BuildReader(build_py):
    def run(self) -> None:
        super().run()
        schema = Path(__file__).resolve().parents[1] / "schema"
        dest = Path(self.build_lib) / "orr" / "schema"
        dest.mkdir(parents=True, exist_ok=True)
        for file in [
            *(schema / "0.14").glob("*.json"),
            schema / "checks.json",
            schema / "legacy-fields.json",
        ]:
            self.copy_file(str(file), str(dest / file.name))


setup(cmdclass={"build_py": BuildReader})
