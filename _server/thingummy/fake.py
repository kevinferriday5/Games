"""A stand-in for Claude, for tests and for trying Thingummy without a key (THINGUMMY_FAKE=1).

It answers by matching words in the question against the fact sheet, so it plays like a slightly dim quizmaster.
"""
import re

STOP = set("is it a an the of to in on at can you does do it's its be your by with for and or are was has have this "
           "that thing something usually would find made from mostly".split())
FILLER = [
    ("It has a handle", "no"), ("It has a lid", "no"), ("It makes a noise", "sometimes"), ("It smells nice", "sometimes"),
    ("It is soft to touch", "no"), ("It is hard to touch", "yes"), ("It can be dangerous", "no"),
    ("It is used every day", "yes"), ("Grown-ups use it more than children", "sometimes"),
    ("It has a screen", "no"), ("It has buttons", "no"), ("It is round", "sometimes"), ("It is heavy", "no"),
    ("It is light to carry", "yes"), ("It is sharp", "no"), ("It has a tail", "no"), ("It has fur", "no"),
    ("It moves by itself", "no"), ("It holds things", "sometimes"), ("It gets hot", "no"), ("It is cold", "no"),
    ("You see it every week", "yes"), ("It is older than your grandparents", "yes"), ("It has a spout", "no"),
    ("You use it at Christmas", "sometimes"), ("It is shiny", "sometimes"), ("It bends easily", "no"),
    ("It can break if you drop it", "sometimes"), ("It has doors", "no"), ("It has a tap", "no"),
    ("It has strings", "no"), ("It has keys", "no"), ("It is sticky", "no"), ("It is fluffy", "no"),
    ("It is squishy", "no"), ("It has a face", "no"), ("It has eyes", "no"), ("It has a mouth", "no"),
    ("It needs washing", "sometimes"), ("You keep it in a cupboard", "sometimes"), ("It has a pointy end", "no"),
    ("It comes in a packet", "no"), ("You can fold it", "no"), ("It is used outdoors a lot", "sometimes"),
    ("It is used at bedtime", "no"),
]


def usage(i, o):
    return {"input_tokens": i, "output_tokens": o, "cache_creation_input_tokens": 0, "cache_read_input_tokens": 0}


def tool(name, inp, i=2000, o=60):
    return {"content": [{"type": "tool_use", "id": "toolu_fake", "name": name, "input": inp}],
            "usage": usage(i, o), "stop_reason": "tool_use"}


def words(s):
    return [w for w in re.findall(r"[a-z]+", s.lower()) if w not in STOP and len(w) > 2]


def sheet_from(body):
    text = body["system"][0]["text"] if isinstance(body["system"], list) else body["system"]
    out = []
    for line in text.splitlines():
        m = re.match(r"^([cf]\d+) = (yes|no|sometimes) \| (.+)$", line)
        if m:
            out.append((m.group(1), m.group(2), m.group(3)))
    return out


def answer(body):
    q = body["messages"][0]["content"].split(":", 1)[1].strip().lower()
    if re.search(r"\b(joke|weather|2\+2|homework)\b", q):
        return tool("answer", {"kind": "off_topic", "facts": [], "combine": "all", "answer": "Not a yes-or-no question",
                               "line": "Ha!"})
    if re.match(r"^(what|which|how|why|where|when|who)\b", q):
        return tool("answer", {"kind": "question", "facts": [], "combine": "all", "answer": "Not a yes-or-no question",
                               "line": "Ask me a yes or no one!"})
    qw = set(words(q))
    neg = " not " in " %s " % q or "n't" in q
    best, score = None, 0
    for fid, v, text in sheet_from(body):
        fw = set(words(text))
        s = len(qw & fw) / (1 + 0.15 * len(fw - qw))
        if s > score:
            best, score = (fid, v, text), s
    if not best or score < 0.5:
        return tool("answer", {"kind": "question", "facts": [], "combine": "all", "answer": "Yes", "line": "Hmm."})
    fid, v, text = best
    pol = "opposite" if neg and " not " not in " %s " % text.lower() else "same"
    if pol == "opposite":
        v = {"yes": "no", "no": "yes"}.get(v, v)
    ans = {"yes": "Yes", "no": "No", "sometimes": "Sometimes"}[v]
    return tool("answer", {"kind": "question", "facts": [{"id": fid, "polarity": pol}], "combine": "all",
                           "answer": ans, "line": {"Yes": "Yes indeed!", "No": "Nope, not that.",
                                                   "Sometimes": "Sometimes it is!"}[ans]})


def pack(body):
    facts = [{"text": t, "v": v, "key": "none"} for t, v in FILLER]
    return tool("write_pack", {"facts": facts,
                               "clues": ["Hoot's first hoot: you've definitely seen one before.",
                                         "Hoot whispers: think about where you'd keep it.",
                                         "Last clue from Hoot: it's not as tricky as you think!"],
                               "reveal": "Well done for playing today's Thingummy! This one is a proper everyday "
                                         "thing that lots of homes have. Come back tomorrow for another mystery."},
                i=3000, o=2500)


def reply(body):
    name = body["tools"][0]["name"]
    if name == "answer":
        return answer(body)
    if name == "write_pack":
        return pack(body)
    if name == "hint":
        return tool("hint", {"line": "Close! Have another think."}, 300, 20)
    raise ValueError("fake Claude doesn't know the tool %s" % name)
