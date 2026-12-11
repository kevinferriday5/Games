"""Every daily feature registers itself here. To add one: write features/<name>.py (a Feature subclass + register())
and import it below. See _server/daily/README.md."""
from . import challenges, packs, roundup  # noqa: F401
