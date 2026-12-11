"""Thingummy: the daily reversed twenty questions. The code owns the truth; Claude only matches questions to facts.

    catalogue.py  400+ everyday things with structured facts (server only, never served)
    pick.py       the day's object: seeded by UK date, no repeats within a year, admin swaps
    facts.py      catalogue facts, and derive()/backs(): the code that decides answers from cited facts
    pack.py       the 5am pack from the storyteller: richer facts, clues, reveal; catalogue facts always win
    answer.py     live answers (Claude Haiku via the storyteller), checked by facts.backs(); near-miss hints
    guess.py      guess matching (exact and loose) in code
    game.py       a player's day on the server (kg-uid), scoring, streaks, share text, calendar
    api.py        /api/thingummy/... routes, rate limits, admin routes
    fake.py       a stand-in Claude for tests (THINGUMMY_FAKE=1)
Tests: cd _server && python3 -m unittest thingummy.tests.test_thingummy
"""
