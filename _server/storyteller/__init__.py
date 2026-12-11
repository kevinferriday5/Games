"""The storyteller: Kevarcade's one shared way of asking Claude for things, used by every game that talks to Claude.

    claude.py   the Anthropic Messages API client (key from ANTHROPIC_API_KEY, never sent to browsers), prices, costs
    ledger.py   the cost log and the spending caps (site-wide, per game, per player per UK day), in storyteller.db
    schema.py   checks Claude's structured replies (a small JSON Schema subset) before any game trusts them
    jobs.py     daily jobs ("at 5am UK make today's pack"), run once a day by a background thread
    api.py      /api/storyteller/admin/* for the admin page (admin/storyteller/)

Games register with it (see thingummy/ and d20/dm.py). It never decides game rules: it only fetches, checks and logs.
"""
import os

from . import ledger, jobs

_started = {"done": False}


def init(data_dir, admin_key=None, start_jobs=True):
    """Open storyteller.db in data_dir. Safe to call more than once."""
    ledger.open_db(os.path.join(data_dir, "storyteller.db"))
    if admin_key is not None:
        from . import api
        api.CFG["admin_key"] = admin_key
    if start_jobs and not _started["done"] and os.environ.get("STORYTELLER_NO_JOBS") != "1":
        _started["done"] = True
        jobs.start()
