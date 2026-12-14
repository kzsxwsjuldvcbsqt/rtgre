import fcntl
import os
import re
import shutil
import sys
import tempfile
from contextlib import contextmanager
from pathlib import Path

from .config import build_ade_url, load_config
from .corrections import apply_corrections
from .fetcher import CalendarUnavailable, fetch_calendar
from .matcher import build_matching_matrix, reconcile_shared_groups
from .parser import parse_calendar
from .renderer import render_site
from .restaurant import fetch_menu
from .sitecheck import validate_site
from .stylesheets import bundle_stylesheet

GENERATED_MARKER = ".schedule-generated"
# Dossier où publier le site, s'il doit être séparé du code (conteneur en lecture seule).
OUTPUT_ROOT_VARIABLE = "SCHEDULE_OUTPUT_ROOT"
PUBLISHED_DIRECTORY_MODE = 0o755


def output_path(value: str, project_root: Path) -> Path:
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]*", value) or value in {
        "config",
        "src",
        "static",
        "templates",
        "tests",
    }:
        raise ValueError("Unsafe output directory")
    path = project_root / value
    if path.is_symlink() or (path.exists() and not path.is_dir()):
        raise ValueError("Unsafe output directory")
    if path.exists() and value != "dist" and not (path / GENERATED_MARKER).is_file():
        raise ValueError("Refusing to replace an unmanaged directory")
    return path


def output_root(project_root: Path) -> Path:
    value = os.environ.get(OUTPUT_ROOT_VARIABLE)
    if not value:
        return project_root
    path = Path(value)
    if not path.is_absolute() or path.is_symlink() or not path.is_dir():
        raise ValueError(f"{OUTPUT_ROOT_VARIABLE} must be an existing absolute directory")
    return path.resolve()


def source_path(value: str, project_root: Path) -> Path:
    path = (project_root / value).resolve()
    if not path.is_relative_to(project_root.resolve()) or not path.is_dir():
        raise ValueError("Invalid static directory")
    return path


@contextmanager
def build_lock(target: Path):
    descriptor = os.open(
        target.with_name(f".{target.name}.lock"), os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600
    )
    try:
        try:
            fcntl.flock(descriptor, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError as error:
            raise RuntimeError("Another build is publishing this output directory") from error
        yield
    finally:
        os.close(descriptor)


def publish_site(
    app_config,
    events_by_class,
    matching_matrix,
    project_root: Path | None = None,
    restaurant_menu=None,
):
    root = (project_root or Path.cwd()).resolve()
    target = output_path(app_config.site["output_directory"], output_root(root))
    with build_lock(target):
        _publish_site(app_config, events_by_class, matching_matrix, root, restaurant_menu)


def _publish_site(
    app_config,
    events_by_class,
    matching_matrix,
    project_root: Path | None = None,
    restaurant_menu=None,
):
    root = (project_root or Path.cwd()).resolve()
    target = output_path(app_config.site["output_directory"], output_root(root))
    static = source_path(app_config.site["static_directory"], root)
    staging = Path(tempfile.mkdtemp(prefix=f".{target.name}-", dir=target.parent))
    backup = target.with_name(f".{target.name}-previous")
    try:
        render_site(
            app_config=app_config,
            events_by_class=events_by_class,
            matching_matrix=matching_matrix,
            output_dir=str(staging),
            static_dir=str(static),
            restaurant_menu=restaurant_menu,
        )
        dist_static = staging / "static"
        dist_static.mkdir(parents=True, exist_ok=True)
        for source in static.rglob("*"):
            if source.is_file() and not source.is_symlink():
                relative = source.relative_to(static)
                dest = dist_static / relative
                dest.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(source, dest)
        bundle_stylesheet(dist_static / app_config.site["stylesheet"])
        validate_site(staging, app_config.site.get("base_path", "/"))
        (staging / GENERATED_MARKER).write_text("schedule\n", encoding="utf-8")
        # mkdtemp crée un dossier privé (0700) : le site publié doit rester lisible par un
        # serveur web qui tourne sous un autre utilisateur.
        staging.chmod(PUBLISHED_DIRECTORY_MODE)
        if backup.exists():
            if not backup.is_dir() or not (backup / GENERATED_MARKER).is_file():
                raise ValueError("Refusing to replace an unmanaged backup directory")
            shutil.rmtree(backup)
        if target.exists():
            os.replace(target, backup)
        try:
            os.replace(staging, target)
        except Exception:
            if backup.exists() and not target.exists():
                os.replace(backup, target)
            raise
        if backup.exists():
            shutil.rmtree(backup)
    finally:
        if staging.exists():
            shutil.rmtree(staging)


def main():
    app_config = load_config()
    all_classes = [cls for program in app_config.programs for cls in program.classes]
    events_by_class = {}
    for class_config in all_classes:
        url = build_ade_url(app_config.site, class_config.resource_id)
        raw_bytes = fetch_calendar(url, app_config.site, class_config.label)
        events_by_class[class_config.id] = parse_calendar(raw_bytes, class_config, app_config)

    events_by_class = apply_corrections(events_by_class, app_config.corrections, app_config)
    events_by_class = reconcile_shared_groups(events_by_class, all_classes)
    evaluations = {
        class_id: [event for event in events if event.category_id]
        for class_id, events in events_by_class.items()
    }
    matching_matrix = build_matching_matrix(evaluations, all_classes, app_config)
    restaurant_menu = fetch_menu(
        app_config.site["restaurant"], app_config.site["ade"]["user_agent"]
    )
    publish_site(app_config, events_by_class, matching_matrix, restaurant_menu=restaurant_menu)


def run() -> int:
    try:
        main()
    except CalendarUnavailable as error:
        print(error, file=sys.stderr)
        return os.EX_TEMPFAIL
    return os.EX_OK


if __name__ == "__main__":
    sys.exit(run())
