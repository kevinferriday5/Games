"""The name filter: keeps rude names and nicknames off Kevarcade (high scores, online games, reviews, club names).

  ok(name)      True if the name is fine to show
  tidy(name)    the name itself, or a friendly made-up one ("Cheeky Badger") if it is rude
  tidy_deep(x)  the same for every name inside a message or a score's extra info (keys in KEYS)

It sees through capitals, accents, look-alike letters, numbers for letters (5h1t), stars (sh*t), spaces and dots
(f.u.c.k) and stretched letters (fuuuck). It works on whole words where it can, so ordinary names such as Scunthorpe,
Hancock, Essex or Harshita are left alone. After changing a list run:  cd _server && python3 -m unittest test_names
The words are written in ROT13 so this public file isn't a page of swearing: python3 -c "import codecs;print(codecs.encode('word','rot13'))"
"""
import codecs
import functools
import re
import unicodedata

_w = lambda s: codecs.encode(s, "rot13").split()

# rude wherever they turn up inside a word
ANY = _w("shpx shxx cuhpx shphx zbguresh phag ohyyfuvg ubefrfuvg qvcfuvg onggfuvg fuvgur nfcuvkvngrshpx jnaxre nefrubyr neffubyr nffubyr nffjvcr nffung"
         " intvan chffl juber ovgpu onfgneq obyybpx obyybk oryyraq xabournq qvpxurnq qvpxsnpr pbpxfhpx pbpxurnq fhpxzlqvpx zlqvpx ovtqvpx ovtpbpx zlpbpx qvpxcvp"
         " phzfubg phzfyhg wvmm qvyqb oybjwbo unaqwbo evzwbo cbeauho cbeafgne zbyrfg cnrqb cnrqbcuvyr crqbcuvyr uvgyre arbanmv"
         " avttre avttn snttbg snttvg genaal snaalong gvggvrf xvyylbhefrys ohgguby ohggcyht gjngsnpr gbffcbg juvgrcbjre tnfgurwrjf")
# rude at the start of a word
START = _w("fuvg gjng jnax cvff fyhg ergneq fcnfgvp")
# rude as a whole word (or with the small beginnings and endings in PRE and END, such as "bigtits" or "assface")
WORD = _w("fuvg gjng jnax cvff fyhg nff nefr gvg gvgf gvggl obbo obbovrf obbol pbpx qvpx xabo xabournq cevpx zvatr pyhatr gnvag phz fchax pbpxl cravf cravfrf ahgfnpx fpebghz"
          " pyvg qvyyqb rerpgvba obare nany nahf encr encvfg encrq cbea cbeab frk frkl betl zvys qvys crqb crqbf abapr abaprf anmv anmvf xxx"
          " snt sntf cnxv cnxvf puvax puvaxl pbba jbt tbbx xvxr fcvp fcnm fcnmm tlcb tlccb cvxrl qlxr yrfob cbbs cbbsgre tbyyvjbt qnexvr"
          " jgs fgsh xlf gbffre funt funttre funttvat gheq gheqf ohttre penc fxnax snaal zvatre tbofuvgr sxa sphx sxhx shx shp sxvat sph spx sxfuvg fug pag phgag")
# joke names that only sound rude, checked with the spaces taken out
JOKE = _w("zvxruhag zvxrbkybat zvxrbkzhnat zvxrbgpuohetre orqbire oraqbire wraalgnyvn qvkvrabezbhf uhtuwnahf uhtwnahf uhtuwnff uhtwnff zbryrfgre frlzbheohggf cuvyzppenpxva cuvyzppenpxra naavgnqvpx navgnqvpx"
          " oneelzpxbpxvare jvyylfgebxre purevyupbpx rneaohagfbgra uneelonyyf uneelfnpx cngfarpx znkjryyuneqqvpx zvxrunjxuneq fhpxzlonyyf qrrmahgf ybobfnpx oryyraq oryyraqf")
# ordinary words and names that happen to hold a rude one; taken out before looking
FINE = ("scunthorpe shitake shiitake shital shitij shittim mishit akshit rishit harshit dikshit harshita ishita rishita akshita matsushita yoshito swank swanky wankel saltwater sweetwater whitewater atwater"
        " pussycat pussywillow slutsky snigger sniggers niggard niggle nigeria nigerian niger nigel cockburn therapist penistone cockerel cocktail cockpit cockney cockatoo cockle"
        " cockapoo cockatiel cockroach dickens dickinson dickson dickie shittu wankhede wankhade shitrit pissarides pissarro pissarra pissaridou uranus whittler whitler assassin assist asset assam").split()

SURNAME = {"dyke", "dykes"}                                       # fine after a first name ("Tom Dyke")
PRE = "(?:my|ur|your|mr|mrs|miss|dr|sir|big|lil|little|tiny|small|huge|fat|wet|hairy|the|sexy|hot|ilove|ilike|suck|lick|eat)*"
END = "(?:s|z|es|face|head|hole|lord|sucker|licker|lover|wipe|breath|eater|boi|king|queen|bag)?"

LOOK = str.maketrans({"@": "a", "$": "s", "€": "e", "£": "l", "!": "i", "|": "i", "+": "t", "ß": "ss", "а": "a", "е": "e", "о": "o", "р": "p", "с": "c",
                      "у": "y", "х": "x", "к": "k", "и": "u", "і": "i", "т": "t", "н": "h", "в": "b", "м": "m", "ѕ": "s", "υ": "u", "κ": "k", "α": "a", "ο": "o", "ι": "i",
                      "ø": "o", "æ": "ae", "ı": "i", "ł": "l", "đ": "d"})
