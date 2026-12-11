"""KevArcade Morning Edition: yesterday at the arcade, written up like a cheeky sports page.

The code finds the stories (new champions and who they knocked off, close races, personal bests, play streaks, the
best newcomer, Daily winners, challenges done, a one to watch). Claude only writes them up. Players who chose "keep
me out of the paper" are left out of the facts entirely, so their names never reach Claude.
"""
import json
import re

from .. import core, site
from ..core import Feature, register

TEXT = {"type": "string"}


def S(n):
    return {"type": "string", "maxLength": n}


class Roundup(Feature):
    name = "roundup"
    title = "Morning Edition"
    order = 60
    max_tokens = 3000
    system = """You are the arcade's sports pundit and pub-quiz host rolled into one, writing KevArcade's "Morning
Edition": a short, cheeky newspaper-style roundup of yesterday's high scores for a family audience. Think warm family
banter: playful nicknames, mock-serious pundit drama, puns, "you've got to fancy him for the title". Tease gently and
celebrate everyone; nobody is ever the butt of a joke for losing. Each story is about ONE fact you are given (its id
goes in "fact"), names the players in that fact exactly as written, and uses no numbers except ones copied from that
fact's text fields. Don't mention anyone who isn't in the facts. "chat" is a short version for a family WhatsApp group:
under 600 characters, a few emojis, line breaks, ends with kevarcade.uk."""
    schema = {"type": "object", "properties": {
        "headline": S(90), "standfirst": S(240),
        "stories": {"type": "array", "minItems": 1, "maxItems": 8, "items": {"type": "object", "properties": {
            "fact": S(10), "title": S(70), "text": S(360)}, "required": ["fact", "title", "text"]}},
        "watch": S(240), "sign_off": S(160), "chat": S(700)},
        "required": ["headline", "standfirst", "stories", "watch", "sign_off", "chat"]}

    # ------------------------------------------------------------------------------------------- facts
    def facts(self, ctx):
        Y = ctx.yesterday
        a, b = core.window(Y)
        adult = site.adult()
        games = {k: v for k, v in ctx.games().items() if k not in adult}     # a family paper: no grown-ups' games
        out = ctx.optouts()
        boards = {}
        for g in games.values():
            for bd in ([g["board"]] if g["board"] else []) + g["also"]:
                boards[(g["id"], bd)] = g
        names = {u: n for u, n, _ in ctx.scores("SELECT uid, name, MAX(ts) FROM scores GROUP BY uid")}
        avoid = sorted({names[u] for u in out if u in names} - {n for u, n in names.items() if u not in out})

        def nice(game, s):
            return site.fmt_score(game, s)

        def top2(game, board):
            return ctx.scores("SELECT uid, name, score FROM scores WHERE game=? AND board=? ORDER BY score DESC, ts ASC"
                              " LIMIT 2", (game, board))

        facts = []
        first_log = core.q("SELECT MIN(ts) FROM scorelog")[0][0]
        use_log = first_log is not None and first_log <= a
        active = set()
        pbs = {}                  # uid -> [(game, board, score, prev)]
        champs = {}
        if use_log:
            rows = core.q("SELECT game, board, uid, name, score, prev, rank, top_uid, top_name, top_score FROM scorelog"
                          " WHERE best=1 AND ts>=? AND ts<? ORDER BY ts", (a, b))
            for game, board, uid, name, score, prev, rank, tu, tn, ts_ in rows:
                if (game, board) not in boards or uid in out:
                    continue
                active.add((game, board))
                if rank == 1 and tu and tu != uid and ts_ is not None:
                    champs[(game, board)] = dict(uid=uid, name=name, score=score,
                                                 was=None if tu in out else tn, was_score=ts_)
                elif prev is not None:
                    pbs.setdefault(uid, []).append((game, board, score, prev, name, rank))
        else:
            rows = ctx.scores("SELECT game, board, uid, name, score FROM scores WHERE ts>=? AND ts<?"
                              " AND board NOT LIKE 'daily-%' ORDER BY ts", (a, b))
            for game, board, uid, name, score in rows:
                if (game, board) not in boards or uid in out:
                    continue
                active.add((game, board))
                t = top2(game, board)
                if t and t[0][0] == uid:
                    champs[(game, board)] = dict(uid=uid, name=name, score=score, was=None, was_score=None)
                else:
                    pbs.setdefault(uid, []).append((game, board, score, None, name, None))
        def close(game, board):
            t = top2(game, board)
            if len(t) < 2 or t[0][0] in out or t[1][0] in out or t[0][2] <= 0 or t[0][1] == t[1][1]:
                return None
            gap = (t[0][2] - t[1][2]) / abs(t[0][2])
            return (t, "%s%% behind" % "{:.1f}".format(gap * 100).rstrip("0").rstrip(".")) if gap <= 0.05 else None

        for (game, board), c in list(champs.items())[-4:]:          # at most 4 (the latest), so they fit in 8 stories
            t = top2(game, board)
            if not t or t[0][0] != c["uid"]:
                continue                                    # overtaken again later that day
            g = boards[(game, board)]
            f = {"kind": "new_champ", "game": g["title"], "player": c["name"], "score": nice(game, c["score"])}
            if c["was"] and c["was"] != c["name"]:
                f.update(knocked_off=c["was"], their_score=nice(game, c["was_score"]))
            cr = close(game, board)
            if cr:                                          # a close race on the same board goes in the same story
                f.update(chaser=cr[0][1][1], chaser_score=nice(game, cr[0][1][2]), gap=cr[1])
            facts.append((10, f, game))
        for (game, board) in active:
            cr = None if (game, board) in champs else close(game, board)
            if cr:
                t, gap = cr
                g = boards[(game, board)]
                facts.append((8, {"kind": "close_race", "game": g["title"], "leader": t[0][1], "score": nice(game, t[0][2]),
                                  "chaser": t[1][1], "chaser_score": nice(game, t[1][2]), "gap": gap}, game))
        # Daily winners (boards named daily-...-<yesterday>); the 2 with the most players
        ymd, ycomp = Y, Y.replace("-", "")
        dw = []
        for game, board, n, top_uid, top_name, top_score in ctx.scores(
                "SELECT game, board, COUNT(*), (SELECT uid FROM scores t WHERE t.game=s.game AND t.board=s.board ORDER BY"
                " score DESC LIMIT 1), (SELECT name FROM scores t WHERE t.game=s.game AND t.board=s.board ORDER BY"
                " score DESC LIMIT 1), MAX(score) FROM scores s WHERE board LIKE 'daily-%' GROUP BY game, board"):
            if not (board.endswith(ymd) or board.endswith(ycomp)) or game not in games or top_uid in out:
                continue
            what = board[len("daily-"):].replace(ymd, "").replace(ycomp, "").strip("-")
            dw.append((n, {"kind": "daily_winner", "game": games[game]["title"] + (" (%s)" % what if what else ""),
                           "player": top_name, "score": nice(game, top_score), "entrants": str(n)}, game))
        for n, f, game in sorted(dw, key=lambda x: -x[0])[:2]:
            facts.append((7, f, game))
        # play streaks and the newcomer (anonymous play counts; only players who chose a name, not opted out)
        a45 = a - 45 * 86400000
        days = {}
        for uid, started in ctx.scores("SELECT uid, started FROM plays WHERE started>=? AND started<?", (a45, b)):
            if uid in names and uid not in out:
                days.setdefault(uid, set()).add(core.uk_date(started))
        streaks = []
        for uid, ds in days.items():
            n, d = 0, Y
            while d in ds:
                n += 1
                d = core.add_days(d, -1)
            if n >= 3:
                streaks.append((n, names[uid]))
        for n, nm in sorted(streaks, reverse=True)[:3]:
            facts.append((5, {"kind": "streak", "player": nm, "days": "%d days in a row" % n}, None))
        newbies = ctx.scores("SELECT uid, MIN(started), SUM(seconds) FROM plays GROUP BY uid HAVING MIN(started)>=? AND"
                             " MIN(started)<?", (a, b))
        newbies = [(s or 0, u) for u, _, s in newbies if u in names and u not in out]
        if newbies:
            secs, uid = max(newbies)
            fav = ctx.scores("SELECT game, SUM(seconds) FROM plays WHERE uid=? GROUP BY game ORDER BY 2 DESC LIMIT 1", (uid,))
            f = {"kind": "newcomer", "player": names[uid], "time": "%d minutes" % max(1, round(secs / 60))}
            if fav and fav[0][0] in games:
                f["favourite_game"] = games[fav[0][0]]["title"]
            facts.append((6, f, fav[0][0] if fav else None))
        # challenges done yesterday
        chal = {}
        for c in [ctx.doc("challenges", Y), ctx.doc("weekly", core.week_start(Y))]:
            if c and c.get("facts"):
                for x in c["facts"].get("challenges", []):
                    chal[x["cid"]] = x
        for cid, x in chal.items():
            who = [n for u, n in core.q("SELECT uid, name FROM done WHERE cid=? AND ts>=? AND ts<? ORDER BY ts",
                                        (cid, a, b)) if u not in out]
            if who:
                facts.append((5, {"kind": "challenge_done", "challenge": x["goal"], "game": x["gameTitle"],
                                  "players": ", ".join(dict.fromkeys(who[:6]))}, x["game"]))
        # personal bests and the one to watch
        champ_names = {c["name"] for c in champs.values()}
        watch = None
        for uid, lst in sorted(pbs.items(), key=lambda kv: -len(kv[1])):
            game, board, score, prev, name, rank = lst[-1]
            f = {"kind": "personal_best", "player": name, "game": boards[(game, board)]["title"], "score": nice(game, score)}
            if prev is not None:
                f["old_best"] = nice(game, prev)
            if rank:
                f["place"] = "No. %d on the table" % rank
            if len(lst) > 1:
                f["also"] = "%d personal bests in all yesterday" % len(lst)
            if watch is None and name not in champ_names and (len(lst) > 1 or (rank and rank <= 5)):
                watch = dict(f, kind="one_to_watch")
            else:
                facts.append((3, f, game))
        if watch:
            facts.append((4, watch, None))
        for g in [g for g in games.values() if g["added"].startswith(Y)][:2]:
            facts.append((7, {"kind": "new_game", "game": g["title"], "section": g["section"]}, g["id"]))
        players = ctx.scores("SELECT COUNT(DISTINCT uid) FROM plays WHERE last>=? AND started<?", (a, b))
        facts.sort(key=lambda x: -x[0])
        chosen = facts[:12]
        out_facts = []
        for i, (_, f, game) in enumerate(chosen):
            f = dict(f, id="f%d" % (i + 1))
            if game and game in games:
                f["_game"] = game
            out_facts.append(f)
        return {"covers": Y, "date": ctx.date, "players_yesterday": str(players[0][0] if players else 0),
                "facts": out_facts, "_avoid": avoid}

    # ------------------------------------------------------------------------------------------- Claude
    def prompt(self, facts):
        clean = {"edition_date": facts["date"], "covers_day": facts["covers"],
                 "players_yesterday": facts["players_yesterday"],
                 "facts": [{k: v for k, v in f.items() if not k.startswith("_")} for f in facts["facts"]]}
        return ("Write today's Morning Edition from these facts about yesterday at the arcade. Up to 8 stories, most "
                "exciting first; every new_champ, daily_winner and new_game fact gets its own story. Put the "
                "one_to_watch fact (if any) in \"watch\" instead of a story, else make \"watch\" an empty string. If "
                "there are no facts, write a short, funny 'quiet day at the arcade' edition with one story whose fact "
                "is \"none\".\n\n" + json.dumps(clean, ensure_ascii=False, indent=1))

    def check(self, c, facts):
        errs = []
        ids = {f["id"]: f for f in facts["facts"]}
        seen = set()
        for i, s in enumerate(c.get("stories", [])):
            fid = s.get("fact")
            if fid == "none" and not ids:
                continue
            if fid not in ids:
                errs.append("stories[%d].fact %r is not one of the fact ids" % (i, fid))
                continue
            if fid in seen:
                errs.append("fact %s has two stories" % fid)
            seen.add(fid)
            people = [v for k, v in ids[fid].items() if k in ("player", "leader", "chaser", "knocked_off")]
            if people and not any(p.lower() in (s.get("text", "") + s.get("title", "")).lower() for p in people):
                errs.append("stories[%d] should name %s" % (i, " or ".join(people)))
        for fid, f in ids.items():
            if f["kind"] in ("new_champ", "daily_winner", "new_game") and fid not in seen and \
                    sum(x["kind"] in ("new_champ", "daily_winner", "new_game") for x in ids.values()) <= 8:
                errs.append("fact %s (%s) needs a story" % (fid, f["kind"]))
        allowed = set(re.findall(r"\d[\d,.]*\d|\d", json.dumps(facts, ensure_ascii=False)))
        allowed = {x.replace(",", "") for x in allowed}
        allowed.update(str(n) for n in range(0, 13))
        text = " ".join([c.get("headline", ""), c.get("standfirst", ""), c.get("watch", ""), c.get("sign_off", ""),
                         c.get("chat", "")] + [s.get("title", "") + " " + s.get("text", "") for s in c.get("stories", [])])
        for n in re.findall(r"\d[\d,.]*\d|\d", text):
            if n.replace(",", "").rstrip(".") not in allowed:
                errs.append("the number %s isn't in the facts: leave it out" % n)
        for nm in facts.get("_avoid", []):
            if len(nm) >= 3 and re.search(r"(?<!\w)%s(?!\w)" % re.escape(nm), text, re.I):
                errs.append("don't mention %s (not in the facts)" % nm)
        return errs

    # ------------------------------------------------------------------------------------------- built-in
    def fallback(self, facts):
        fs = facts["facts"]
        stories, watch = [], ""
        for f in fs:
            k = f["kind"]
            if k == "one_to_watch":
                watch = "One to watch: %s, with a new best of %s on %s. The bookies are nervous." % (f["player"], f["score"], f["game"])
                continue
            t = {
                "new_champ": ("New No. 1 on %s!" % f.get("game"), "%s takes the top spot on %s with %s%s. Cue the open-top bus parade." % (
                    f.get("player"), f.get("game"), f.get("score"),
                    (", knocking %s off the perch" % f["knocked_off"]) if f.get("knocked_off") else "")),
                "close_race": ("Photo finish on %s" % f.get("game"), "%s leads, but %s is just %s. Squeaky bum time." % (
                    f.get("leader"), f.get("chaser"), f.get("gap"))),
                "daily_winner": ("Daily winner: %s" % f.get("game"), "%s won yesterday's Daily on %s with %s. Take a bow." % (
                    f.get("player"), f.get("game"), f.get("score"))),
                "new_game": ("New in the arcade: %s" % f.get("game"), "%s has opened its doors in %s. Go and have a go." % (
                    f.get("game"), f.get("section"))),
                "newcomer": ("Welcome, %s!" % f.get("player"), "%s joined the arcade yesterday and played for %s%s. Welcome aboard." % (
                    f.get("player"), f.get("time"), (", mostly on %s" % f["favourite_game"]) if f.get("favourite_game") else "")),
                "streak": ("Keeping it going", "%s has played %s. Somebody check they've eaten." % (f.get("player"), f.get("days"))),
                "challenge_done": ("Challenge smashed", "%s ticked off \"%s\" on %s." % (f.get("players"), f.get("challenge"), f.get("game"))),
                "personal_best": ("Personal best for %s" % f.get("player"), "%s set a new best of %s on %s." % (
                    f.get("player"), f.get("score"), f.get("game"))),
            }.get(k)
            if t and len(stories) < 8:
                stories.append({"fact": f["id"], "title": t[0][:70], "text": t[1][:360]})
        if not stories:
            stories = [{"fact": "none", "title": "All quiet on the arcade front",
                        "text": "Not a single new high score yesterday. The joysticks had a lie-in. Somebody wake them up."}]
            head = "A quiet day at the arcade"
        else:
            head = stories[0]["title"]
        chat = "📰 KevArcade Morning Edition\n" + "\n".join("• " + s["title"] for s in stories[:4]) + "\nkevarcade.uk"
        return {"headline": head[:90], "standfirst": "All the action from yesterday at the arcade.",
                "stories": stories, "watch": watch[:240], "sign_off": "That's all from the press box. Play nicely!",
                "chat": chat[:700]}

    def public(self, doc, ctx, uid=None):
        c = doc.get("content")
        if not c:
            return None
        facts = {f["id"]: f for f in (doc.get("facts") or {}).get("facts", [])}
        games = site.games()
        stories = []
        for s in c.get("stories", []):
            f = facts.get(s.get("fact"), {})
            gid = f.get("_game")
            g = games.get(gid) if gid else None
            stories.append({"title": s["title"], "text": s["text"], "kind": f.get("kind", ""),
                            "game": gid or "", "gameTitle": g["title"] if g else "", "emoji": g["emoji"] if g else ""})
        chat = c.get("chat", "")
        if "kevarcade.uk" not in chat:
            chat = chat.rstrip() + "\nkevarcade.uk"
        return {"date": doc["date"], "covers": (doc.get("facts") or {}).get("covers"), "headline": c["headline"],
                "standfirst": c["standfirst"], "stories": stories, "watch": c.get("watch", ""),
                "sign_off": c.get("sign_off", ""), "chat": chat, "source": doc.get("source")}


register(Roundup())
