"""Which object is the answer on a given UK day.

The pick is seeded by the date, so it is the same for everyone and can be worked out ahead (the admin page previews
tomorrow). It never repeats an object shown in the 365 days before. Once a day has been asked for, its object is
stored, so later catalogue edits can't change a day people have already played. The admin can swap a future day.
"""
import datetime
import hashlib
import random

from . import catalogue as C, store

LAUNCH = "2026-12-11"        # Thingummy #1
NO_REPEAT_DAYS = 365


def shift(day, n):
    return (datetime.date.fromisoformat(day) + datetime.timedelta(days=n)).isoformat()


def number(day):
    return (datetime.date.fromisoformat(day) - datetime.date.fromisoformat(LAUNCH)).days + 1


def seeded(day, used):
    """The seeded choice for `day`, avoiding the ids in `used`. Pure: no database."""
    pool = sorted(i for i in C.BY_ID if i not in used)
    if not pool:                       # can't happen with 400+ objects, but never crash
        pool = sorted(C.BY_ID)
    rng = random.Random(int(hashlib.sha256(("thingummy:" + day).encode()).hexdigest()[:16], 16))
    return rng.choice(pool)


def recent_used(day):
    return store.used_between(shift(day, -NO_REPEAT_DAYS), shift(day, -1))


def preview(day):
    """What `day` will be (or is), without storing it. Returns (id, how)."""
    obj, how = store.day_obj(day)
    if obj:
        return obj, how
    sw = store.swap_for(day)
    if sw and sw in C.BY_ID:
        return sw, "swap"
    return seeded(day, recent_used(day)), "pick"


def for_day(day):
    """The object for `day` (stored the first time it's asked for)."""
    obj, how = store.day_obj(day)
    if obj and obj in C.BY_ID:
        return C.BY_ID[obj]
    obj, how = preview(day)
    store.set_day(day, obj, how)
    return C.BY_ID[obj]