NUMS = "0o 3e 4a 5s 7t 8b 9g 6g".split()
DIG = [str.maketrans(dict([(a[0], a[1]) for a in NUMS] + [("1", one), ("2", "z")])) for one in "il"]

squeeze = lambda s: re.sub(r"(.)\1+", r"\1", s)
ANY_SQ = {squeeze(w) for w in ANY}
SHORT = {squeeze(w) for w in ANY + START if len(squeeze(w)) >= 4} - {"niger", "pus", "pusy", "nigre"}
SHORT_1 = {w for w in ANY + START if len(w) >= 4 and squeeze(w) == w}      # with no double letters of their own
WORDS = re.compile(PRE + "(?:" + "|".join(sorted(map(re.escape, set(WORD)), key=len, reverse=True)) + ")" + END)
FINE_RE = re.compile("|".join(sorted(FINE, key=len, reverse=True)))
JOKES = set(JOKE)

ANIMALS = "Badger Otter Hedgehog Puffin Squirrel Robin Fox Hare Mole Newt Owl Heron Stoat Magpie Toad Ferret".split()
MOODS = "Cheeky Sleepy Bouncy Lucky Wobbly Jolly Speedy Muddy Sneaky Giggly Brave Fuzzy".split()


def _rude_word(t):
    """One word, letters only, already in plain lower case."""
    if len(t) < 2:
        return False
    if WORDS.fullmatch(t) and t not in FINE:
        return True
    t = FINE_RE.sub("-", t)
    if any(w in t for w in ANY) or t.startswith(tuple(START)):
        return True
    two = re.sub(r"(.)\1{2,}", r"\1\1", t)                        # fuuuuck, asssss
    if two != t and (WORDS.fullmatch(two) or WORDS.fullmatch(re.sub(r"(.)\1{2,}", r"\1", t)) or any(w in two for w in ANY)):
        return True
    one, long = squeeze(t), two != t
    return one != t and any(w in one if w in ANY_SQ and len(w) > 4 else one.startswith(w) for w in (SHORT if long else SHORT_1))


def _starred(t):
    """sh*t, c**t: a star can be any letter, as long as two or more real letters fit."""
    if not re.search(r"[a-z]", t) or not re.search(r"[*#%_?]", t) or len(t) > 24:
        return False
    for w in STAR:
        n = len(w)
        for i in range(0, len(t) - n + 1):
            bit = t[i:i + n]
            if bit.isalpha() or bit[0] in "*#%_?" or (i and t[i - 1].isalpha()) or (i + n < len(t) and t[i + n].isalpha() and n < 5):
                continue
            if sum(c.isalpha() for c in bit) >= 2 and all(a == b or a in "*#%_?" for a, b in zip(bit, w)):
                return True
    return False


STAR = [w for w in set(ANY + START) if 4 <= len(w) <= 7] + _w("pbpx qvpx nefr gvgf phag")


@functools.lru_cache(maxsize=20000)
def ok(name):
    raw = unicodedata.normalize("NFKC", str(name))[:200]
    raw = re.sub("[\u00ad\u200b-\u200f\u2060\ufeff]", "", raw)
    parts = re.sub(r"(?<=[a-z])(?=[A-Z])", " ", raw)               # BigBob -> Big Bob
    for text in {raw, parts}:
        text = unicodedata.normalize("NFD", text.lower().translate(LOOK) if re.search("[a-zA-Z]", text) else text.lower())
        text = "".join(c for c in text if not unicodedata.combining(c)).replace("'", "").replace("’", "")
        for one in (re.sub(r"(?<![a-z])\d+|\d+(?![a-z])", " ", text), text.translate(DIG[0]), text.translate(DIG[1])):
            words = [w for w in (re.sub(r"\d", "", x) for x in re.findall(r"[a-z0-9]+", one)) if w]
            if any(_rude_word(w) and not (i and w in SURNAME) for i, w in enumerate(words)):
                return False
            # words split up to get past: "f u c k", "sh it" (a run of whole words, joined, that is itself a rude word)
            for i in range(len(words)):
                run = words[i]
                for w in words[i + 1:i + 12]:
                    run += w
                    if len(run) > 14:
                        break
                    if min(map(len, words[i:])) <= 2 and len(run) >= 4 and run in SPLIT:
                        return False
            if "".join(words) in JOKES:
                return False
        if any(_starred(w) for w in re.split(r"[\s.,\-]+", text)):
            return False
    return True


SPLIT = set(ANY) | {w for w in WORD + START if len(w) >= 4}


def nickname(name):
    n = 0
    for c in str(name):
        n = (n * 131 + ord(c)) & 0xFFFFFFF
    return MOODS[n % len(MOODS)] + " " + ANIMALS[n // 97 % len(ANIMALS)]


def tidy(name):
    return name if ok(name) else nickname(name)


KEYS = ("name", "n", "nm", "club", "team", "hero", "driver", "company")


def tidy_deep(x, depth=5):
    """Changes the rude names inside x (dicts and lists of dicts) in place and gives it back."""
    if depth and isinstance(x, dict):
        for k, v in x.items():
            if isinstance(v, str):
                if k in KEYS and 1 < len(v) <= 60 and not ok(v):
                    x[k] = nickname(v)
            elif v and isinstance(v, (dict, list)):
                tidy_deep(v, depth - 1)
    elif depth and isinstance(x, list) and len(x) <= 64:
        for v in x:
            if isinstance(v, (dict, list)):
                tidy_deep(v, depth - 1)
    return x
