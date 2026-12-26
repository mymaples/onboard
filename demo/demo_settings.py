"""The real app's settings, changed just enough to render pages without Docker, Postgres or MinIO."""
import os
from pathlib import Path

os.environ.update(  # onboard.settings refuses to load without these; none of them is used
    DJANGO_SECRET_KEY="static-demo-build",
    DJANGO_ALLOWED_HOSTS="testserver",
    DJANGO_DEBUG="False",
    DJANGO_HTTPS="False",
    DATABASE_URL="sqlite://:memory:",
    MINIO_ENDPOINT="http://unused",
    MINIO_PUBLIC_ENDPOINT="http://unused",
    MINIO_ROOT_USER="unused",
    MINIO_ROOT_PASSWORD="unused",
)
from onboard.settings import *  # noqa: E402,F401,F403

MIDDLEWARE = [m for m in MIDDLEWARE if "whitenoise" not in m]  # noqa: F405  serves files; nothing is served here
MEDIA_ROOT = Path(__file__).resolve().parent / ".build" / "media"
MEDIA_URL = "/media/"
STORAGES = {
    "default": {"BACKEND": "demo_storage.LocalStorage"},
    "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
}
