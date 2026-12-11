"""Thingummy's catalogue: 400+ family-friendly everyday things, each with structured facts. Server only (never served).

Each line of ITEMS below is:   name | other accepted names | kind | size | colours | emoji | extras
  kind     a key of KINDS (which also gives the defaults for everything else)
  size     1 fits in your hand, 2 smaller than a breadbox, 3 about breadbox size, 4 bigger than a breadbox,
           5 as big as a car or bigger. A range like 2-4 means "it varies" (those size facts become Sometimes).
  colours  words from COLOURS, or 'any' (comes in any colour)
  extras   key=value, overriding the kind's defaults:
             legs=4 wheels=4                       counts
             eat alive natural hold ride smkt elec flies water drink   = y / n / s (sometimes)
             mat=wood,metal                        main material first; more than one = "sometimes" each
             w=home,garden   w+=beach              where you'd usually find it (replace / add); ~x = sometimes
Catalogue facts always win over anything Claude writes about the object.
"""
import re

COLOURS = ["red", "orange", "yellow", "green", "blue", "purple", "pink", "brown", "black", "white", "grey",
           "silver", "gold"]
MATERIALS = {"flesh": "a living body", "plant": "plant stuff", "food": "food", "wood": "wood", "metal": "metal",
             "plastic": "plastic", "glass": "glass", "fabric": "cloth or fabric", "paper": "paper or card",
             "ceramic": "pottery or china", "stone": "stone or rock", "rubber": "rubber", "water": "water or ice",
             "leather": "leather", "wax": "wax", "brick": "bricks or concrete", "gas": "gas or air",
             "fire": "fire or burning gas", "liquid": "a liquid", "wool": "wool",
             "animal": "something from an animal, like feathers, shell or bone"}
PLACES = {"home": "in a home", "kitchen": "in the kitchen", "bedroom": "in a bedroom", "bathroom": "in the bathroom",
          "livingroom": "in the living room", "garden": "in a garden", "school": "at school", "office": "in an office",
          "shop": "in shops", "farm": "on a farm", "zoo": "at the zoo", "sea": "in or by the sea",
          "river": "in rivers, lakes or ponds", "woods": "in woods or forests", "countryside": "in the countryside",
          "park": "in a park", "beach": "at the beach", "sky": "up in the sky", "town": "in towns and cities",
          "road": "on roads", "hot": "in hot countries", "cold": "in cold, icy places", "space": "in space",
          "fridge": "in the fridge", "freezer": "in the freezer", "outside": "outdoors",
          "playground": "in a playground", "mountains": "in the mountains"}
# places that get a "No" fact when an object isn't found there (only distinctive ones, so we don't tell fibs)
NO_PLACES = ["kitchen", "bathroom", "bedroom", "school", "farm", "zoo", "sea", "sky", "space", "fridge", "road", "beach"]
CATS = {"animal": "an animal", "food": "food or drink", "plant": "a plant", "object": "an object people make and use",
        "vehicle": "a vehicle", "place": "a place or building", "nature": "a natural thing that isn't alive"}

D = dict  # shorthand
BASE = D(alive="n", natural="n", eat="n", hold="y", ride="n", smkt="n", elec="n", flies="n", water="n", drink="n",
         legs=0, wheels=0, mat=["plastic"], w=["home"])
ANIMAL = D(alive="y", natural="y", mat=["flesh"], hold="n")
KINDS = {
    # animals
    "pet":        D(ANIMAL, cat="animal", label="a pet", w=["home", "~garden"], hold="y", legs=4),
    "farm":       D(ANIMAL, cat="animal", label="a farm animal", w=["farm", "countryside"], legs=4),
    "wild":       D(ANIMAL, cat="animal", label="a wild animal", w=["zoo", "~woods", "~hot"], legs=4),
    "bird":       D(ANIMAL, cat="animal", label="a bird", w=["outside", "~garden", "~park", "~woods"], legs=2, flies="y"),
    "sea":        D(ANIMAL, cat="animal", label="a sea creature", w=["sea"], water="y"),
    "bug":        D(ANIMAL, cat="animal", label="a minibeast (insect, spider, worm or snail)",
                    w=["garden", "outside", "~park", "~woods", "~home"], legs=6, hold="s"),
    "reptile":    D(ANIMAL, cat="animal", label="a reptile or amphibian", w=["~zoo", "~hot", "~river"], legs=4),
    # food and drink
    "fruit":      D(BASE, cat="food", label="a fruit", natural="y", eat="y", smkt="y", mat=["food"],
                    w=["kitchen", "shop", "~fridge"], grows="y"),
    "veg":        D(BASE, cat="food", label="a vegetable", natural="y", eat="y", smkt="y", mat=["food"],
                    w=["kitchen", "shop", "~fridge", "~garden"], grows="y"),
    "meal":       D(BASE, cat="food", label="a meal or something cooked", eat="y", smkt="s", mat=["food"],
                    w=["kitchen", "~shop"], hot="s"),
    "snack":      D(BASE, cat="food", label="a snack", eat="y", smkt="y", mat=["food"], w=["kitchen", "shop"]),
    "sweet":      D(BASE, cat="food", label="a sweet treat or pudding", eat="y", smkt="y", mat=["food"],
                    w=["kitchen", "shop"], sweet="y"),
    "bakery":     D(BASE, cat="food", label="something baked", eat="y", smkt="y", mat=["food"],
                    w=["kitchen", "shop"], baked="y"),
    "dairy":      D(BASE, cat="food", label="something made from milk or eggs", eat="y", smkt="y", mat=["food"],
                    w=["fridge", "kitchen", "shop"]),
    "drink":      D(BASE, cat="food", label="a drink", eat="n", drink="y", smkt="y", mat=["liquid"],
                    w=["kitchen", "shop"]),
    "spread":     D(BASE, cat="food", label="something you spread or pour on food", eat="y", smkt="y",
                    mat=["food"], w=["kitchen", "shop"]),
    # plants and nature
    "plant":      D(BASE, cat="plant", label="a plant", alive="y", natural="y", mat=["plant"],
                    w=["garden", "outside", "~park", "~woods"], grows="y", hold="s"),
    "tree":       D(BASE, cat="plant", label="a tree", alive="y", natural="y", mat=["wood"],
                    w=["outside", "~park", "~woods", "~garden"], grows="y", hold="n"),
    "nature":     D(BASE, cat="nature", label="something from nature", natural="y", mat=["stone"],
                    w=["outside"]),
    "sky":        D(BASE, cat="nature", label="something you see in the sky", natural="y", mat=["gas"],
                    w=["sky"], hold="n"),
    # objects
    "kitchen":    D(BASE, cat="object", label="a kitchen thing", mat=["metal"], w=["kitchen"], smkt="s"),
    "appliance":  D(BASE, cat="object", label="a household machine", mat=["metal", "plastic"], w=["kitchen"],
                    elec="y", hold="n"),
    "furniture":  D(BASE, cat="object", label="furniture", mat=["wood"], w=["home"], hold="n"),
    "home":       D(BASE, cat="object", label="a household thing", mat=["plastic"], w=["home"]),
    "bathroom":   D(BASE, cat="object", label="a bathroom thing", mat=["plastic"], w=["bathroom"], smkt="s"),
    "clothes":    D(BASE, cat="object", label="something you wear", mat=["fabric"], w=["bedroom", "~shop"],
                    wear="y"),
    "school":     D(BASE, cat="object", label="something for school or writing", mat=["plastic"],
                    w=["school", "~office", "~home"], smkt="s"),
    "toy":        D(BASE, cat="object", label="a toy or game", mat=["plastic"], w=["home", "~bedroom", "~shop"],
                    toy="y"),
    "music":      D(BASE, cat="object", label="a musical instrument", mat=["wood"], w=["~school", "~home"],
                    music="y"),
    "sport":      D(BASE, cat="object", label="sports gear", mat=["plastic"], w=["outside", "~school", "~park"],
                    sport="y"),
    "tech":       D(BASE, cat="object", label="a gadget", mat=["plastic", "metal"], w=["home", "~office"],
                    elec="y"),
    "tool":       D(BASE, cat="object", label="a tool", mat=["metal"], w=["home", "~garden"]),
    "garden":     D(BASE, cat="object", label="a garden thing", mat=["plastic"], w=["garden"]),
    "party":      D(BASE, cat="object", label="something for a party or celebration", mat=["paper"],
                    w=["home", "~shop"]),
    "misc":       D(BASE, cat="object", label="an everyday object", mat=["plastic"], w=["home"]),
    # vehicles and places
    "vehicle":    D(BASE, cat="vehicle", label="something that takes you places", mat=["metal"], w=["road", "town"],
                    ride="y", hold="n"),
    "place":      D(BASE, cat="place", label="a place or building", mat=["brick"], w=["town"], hold="n",
                    building="y"),
    "landscape":  D(BASE, cat="place", label="a natural place or landform", natural="y", mat=["stone"],
                    w=["outside", "countryside"], hold="n"),
}

ITEMS = r"""
# ---------------------------------------------------------------- pets
dog | puppy, doggy, hound, pooch | pet | 2-4 | brown black white gold | 🐶 | w+=park water=s
cat | kitten, kitty, pussycat, moggy | pet | 2-3 | black white grey orange brown | 🐱 | w+=garden
rabbit | bunny, bunny rabbit | pet | 2 | white brown grey black | 🐰 | w+=~countryside,~woods wildanimal=s farmanimal=s
hamster | | pet | 1 | brown gold white | 🐹 | w=home
guinea pig | cavy | pet | 2 | brown white black orange | 🐹 |
goldfish | fish | pet | 1 | orange gold | 🐟 | legs=0 water=y w=home mat=flesh
budgie | budgerigar, parakeet | pet | 1 | green blue yellow | 🦜 | legs=2 flies=y
tortoise | | pet | 2-3 | brown green | 🐢 | w+=garden
mouse | mice | pet | 1 | grey brown white | 🐭 | w+=~woods,~countryside pet=s wildanimal=s
parrot | macaw | bird | 2 | red green blue yellow | 🦜 | w=hot,zoo,~home,woods pet=s
pony | | farm | 4-5 | brown white black grey | 🐴 | ride=y pet=s
# ---------------------------------------------------------------- farm
cow | cattle, bull, calf | farm | 5 | black white brown | 🐄 | w+=countryside
pig | piglet, hog | farm | 4 | pink brown | 🐷 |
sheep | lamb, ewe, ram | farm | 4 | white black | 🐑 |
goat | billy goat, kid | farm | 4 | white brown black | 🐐 |
horse | stallion, mare, foal | farm | 5 | brown black white grey | 🐎 | ride=y
donkey | | farm | 4-5 | grey brown | 🫏 | ride=y w+=beach
chicken | hen, rooster, cockerel, chick | farm | 2 | brown white red | 🐔 | legs=2 flies=s eat=s
duck | duckling | bird | 2 | white brown green | 🦆 | w=river,park,~farm flies=y water=y farmanimal=s
goose | geese | bird | 3 | white grey | 🪿 | w=~farm,river,park water=y farmanimal=s
turkey | | farm | 3-4 | brown black red | 🦃 | legs=2 flies=s
llama | alpaca | farm | 5 | white brown | 🦙 | ride=s w+=zoo
# ---------------------------------------------------------------- wild
lion | lioness | wild | 5 | gold brown | 🦁 | w=zoo,hot
tiger | | wild | 5 | orange black white | 🐯 | w=zoo,hot,woods water=s
elephant | | wild | 5 | grey | 🐘 | w=zoo,hot ride=s
giraffe | | wild | 5 | yellow brown | 🦒 | w=zoo,hot
zebra | | wild | 5 | black white | 🦓 | w=zoo,hot
monkey | chimp, chimpanzee | wild | 3-4 | brown black | 🐒 | w=zoo,hot,woods legs=2
gorilla | | wild | 5 | black grey | 🦍 | w=zoo,hot,woods legs=2
kangaroo | wallaby | wild | 4-5 | brown grey | 🦘 | w=zoo,hot legs=2
koala | koala bear | wild | 3 | grey | 🐨 | w=zoo,hot,woods
panda | giant panda | wild | 5 | black white | 🐼 | w=zoo,woods
polar bear | | wild | 5 | white | 🐻‍❄️ | w=cold,zoo,sea water=y
bear | brown bear, grizzly | wild | 5 | brown black | 🐻 | w=woods,zoo water=s
fox | cub | wild | 3-4 | orange red white | 🦊 | w=woods,countryside,~town,~garden
badger | | wild | 3-4 | black white grey | 🦡 | w=woods,countryside
hedgehog | hedgepig | wild | 1-2 | brown | 🦔 | w=garden,woods,countryside hold=s
squirrel | | wild | 2 | grey red brown | 🐿️ | w=park,woods,garden
deer | stag, doe, reindeer | wild | 5 | brown | 🦌 | w=woods,countryside,~cold
wolf | | wild | 4 | grey white black | 🐺 | w=woods,cold,zoo
rhinoceros | rhino | wild | 5 | grey | 🦏 | w=zoo,hot
hippopotamus | hippo | wild | 5 | grey pink | 🦛 | w=zoo,hot,river water=y
camel | dromedary | wild | 5 | brown yellow | 🐫 | w=hot,zoo ride=y
crocodile | alligator, croc | reptile | 5 | green brown | 🐊 | w=river,hot,zoo water=y pet=n
snake | python, cobra, adder, serpent | reptile | 2-5 | green brown black yellow | 🐍 | legs=0 w=hot,zoo,~woods,~countryside water=s
frog | froglet | reptile | 1 | green brown | 🐸 | w=river,garden water=y hold=s pet=n
toad | | reptile | 1 | brown green | 🐸 | w=river,garden water=y hold=s pet=n
lizard | gecko | reptile | 1-2 | green brown | 🦎 | w=hot,~zoo,~home
chameleon | | reptile | 1-2 | green any | 🦎 | w=hot,zoo,woods
tadpole | | reptile | 1 | black brown | 🐸 | legs=0 w=river water=y pet=n
bat | | wild | 1 | black brown | 🦇 | legs=2 flies=y w=woods,~countryside,~town
mole | | wild | 1-2 | black | 🐾 | w=garden,countryside
otter | | wild | 3 | brown | 🦦 | w=river,~sea,zoo water=y
beaver | | wild | 3-4 | brown | 🦫 | w=river,woods water=y
sloth | | wild | 3 | brown grey | 🦥 | w=hot,woods,zoo
cheetah | | wild | 5 | yellow gold black | 🐆 | w=hot,zoo
meerkat | | wild | 2 | brown | 🐾 | w=hot,zoo
skunk | | wild | 2-3 | black white | 🦨 | w=woods,countryside
raccoon | racoon | wild | 3 | grey black | 🦝 | w=woods,town
moose | elk | wild | 5 | brown | 🫎 | w=woods,cold
leopard | jaguar | wild | 5 | gold yellow black | 🐆 | w=hot,zoo,woods
mole rat | | wild | 1 | pink | 🐾 | w=hot,zoo
# ---------------------------------------------------------------- birds
owl | barn owl | bird | 2 | brown white grey | 🦉 | w=woods,countryside,~zoo
eagle | | bird | 3-4 | brown white | 🦅 | w=sky,countryside,~zoo
penguin | | bird | 3-4 | black white | 🐧 | w=cold,zoo,sea flies=n water=y
robin | robin redbreast | bird | 1 | red brown | 🐦 | w=garden,park,woods
pigeon | dove | bird | 2 | grey white | 🕊️ | w=town,park,garden
swan | cygnet | bird | 4 | white black | 🦢 | w=river,park water=y
flamingo | | bird | 4 | pink | 🦩 | w=zoo,hot,river water=y
peacock | peafowl, peahen | bird | 4 | blue green | 🦚 | w=zoo,park,~hot flies=s
ostrich | | bird | 5 | black white brown | 🐦 | w=hot,zoo flies=n ride=s
seagull | gull | bird | 2-3 | white grey | 🐦 | w=sea,beach,town water=s
crow | raven, rook | bird | 2 | black | 🐦‍⬛ | w=countryside,town,park
woodpecker | | bird | 2 | red black white green | 🐦 | w=woods,~garden
puffin | | bird | 2 | black white orange | 🐦 | w=sea,cold water=y
toucan | | bird | 2 | black yellow orange | 🐦 | w=hot,woods,zoo
hummingbird | | bird | 1 | green blue purple | 🐦 | w=hot,garden
blue tit | tit | bird | 1 | blue yellow | 🐦 | w=garden,park,woods
kingfisher | | bird | 1 | blue orange | 🐦 | w=river water=s
# ---------------------------------------------------------------- sea
shark | great white | sea | 5 | grey white | 🦈 |
whale | blue whale, killer whale, orca | sea | 5 | grey blue black white | 🐋 |
dolphin | porpoise | sea | 5 | grey blue | 🐬 | w+=zoo
octopus | | sea | 2-4 | red orange purple pink | 🐙 | legs=8
jellyfish | | sea | 1-3 | pink purple white blue | 🪼 | w+=beach
crab | | sea | 1-2 | red orange brown | 🦀 | legs=10 w+=beach eat=s hold=s
lobster | | sea | 2 | red blue | 🦞 | legs=10 eat=s
starfish | sea star | sea | 1 | orange red pink | ⭐ | legs=0 w+=beach hold=y
seahorse | sea horse | sea | 1 | yellow orange brown | 🐠 |
sea turtle | turtle, terrapin | reptile | 4 | green brown | 🐢 | legs=4 w=sea,beach water=y pet=n wildanimal=y
seal | sea lion | sea | 5 | grey black brown | 🦭 | legs=0 w+=beach,zoo,cold
walrus | | sea | 5 | brown | 🦭 | w+=cold legs=0
clownfish | | sea | 1 | orange white | 🐠 | w+=hot
squid | | sea | 2-5 | pink white red | 🦑 | legs=10
stingray | ray | sea | 3-5 | grey brown | 🐟 |
prawn | shrimp | sea | 1 | pink grey | 🦐 | legs=10 eat=s smkt=s
goldfish bowl | fish bowl, fishbowl | home | 3 | silver | 🐟 | mat=glass water=y
# ---------------------------------------------------------------- minibeasts
bee | bumblebee, honeybee | bug | 1 | yellow black | 🐝 | flies=y hold=n
butterfly | | bug | 1 | any | 🦋 | flies=y
ladybird | ladybug | bug | 1 | red black | 🐞 | flies=y hold=y
ant | ants | bug | 1 | black red brown | 🐜 | w+=~kitchen
spider | tarantula | bug | 1-2 | black brown | 🕷️ | legs=8 w+=~bathroom
snail | | bug | 1 | brown | 🐌 | legs=0 hold=y
worm | earthworm | bug | 1 | pink brown | 🪱 | legs=0 hold=y
caterpillar | | bug | 1 | green yellow black | 🐛 | legs=16 hold=y
dragonfly | | bug | 1 | blue green | 🪰 | flies=y w=river,garden
grasshopper | cricket | bug | 1 | green brown | 🦗 | w=garden,countryside,park
beetle | | bug | 1 | black brown green | 🪲 | flies=s
wasp | | bug | 1 | yellow black | 🐝 | flies=y hold=n
slug | | bug | 1 | black brown orange | 🐌 | legs=0
moth | | bug | 1 | brown grey white | 🦋 | flies=y w+=~home
fly | housefly, bluebottle | bug | 1 | black | 🪰 | flies=y w+=home hold=n
woodlouse | | bug | 1 | grey | 🪲 | legs=14 w=garden,woods
# ---------------------------------------------------------------- fruit
apple | | fruit | 1 | red green yellow | 🍎 | w+=~garden
banana | | fruit | 1 | yellow | 🍌 | w+=hot
orange | | fruit | 1 | orange | 🍊 | w+=hot
strawberry | | fruit | 1 | red | 🍓 | w+=~garden,fridge
grapes | grape | fruit | 1 | green purple | 🍇 |
pear | | fruit | 1 | green yellow | 🍐 | w+=~garden
pineapple | | fruit | 2 | yellow brown green | 🍍 | w+=hot
watermelon | | fruit | 3 | green red | 🍉 | w+=hot
lemon | | fruit | 1 | yellow | 🍋 | w+=hot
cherry | cherries | fruit | 1 | red | 🍒 |
peach | nectarine | fruit | 1 | orange pink yellow | 🍑 |
plum | | fruit | 1 | purple red | 🫐 |
kiwi | kiwi fruit | fruit | 1 | brown green | 🥝 |
mango | | fruit | 1 | orange yellow green red | 🥭 | w+=hot
raspberry | raspberries | fruit | 1 | red | 🍓 | w+=~garden
blueberry | blueberries | fruit | 1 | blue purple | 🫐 |
coconut | | fruit | 2 | brown white | 🥥 | w+=hot,beach
lime | | fruit | 1 | green | 🍋‍🟩 | w+=hot
satsuma | tangerine, clementine, mandarin | fruit | 1 | orange | 🍊 |
apricot | | fruit | 1 | orange | 🍑 |
pomegranate | | fruit | 1 | red | 🍎 | w+=hot
grapefruit | | fruit | 1 | yellow pink | 🍊 |
blackberry | blackberries, bramble | fruit | 1 | black purple | 🫐 | w+=countryside,woods
avocado | | fruit | 1 | green black | 🥑 | w+=hot isveg=s
melon | honeydew, cantaloupe | fruit | 2-3 | green yellow orange | 🍈 |
# ---------------------------------------------------------------- vegetables
carrot | | veg | 1 | orange | 🥕 |
potato | spud | veg | 1 | brown yellow | 🥔 | w=kitchen,shop,~garden,farm
broccoli | | veg | 1-2 | green | 🥦 |
cabbage | | veg | 2 | green purple | 🥬 |
cauliflower | | veg | 2 | white | 🥦 |
onion | | veg | 1 | brown white red | 🧅 | w=kitchen,shop
garlic | | veg | 1 | white | 🧄 | w=kitchen,shop
tomato | cherry tomato | veg | 1 | red | 🍅 | isfruit=s
cucumber | | veg | 1-2 | green | 🥒 | isfruit=s
lettuce | | veg | 2 | green | 🥬 |
peas | pea, garden peas | veg | 1 | green | 🫛 | w+=~freezer
sweetcorn | corn, corn on the cob | veg | 1 | yellow | 🌽 | w+=farm
mushroom | toadstool | veg | 1 | white brown | 🍄 | w+=woods
pumpkin | | veg | 3-4 | orange | 🎃 | w+=farm hold=s isfruit=s
pepper | bell pepper, capsicum | veg | 1 | red green yellow orange | 🫑 | isfruit=s
celery | | veg | 1-2 | green | 🥬 |
brussels sprout | sprout, sprouts, brussel sprout | veg | 1 | green | 🥬 |
parsnip | | veg | 1 | white yellow | 🥕 |
beetroot | | veg | 1 | purple red | 🫜 |
leek | | veg | 2 | green white | 🥬 |
courgette | zucchini | veg | 1-2 | green | 🥒 | isfruit=s
aubergine | eggplant | veg | 1 | purple | 🍆 | isfruit=s
spinach | | veg | 1 | green | 🥬 |
chilli | chili, chilli pepper | veg | 1 | red green | 🌶️ | w+=hot isfruit=s
# ---------------------------------------------------------------- meals and food
bread | loaf | bakery | 2 | brown white | 🍞 |
toast | | bakery | 1 | brown | 🍞 | w=kitchen hot=y smkt=n
sandwich | sarnie, butty | meal | 1 | any | 🥪 | hot=n smkt=y
pizza | | meal | 2-3 | red yellow | 🍕 | hot=y w+=~shop
burger | hamburger, cheeseburger | meal | 1 | brown | 🍔 | hot=y
chips | fries, french fries | meal | 1 | yellow gold | 🍟 | hot=y
crisps | potato chips, packet of crisps | snack | 1 | yellow | 🥔 | mat=food,plastic
spaghetti | pasta, noodles | meal | 1-2 | yellow | 🍝 | hot=y
rice | | meal | 1 | white brown | 🍚 | hot=s smkt=y
soup | | meal | 2 | any | 🍲 | hot=y smkt=y mat=liquid,food
egg | eggs, boiled egg | dairy | 1 | white brown | 🥚 | w+=farm natural=y
cheese | cheddar | dairy | 1-2 | yellow white orange | 🧀 |
butter | | spread | 1 | yellow | 🧈 | w+=fridge
yoghurt | yogurt | dairy | 1 | white pink | 🥛 |
cereal | cornflakes, breakfast cereal | snack | 2 | brown yellow | 🥣 | mat=food,paper
porridge | oats, oatmeal | meal | 1 | white | 🥣 | hot=y smkt=y
pancake | pancakes, crepe | bakery | 1-2 | brown yellow | 🥞 | hot=s smkt=s
waffle | | bakery | 1 | brown gold | 🧇 | hot=s
sausage | banger, sausages | meal | 1 | brown pink | 🌭 | w+=fridge hot=s smkt=y
bacon | | meal | 1 | pink red brown | 🥓 | w+=fridge hot=s smkt=y
fish fingers | fish finger, fish sticks | meal | 1 | orange gold | 🐟 | w+=freezer hot=y smkt=y
hot dog | hotdog | meal | 1 | brown red yellow | 🌭 | hot=y
cake | sponge cake, chocolate cake | bakery | 2-3 | any | 🍰 | sweet=y
birthday cake | | party | 2-3 | any | 🎂 | eat=y mat=food sweet=y smkt=s baked=y w=home,~shop
cupcake | fairy cake | bakery | 1 | any | 🧁 | sweet=y
biscuit | cookie, biscuits | bakery | 1 | brown gold | 🍪 | sweet=y
doughnut | donut | bakery | 1 | brown pink | 🍩 | sweet=y
ice cream | ice-cream, cone, ice cream cone | sweet | 1 | white pink brown | 🍦 | w=fridge,shop,beach,~freezer hot=n
ice lolly | lolly, popsicle | sweet | 1 | any | 🍭 | w=shop,beach,~freezer hot=n
jelly | | sweet | 2 | red green orange | 🍮 | w+=fridge
chocolate bar | chocolate, choc | sweet | 1 | brown | 🍫 | mat=food,paper,plastic
lollipop | lolly pop, sucker | sweet | 1 | any | 🍭 | mat=food,plastic
popcorn | | snack | 1 | white yellow | 🍿 |
marshmallow | marshmallows | sweet | 1 | white pink | 🍡 |
honey | | spread | 1 | gold yellow | 🍯 | natural=y mat=liquid,food
jam | jelly jam, preserve, strawberry jam | spread | 1 | red purple | 🍓 | mat=food,glass
peanut butter | | spread | 1 | brown | 🥜 | mat=food,glass,plastic
croissant | | bakery | 1 | gold brown | 🥐 |
muffin | | bakery | 1 | brown | 🧁 | sweet=s
pie | apple pie, pork pie | bakery | 1-2 | brown gold | 🥧 | hot=s
crumpet | | bakery | 1 | yellow brown | 🫓 |
scone | | bakery | 1 | brown gold | 🫓 | sweet=s
jacket potato | baked potato | meal | 1 | brown white | 🥔 | hot=y smkt=n
baked beans | beans | meal | 1 | orange | 🫘 | hot=s smkt=y mat=food,metal
sushi | | meal | 1 | white green pink | 🍣 | hot=n
taco | | meal | 1 | yellow brown | 🌮 | hot=s
curry | | meal | 2 | yellow orange brown | 🍛 | hot=y
custard | | sweet | 1-2 | yellow | 🍮 | mat=liquid,food
candy floss | cotton candy | sweet | 1-2 | pink blue | 🍭 | w=shop,~beach,~town
toffee apple | candy apple | sweet | 1 | red | 🍎 |
gingerbread man | gingerbread | bakery | 1 | brown | 🍪 | sweet=y
pretzel | | snack | 1 | brown | 🥨 |
roast dinner | sunday roast, roast | meal | 2-3 | brown green | 🍗 | hot=y smkt=n
fish and chips | | meal | 2 | gold yellow | 🐟 | hot=y smkt=n w=~beach,town
omelette | omelet | meal | 1-2 | yellow | 🍳 | hot=y smkt=n
pasta bake | lasagne, lasagna | meal | 2-3 | red yellow brown | 🍝 | hot=y
pizza slice | slice of pizza | meal | 1 | red yellow | 🍕 | hot=s
nuts | peanuts, peanut, almonds | snack | 1 | brown | 🥜 | natural=y grows=y
raisins | raisin, sultanas | snack | 1 | brown black | 🍇 | natural=y grows=y
sweets | sweet, candy, jelly babies | sweet | 1 | any | 🍬 | mat=food,plastic
# ---------------------------------------------------------------- drinks
milk | | drink | 2 | white | 🥛 | w=fridge,kitchen,shop,farm
tea | cup of tea, cuppa | drink | 1 | brown | 🍵 | hot=y smkt=s
coffee | | drink | 1 | brown black | ☕ | hot=y smkt=s
orange juice | juice, oj | drink | 1-2 | orange | 🧃 | w+=fridge hot=n
hot chocolate | cocoa | drink | 1 | brown | ☕ | hot=y smkt=s
lemonade | fizzy drink, pop | drink | 1-2 | white yellow | 🥤 | hot=n
milkshake | | drink | 1 | pink brown white | 🥤 | hot=n smkt=s
smoothie | | drink | 1 | pink purple green orange | 🥤 | hot=n
water | glass of water | drink | 1 | any | 💧 | natural=y mat=water w=kitchen,river,sea,~shop
# ---------------------------------------------------------------- plants and nature
tree | | tree | 5 | green brown | 🌳 | w+=countryside
oak tree | oak | tree | 5 | green brown | 🌳 | w+=countryside
christmas tree | fir tree, pine tree | tree | 4-5 | green | 🎄 | w=~home,woods,~shop hold=n
palm tree | | tree | 5 | green brown | 🌴 | w=hot,beach
flower | | plant | 1 | any | 🌸 | w+=shop hold=y
rose | | plant | 1 | red pink white yellow | 🌹 | hold=y
sunflower | | plant | 2-4 | yellow | 🌻 |
daisy | | plant | 1 | white yellow | 🌼 | w+=park,countryside hold=y
tulip | | plant | 1 | red yellow pink purple | 🌷 | hold=y
cactus | | plant | 1-5 | green | 🌵 | w=hot,~home
grass | lawn | plant | 1 | green | 🌱 | w=garden,park,countryside hold=s
dandelion | | plant | 1 | yellow | 🌼 | w+=park,countryside hold=y
seaweed | kelp | plant | 1-5 | green brown | 🌿 | w=sea,beach water=y
bamboo | | plant | 4-5 | green | 🎋 | w=hot,woods,zoo
holly | | plant | 2-4 | green red | 🌿 | w+=woods
ivy | | plant | 1-5 | green | 🌿 | w+=woods,town
bluebell | | plant | 1 | blue purple | 🪻 | w=woods,countryside hold=y
pot plant | house plant, houseplant | plant | 2-3 | green | 🪴 | w=home,~office hold=y mat=plant,ceramic
rock | stone, boulder | nature | 1-5 | grey brown | 🪨 | w=outside,beach,countryside
pebble | | nature | 1 | grey white brown | 🪨 | w=beach,river hold=y
seashell | shell, sea shell | nature | 1 | white pink | 🐚 | w=beach,sea hold=y mat=animal
feather | | nature | 1 | any | 🪶 | w=outside mat=animal hold=y flies=s
leaf | leaves | nature | 1 | green brown red orange yellow | 🍃 | w=outside,woods,garden,park mat=plant
pine cone | fir cone | nature | 1 | brown | 🌲 | w=woods,park mat=wood
acorn | | nature | 1 | brown green | 🌰 | w=woods,park mat=wood
conker | horse chestnut | nature | 1 | brown | 🌰 | w=woods,park mat=wood
stick | twig | nature | 1-2 | brown | 🪵 | w=woods,park,garden mat=wood
sand | | nature | 1 | yellow gold | 🏖️ | w=beach,~hot hold=s
snowflake | snow | nature | 1 | white | ❄️ | w=sky,cold mat=water hold=s
icicle | | nature | 1-2 | white silver | 🧊 | w=cold mat=water
puddle | | nature | 2-4 | brown grey | 💧 | w=road,park,outside mat=water hold=n water=y
mud | | nature | 1-3 | brown | 🟫 | w=outside,garden,countryside hold=s
sun | | sky | 5 | yellow orange | ☀️ | w=sky,space mat=fire
moon | | sky | 5 | white grey silver | 🌙 | w=sky,space mat=stone
star | | sky | 5 | white yellow | ⭐ | w=sky,space mat=fire
rainbow | | sky | 5 | any | 🌈 | mat=water
cloud | | sky | 5 | white grey | ☁️ | mat=water
lightning | thunderbolt | sky | 5 | white yellow | ⚡ | mat=fire
raindrop | rain | sky | 1 | blue | 💧 | mat=water hold=s
snowman | snow man | nature | 4 | white | ⛄ | natural=n mat=water w=garden,park,cold
icecube | ice cube, ice | nature | 1 | white | 🧊 | w=fridge,kitchen mat=water hold=y
# ---------------------------------------------------------------- kitchen
kettle | | appliance | 3 | white silver black | 🫖 | hold=y mat=plastic,metal
toaster | | appliance | 3 | silver white red | 🍞 | hold=y
teapot | tea pot | kitchen | 2 | white brown | 🫖 | mat=ceramic,metal
mug | cup | kitchen | 1 | any | ☕ | mat=ceramic smkt=y
plate | dinner plate | kitchen | 2 | white | 🍽️ | mat=ceramic,plastic smkt=y
bowl | cereal bowl | kitchen | 1-2 | white any | 🥣 | mat=ceramic,plastic smkt=y
fork | | kitchen | 1 | silver | 🍴 | smkt=y
knife | butter knife | kitchen | 1 | silver | 🔪 | smkt=y
spoon | teaspoon, tablespoon | kitchen | 1 | silver | 🥄 | smkt=y
saucepan | pan, pot | kitchen | 2-3 | silver black | 🍲 |
frying pan | skillet | kitchen | 2-3 | black silver | 🍳 |
oven | cooker, stove | appliance | 4 | white silver black | 🔥 | mat=metal hold=n
fridge | refrigerator | appliance | 4-5 | white silver | 🧊 | w=kitchen mat=metal
freezer | | appliance | 4-5 | white silver | 🧊 | mat=metal
microwave | microwave oven | appliance | 3-4 | white silver black | 📦 |
dishwasher | | appliance | 4 | white silver | 🍽️ | water=y
washing machine | | appliance | 4 | white | 🧺 | water=y w=kitchen,~bathroom
sink | | kitchen | 4 | silver white | 🚰 | mat=metal,ceramic hold=n water=y w+=bathroom
tap | faucet | kitchen | 1-2 | silver | 🚰 | hold=n water=y w+=bathroom
whisk | | kitchen | 1-2 | silver | 🥄 | smkt=s
rolling pin | | kitchen | 2 | brown | 🪵 | mat=wood
sieve | strainer | kitchen | 2 | silver | 🥄 | mat=metal,plastic
grater | cheese grater | kitchen | 2 | silver | 🧀 |
tin opener | can opener | kitchen | 1 | silver | 🥫 |
chopping board | cutting board | kitchen | 2-3 | brown white | 🪵 | mat=wood,plastic
oven glove | oven mitt | kitchen | 2 | any | 🧤 | mat=fabric
tea towel | dish towel | kitchen | 2 | any | 🧺 | mat=fabric smkt=y
lunchbox | lunch box | kitchen | 2-3 | any | 🍱 | mat=plastic,metal w+=school
egg cup | eggcup | kitchen | 1 | any | 🥚 | mat=ceramic,plastic
jug | pitcher, milk jug | kitchen | 2 | white any | 🫗 | mat=glass,plastic,ceramic
kitchen scales | weighing scales, scales | kitchen | 2-3 | silver white | ⚖️ | elec=s
blender | liquidiser | appliance | 3 | silver black white | 🥤 | hold=y
apron | pinny | clothes | 2-3 | any | 👩‍🍳 | w=kitchen wear=y
bin | dustbin, rubbish bin, wheelie bin | home | 3-4 | black grey green | 🗑️ | w=kitchen,~garden,~road hold=s
bottle | water bottle | kitchen | 1-2 | any | 🍼 | mat=plastic,glass smkt=y
jar | jam jar | kitchen | 1 | silver | 🫙 | mat=glass
straw | drinking straw | kitchen | 1 | any | 🥤 | mat=plastic,paper smkt=y
tin foil | kitchen foil, foil | kitchen | 1-2 | silver | 🥡 | mat=metal smkt=y
kitchen roll | paper towel | kitchen | 2 | white | 🧻 | mat=paper smkt=y
lunchbag | packed lunch | misc | 2 | any | 🥪 | mat=fabric,plastic,paper w=school,home
# ---------------------------------------------------------------- furniture and home
bed | bunk bed | furniture | 5 | any | 🛏️ | w=bedroom mat=wood,metal
chair | | furniture | 4 | any | 🪑 | w=home,school,office,kitchen mat=wood,plastic,metal hold=s
table | kitchen table | furniture | 4-5 | brown white | 🪑 | w=home,kitchen,school
sofa | couch, settee | furniture | 5 | any | 🛋️ | w=livingroom mat=fabric,leather
armchair | | furniture | 4 | any | 🛋️ | w=livingroom mat=fabric,leather
wardrobe | | furniture | 5 | brown white | 🚪 | w=bedroom
bookcase | bookshelf, shelves | furniture | 4-5 | brown white | 📚 | w=home,school
desk | | furniture | 4-5 | brown white | 🪑 | w=school,office,bedroom
lamp | table lamp, light | home | 2-3 | any | 💡 | elec=y mat=metal,plastic,glass
mirror | | home | 2-4 | silver | 🪞 | mat=glass w=bathroom,bedroom,home
clock | wall clock | home | 2 | any | 🕰️ | elec=y w=home,school,kitchen
alarm clock | | home | 1-2 | any | ⏰ | elec=y w=bedroom
curtains | curtain | home | 4-5 | any | 🪟 | mat=fabric hold=s
carpet | | home | 5 | any | 🟫 | mat=fabric hold=n
rug | mat | home | 4 | any | 🟫 | mat=fabric
cushion | | home | 2-3 | any | 🛋️ | mat=fabric w=livingroom
pillow | | home | 3 | white | 🛏️ | mat=fabric w=bedroom
duvet | quilt, blanket | home | 4-5 | any | 🛏️ | mat=fabric w=bedroom
door | front door | home | 5 | any | 🚪 | mat=wood hold=n
window | | home | 4-5 | silver white | 🪟 | mat=glass hold=n
stairs | staircase, steps | home | 5 | any | 🪜 | mat=wood,stone hold=n
light bulb | bulb, lightbulb | home | 1 | white silver | 💡 | mat=glass elec=y smkt=y
radiator | heater | home | 4 | white | ♨️ | mat=metal hold=n
fireplace | fire | home | 4-5 | black red | 🔥 | mat=stone,brick hold=n w=livingroom
candle | | home | 1 | white any | 🕯️ | mat=wax smkt=y
vase | flower vase | home | 2 | any | 🏺 | mat=glass,ceramic
picture frame | photo frame, frame | home | 2 | any | 🖼️ | mat=wood,metal,glass
doormat | door mat | home | 3-4 | brown | 🟫 | mat=fabric,rubber
letterbox | postbox, post box | home | 2-4 | red | 📮 | mat=metal hold=n w=town,~road
key | door key | misc | 1 | silver gold | 🔑 | mat=metal
doorbell | door bell | home | 1 | white | 🔔 | elec=s hold=n
umbrella | brolly | misc | 2-4 | any | ☂️ | mat=fabric,metal w=home,outside
laundry basket | washing basket | home | 3-4 | white any | 🧺 | w=bathroom,bedroom
ironing board | | home | 4 | white any | 🧺 | mat=metal,fabric
iron | clothes iron | appliance | 2 | white silver blue | 🧺 | w=home hold=y
vacuum cleaner | hoover, vacuum | appliance | 4 | any | 🧹 | w=home hold=s
broom | brush, sweeping brush | home | 4 | any | 🧹 | mat=wood,plastic
mop | | home | 4 | any | 🧹 | mat=fabric,wood,plastic
bucket | pail | home | 3 | any | 🪣 | w+=garden,beach
dustpan and brush | dustpan | home | 2 | any | 🧹 |
clothes peg | peg, pegs | home | 1 | any | 📎 | mat=plastic,wood w+=garden
washing line | clothesline | garden | 4-5 | white any | 🧺 | hold=s
plug | | home | 1 | white black | 🔌 | elec=y
battery | batteries | misc | 1 | any | 🔋 | elec=y mat=metal smkt=y
coat hanger | hanger | home | 2 | any | 👔 | mat=plastic,metal,wood w=bedroom
bookmark | | school | 1 | any | 🔖 | mat=paper
cardboard box | box | misc | 2-4 | brown | 📦 | mat=paper
shopping bag | carrier bag, bag | misc | 2-3 | any | 🛍️ | mat=plastic,fabric,paper w+=shop
basket | | misc | 3 | brown | 🧺 | mat=wood,plant
tissue | tissues, hanky | bathroom | 1 | white | 🤧 | mat=paper smkt=y w=home
torch | flashlight | tech | 1-2 | black silver any | 🔦 | elec=y
# ---------------------------------------------------------------- bathroom
toothbrush | | bathroom | 1 | any | 🪥 | smkt=y elec=s
toothpaste | | bathroom | 1 | white | 🪥 | smkt=y
bath | bathtub | bathroom | 5 | white | 🛁 | hold=n water=y mat=ceramic,plastic
shower | | bathroom | 5 | white silver | 🚿 | hold=n water=y mat=metal,glass,plastic
toilet | loo, lavatory | bathroom | 4 | white | 🚽 | hold=n water=y mat=ceramic
towel | bath towel | bathroom | 2-4 | any | 🛁 | mat=fabric smkt=s
soap | bar of soap | bathroom | 1 | any | 🧼 | smkt=y mat=wax
shampoo | | bathroom | 1 | any | 🧴 | smkt=y mat=liquid,plastic
sponge | | bathroom | 1 | yellow any | 🧽 | w+=kitchen smkt=y
hairbrush | brush | bathroom | 1 | any | 🪮 | w+=bedroom
comb | | bathroom | 1 | any | 🪮 | w+=bedroom smkt=y
plaster | band-aid, bandage | bathroom | 1 | pink brown | 🩹 | smkt=y mat=fabric,plastic
hairdryer | hair dryer | tech | 2 | any | 💨 | w=bathroom,bedroom
toilet roll | toilet paper, loo roll | bathroom | 1 | white | 🧻 | mat=paper smkt=y
rubber duck | rubber ducky, bath duck | toy | 1 | yellow | 🦆 | w=bathroom mat=rubber,plastic water=y
# ---------------------------------------------------------------- clothes
hat | sun hat | clothes | 2 | any | 👒 |
baseball cap | cap | clothes | 2 | any | 🧢 |
scarf | | clothes | 2-3 | any | 🧣 | w+=~cold
gloves | glove | clothes | 1 | any | 🧤 | w+=~cold mat=fabric,leather,wool
mittens | mitten, mitts | clothes | 1 | any | 🧤 | w+=~cold
coat | jacket, anorak | clothes | 3-4 | any | 🧥 |
jumper | sweater, pullover | clothes | 3 | any | 🧶 | mat=fabric
t-shirt | tshirt, tee, t shirt | clothes | 2-3 | any | 👕 |
jeans | | clothes | 3 | blue black | 👖 |
shorts | | clothes | 2 | any | 🩳 | w+=beach
skirt | | clothes | 2-3 | any | 👗 |
dress | | clothes | 3-4 | any | 👗 |
socks | sock | clothes | 1 | any | 🧦 | smkt=s
shoes | shoe | clothes | 2 | black brown any | 👞 | mat=leather,fabric,rubber
trainers | trainer, sneakers, running shoes | clothes | 2 | white any | 👟 | mat=fabric,rubber
wellies | wellington boots, wellingtons, rain boots, wellies boots | clothes | 2-3 | green black any | 🥾 | mat=rubber w+=garden,countryside
slippers | slipper | clothes | 2 | any | 🥿 |
pyjamas | pajamas, pjs, jammies | clothes | 3 | any | 🛌 |
swimsuit | swimming costume, cossie, trunks, swimming trunks | clothes | 2 | any | 🩱 | w+=beach water=y
sunglasses | shades | clothes | 1 | black any | 🕶️ | mat=plastic,glass w+=beach
watch | wristwatch | clothes | 1 | any | ⌚ | mat=metal,plastic,leather elec=s
belt | | clothes | 2-3 | brown black | 🪢 | mat=leather
tie | necktie | clothes | 2 | any | 👔 | w+=school,office
crown | | party | 2 | gold | 👑 | mat=metal,paper wear=y w=,~home
necklace | | clothes | 1 | gold silver | 📿 | mat=metal
ring | | clothes | 1 | gold silver | 💍 | mat=metal
backpack | rucksack, school bag, schoolbag | misc | 3 | any | 🎒 | mat=fabric w=school,home wear=y
handbag | purse | misc | 2-3 | any | 👜 | mat=leather,fabric
wallet | | misc | 1 | brown black | 👛 | mat=leather
raincoat | mac, cagoule | clothes | 3-4 | yellow any | 🧥 | mat=plastic,fabric
dressing gown | bathrobe, robe | clothes | 3-4 | any | 🥋 | w=bedroom,bathroom
hoodie | hooded top | clothes | 3 | any | 🧥 |
flip-flops | flip flops, flipflops, sandals | clothes | 1-2 | any | 🩴 | mat=rubber,plastic w+=beach
bobble hat | woolly hat, beanie | clothes | 2 | any | 🧶 | w+=~cold
school uniform | uniform | clothes | 3 | grey blue black any | 🏫 | w=school,bedroom
# ---------------------------------------------------------------- school and writing
pencil | | school | 1 | yellow any | ✏️ | mat=wood
pen | biro | school | 1 | blue black any | 🖊️ |
crayon | crayons | school | 1 | any | 🖍️ | mat=wax
felt-tip pen | felt tip, felt tips, marker, felt pen | school | 1 | any | 🖍️ |
rubber | eraser | school | 1 | white pink | 🧽 | mat=rubber
ruler | | school | 1-2 | any | 📏 | mat=plastic,wood
scissors | | school | 1 | any | ✂️ | mat=metal,plastic
glue stick | glue | school | 1 | white any | 🧴 |
sticky tape | sellotape, tape, sticky-tape | school | 1 | any | 📼 |
stapler | | school | 1 | black any | 📎 | mat=metal w+=office
paperclip | paper clip | school | 1 | silver | 📎 | mat=metal w+=office
notebook | exercise book, jotter | school | 1-2 | any | 📓 | mat=paper
book | storybook | school | 1-2 | any | 📖 | mat=paper
envelope | | school | 1 | white brown | ✉️ | mat=paper w=home,office
stamp | postage stamp | school | 1 | any | 📮 | mat=paper w=home,office
paintbrush | paint brush | school | 1 | any | 🖌️ | mat=wood,plastic
globe | | school | 3 | blue green | 🌍 | mat=plastic
calculator | | tech | 1 | black grey | 🧮 | w=school,office
pencil case | | school | 1-2 | any | ✏️ | mat=fabric,plastic
whiteboard | | school | 4-5 | white | 🧑‍🏫 | hold=n mat=plastic,metal
chalk | | school | 1 | white any | 🖍️ | mat=stone w+=~playground
map | | school | 1-2 | any | 🗺️ | mat=paper w=~home,~school
newspaper | paper | misc | 2-3 | white grey | 📰 | mat=paper smkt=y
comic | comic book, magazine | misc | 1-2 | any | 📰 | mat=paper smkt=y
birthday card | card, greetings card | party | 1 | any | 💌 | mat=paper smkt=y
sticker | stickers | school | 1 | any | 🏷️ | mat=paper,plastic
paint | paints, poster paint | school | 1 | any | 🎨 | mat=liquid
# ---------------------------------------------------------------- toys and games
teddy bear | teddy, cuddly toy, soft toy | toy | 2 | brown any | 🧸 | mat=fabric
doll | dolly, baby doll | toy | 2 | any | 🪆 |
ball | bouncy ball | toy | 1-3 | any | ⚽ | mat=rubber,plastic w+=park,garden
kite | | toy | 3-4 | any | 🪁 | flies=y mat=fabric,plastic w=park,beach,~home
yo-yo | yoyo | toy | 1 | any | 🪀 |
skipping rope | jump rope | toy | 2 | any | 🪢 | w+=playground,school
jigsaw puzzle | jigsaw, puzzle | toy | 2-3 | any | 🧩 | mat=paper
toy bricks | building bricks, building blocks, blocks, lego | toy | 1 | any | 🧱 |
train set | toy train | toy | 2-4 | any | 🚂 | elec=s wheels=s
toy car | model car | toy | 1 | any | 🚗 | wheels=4 mat=metal,plastic
rocking horse | | toy | 4 | brown white | 🐴 | mat=wood ride=y legs=4
spinning top | top | toy | 1 | any | 🪀 | mat=wood,plastic
marbles | marble | toy | 1 | any | 🔮 | mat=glass
dice | die | toy | 1 | white red | 🎲 | mat=plastic
playing cards | pack of cards, cards, deck of cards | toy | 1 | white red black | 🃏 | mat=paper
board game | | toy | 3 | any | 🎲 | mat=paper
chess set | chess | toy | 3 | black white | ♟️ | mat=wood,plastic
balloon | balloons | party | 1-2 | any | 🎈 | mat=rubber flies=s
bubble wand | bubbles | toy | 1 | any | 🫧 | mat=plastic,liquid w+=garden,park
play dough | playdough, modelling clay, plasticine | toy | 1 | any | 🟣 | mat=food
skateboard | | toy | 3 | any | 🛹 | wheels=4 ride=y mat=wood w=park,road,~home
trampoline | | toy | 5 | black blue | 🤸 | w=garden,~park hold=n mat=metal,fabric
swing | swings | toy | 4-5 | any | 🛝 | w=playground,park,garden hold=n mat=metal,rubber,wood
slide | | toy | 5 | any | 🛝 | w=playground,park,~garden hold=n mat=metal,plastic
sandcastle | sand castle | toy | 2-3 | yellow | 🏰 | w=beach mat=stone natural=n hold=n
puppet | glove puppet, hand puppet | toy | 2 | any | 🧤 | mat=fabric
dolls house | doll's house, dollhouse | toy | 4 | any | 🏠 | mat=wood,plastic
puzzle cube | magic cube, rubik's cube, rubiks cube | toy | 1 | any | 🧊 |
hula hoop | hoop | toy | 4 | any | ⭕ | w+=garden,playground
water pistol | water gun, squirt gun | toy | 1-2 | any | 🔫 | water=y w+=garden,beach
frisbee | flying disc | toy | 2 | any | 🥏 | flies=s w+=park,beach
toy robot | robot | toy | 2 | silver any | 🤖 | elec=y mat=plastic,metal
jack-in-the-box | jack in the box | toy | 2 | any | 🎁 |
snow globe | snowglobe | home | 1 | any | 🔮 | mat=glass water=y
bucket and spade | spade and bucket | toy | 2-3 | any | 🪣 | w=beach
remote control car | rc car | toy | 2 | any | 🏎️ | elec=y wheels=4
toy drum | | music | 2-3 | red any | 🥁 | toy=y mat=plastic,metal
pogo stick | | toy | 4 | any | 🦘 | ride=s
space hopper | | toy | 3 | orange | 🟠 | mat=rubber ride=y
# ---------------------------------------------------------------- music
piano | | music | 5 | black white brown | 🎹 | hold=n w=home,school
guitar | | music | 4 | brown any | 🎸 | mat=wood
violin | fiddle | music | 2-3 | brown | 🎻 | mat=wood
drum | drums, drum kit | music | 3-5 | any | 🥁 | mat=wood,metal,plastic hold=s
trumpet | | music | 3 | gold | 🎺 | mat=metal
recorder | | music | 1-2 | white brown | 🪈 | mat=plastic,wood w=school
flute | | music | 2 | silver | 🪈 | mat=metal
xylophone | glockenspiel | music | 3 | any | 🎼 | mat=wood,metal w=school
tambourine | | music | 2 | brown silver | 🪘 | mat=wood,metal
harp | | music | 5 | gold brown | 🎼 | mat=wood hold=n
triangle | | music | 1 | silver | 🔺 | mat=metal w=school
harmonica | mouth organ | music | 1 | silver | 🎼 | mat=metal
cello | double bass | music | 5 | brown | 🎻 | mat=wood hold=n
saxophone | sax | music | 4 | gold | 🎷 | mat=metal
bagpipes | | music | 4 | any | 🎼 | mat=fabric,wood
# ---------------------------------------------------------------- sport
tennis racket | racket, racquet | sport | 3 | any | 🎾 | mat=metal,plastic
tennis ball | | sport | 1 | yellow green | 🎾 | mat=rubber
cricket bat | | sport | 4 | brown | 🏏 | mat=wood
golf club | | sport | 4 | silver black | 🏌️ | mat=metal
football | soccer ball | sport | 2-3 | white black any | ⚽ | mat=leather,plastic w+=park,garden
rugby ball | | sport | 3 | white brown | 🏉 | mat=leather,plastic
basketball | | sport | 3 | orange | 🏀 | mat=rubber,leather
hockey stick | | sport | 4 | any | 🏑 | mat=wood,plastic
bowling ball | | sport | 2-3 | any | 🎳 | mat=plastic
skis | ski | sport | 4-5 | any | 🎿 | w=cold,mountains ride=s
ice skates | skates | sport | 2-3 | white black | ⛸️ | w=cold,~town wear=y
swimming goggles | goggles | sport | 1 | any | 🥽 | water=y w=~town,beach wear=y
helmet | bike helmet, crash helmet | sport | 2-3 | any | ⛑️ | wear=y
medal | gold medal | sport | 1 | gold silver | 🏅 | mat=metal
trophy | cup | sport | 2-4 | gold silver | 🏆 | mat=metal w=home,school
boxing gloves | | sport | 2 | red | 🥊 | mat=leather wear=y
dartboard | darts | sport | 3 | black red green | 🎯 | w=home,~livingroom
roller skates | rollerskates, roller blades, rollerblades | sport | 2-3 | any | 🛼 | wheels=8 ride=s wear=y
surfboard | | sport | 5 | any | 🏄 | w=beach,sea water=y ride=y hold=s
whistle | | sport | 1 | silver black | 📯 | mat=metal,plastic
fishing rod | | sport | 4 | any | 🎣 | w=river,sea
# ---------------------------------------------------------------- gadgets
mobile phone | phone, smartphone, mobile, cell phone, iphone | tech | 1 | black silver any | 📱 | w=home,~office,~school
television | tv, telly | tech | 4-5 | black | 📺 | w=livingroom hold=n
computer | laptop, pc | tech | 3-4 | black silver grey | 💻 | w+=school,office
tablet | ipad | tech | 2 | black silver | 📱 | w+=school
remote control | remote, tv remote, clicker | tech | 1 | black | 📺 | w=livingroom
headphones | earphones, earbuds | tech | 1-2 | black white | 🎧 |
camera | | tech | 1-2 | black silver | 📷 |
radio | | tech | 2 | any | 📻 | w+=kitchen
games console | console, video game, game console | tech | 2-3 | black white | 🎮 | w=livingroom,bedroom
printer | | tech | 3-4 | white black | 🖨️ | w+=office
speaker | loudspeaker | tech | 1-3 | black | 🔊 |
microphone | mic | tech | 1 | black silver | 🎤 |
fan | electric fan | tech | 3 | white | 🌀 | w+=~hot
computer mouse | | tech | 1 | black white | 🖱️ | w=office,school,home
keyboard | computer keyboard | tech | 2-3 | black white | ⌨️ | w=office,school,home
smart speaker | | tech | 1-2 | black white grey | 🔊 |
electric toothbrush | | tech | 1 | white any | 🪥 | w=bathroom
# ---------------------------------------------------------------- tools and garden
hammer | | tool | 1-2 | silver brown black | 🔨 | mat=metal,wood
screwdriver | | tool | 1 | any | 🪛 | mat=metal,plastic
spanner | wrench | tool | 1 | silver | 🔧 |
saw | | tool | 2-3 | silver | 🪚 |
drill | | tool | 2 | any | 🛠️ | elec=y
nail | nails | tool | 1 | silver | 📌 |
screw | screws | tool | 1 | silver gold | 🔩 |
ladder | stepladder | tool | 5 | silver brown | 🪜 | mat=metal,wood hold=s
tape measure | measuring tape | tool | 1 | yellow silver | 📏 |
paint pot | tin of paint | tool | 2 | any | 🎨 | mat=metal,liquid
spade | shovel | garden | 4 | silver brown | 🪏 | mat=metal,wood
rake | | garden | 4 | any | 🧹 | mat=metal,wood,plastic
wheelbarrow | | garden | 4 | any | 🛒 | wheels=1 mat=metal hold=n
watering can | | garden | 3 | green any | 🚿 | water=y
lawnmower | lawn mower | garden | 4 | red green | 🚜 | wheels=4 elec=s hold=n
plant pot | flowerpot, flower pot | garden | 1-3 | brown | 🪴 | mat=ceramic,plastic
hose | hosepipe, garden hose | garden | 3-5 | green | 🚿 | mat=rubber,plastic water=y
garden gnome | gnome | garden | 2 | red blue | 🧙 | mat=ceramic,plastic
bird feeder | bird table | garden | 2-4 | any | 🐦 | mat=wood,plastic
fence | | garden | 5 | brown | 🚧 | mat=wood hold=n
gate | garden gate | garden | 4-5 | brown black | 🚪 | mat=wood,metal hold=n
bench | park bench | garden | 5 | brown green | 🪑 | w=park,garden,town mat=wood,metal hold=n
trowel | | garden | 1 | silver | 🪏 |
scarecrow | | garden | 5 | brown any | 🧑‍🌾 | w=farm,countryside,~garden mat=fabric,plant hold=n legs=2
padlock | lock | tool | 1 | silver gold | 🔒 |
rope | | tool | 2-5 | brown any | 🪢 | mat=fabric,plant
magnet | | misc | 1 | red silver | 🧲 | mat=metal w=~kitchen,school
paddling pool | | garden | 5 | blue | 🛟 | water=y mat=plastic hold=n
barbecue | bbq, barbeque, grill | garden | 4 | black silver | 🔥 | mat=metal hold=n
tent | | misc | 4-5 | any | ⛺ | w=countryside,~garden,~beach mat=fabric hold=s
# ---------------------------------------------------------------- vehicles
car | motor, motorcar | vehicle | 5 | any | 🚗 | wheels=4
bus | coach, double-decker bus, double decker | vehicle | 5 | red any | 🚌 | wheels=6
lorry | truck, juggernaut | vehicle | 5 | any | 🚚 | wheels=10
tractor | | vehicle | 5 | green red | 🚜 | wheels=4 w=farm,countryside
train | steam train, railway | vehicle | 5 | any | 🚆 | wheels=s w=countryside,town elec=s
aeroplane | plane, airplane, jet, aircraft | vehicle | 5 | white silver | ✈️ | wheels=s flies=y w=sky
helicopter | chopper | vehicle | 5 | any | 🚁 | flies=y w=sky
boat | | vehicle | 4-5 | any | 🚤 | water=y w=sea,river
ship | ocean liner, cruise ship, ferry | vehicle | 5 | white any | 🚢 | water=y w=sea
submarine | sub | vehicle | 5 | yellow black grey | 🫧 | water=y w=sea
bicycle | bike, push bike, pushbike | vehicle | 4 | any | 🚲 | wheels=2 w=road,park,town
motorbike | motorcycle, scooter motorbike | vehicle | 4-5 | any | 🏍️ | wheels=2
scooter | push scooter, kick scooter | vehicle | 3-4 | any | 🛴 | wheels=2 w=park,road,town hold=s
fire engine | fire truck | vehicle | 5 | red | 🚒 | wheels=6 water=s
ambulance | | vehicle | 5 | white yellow green | 🚑 | wheels=4
police car | panda car | vehicle | 5 | white blue yellow | 🚓 | wheels=4
taxi | cab, black cab | vehicle | 5 | black yellow | 🚕 | wheels=4
van | minibus | vehicle | 5 | white any | 🚐 | wheels=4
rocket | spaceship, space rocket | vehicle | 5 | white silver | 🚀 | flies=y w=space,sky
hot-air balloon | hot air balloon | vehicle | 5 | any | 🎈 | flies=y w=sky,countryside mat=fabric
canoe | kayak | vehicle | 5 | red yellow any | 🛶 | water=y w=river mat=plastic,wood
tram | streetcar | vehicle | 5 | any | 🚊 | wheels=s elec=y
digger | excavator, jcb | vehicle | 5 | yellow | 🚜 | wheels=s w=road,town
caravan | camper van, campervan, motorhome | vehicle | 5 | white | 🚐 | wheels=4 w=countryside,beach,road
ice cream van | ice-cream van | vehicle | 5 | white pink | 🍦 | wheels=4 w=town,beach,park
hovercraft | | vehicle | 5 | any | 🛥️ | water=y w=sea
sledge | sled, toboggan | vehicle | 4 | red brown | 🛷 | w=cold,countryside mat=wood,plastic hold=s
rowing boat | rowboat | vehicle | 5 | any | 🚣 | water=y w=river,sea,park mat=wood
pushchair | buggy, pram, stroller | vehicle | 4 | any | 👶 | wheels=4 w=town,park,home
go-kart | go kart, kart | vehicle | 4 | any | 🏎️ | wheels=4
cable car | | vehicle | 5 | red any | 🚡 | flies=n w=mountains,cold
sailing boat | sailboat, yacht | vehicle | 5 | white | ⛵ | water=y w=sea,river
# ---------------------------------------------------------------- places
school | primary school | place | 5 | any | 🏫 | w=town,countryside
hospital | | place | 5 | white | 🏥 | w=town
library | | place | 5 | any | 🏛️ | w=town
supermarket | shop, grocery store | place | 5 | any | 🛒 | w=town
park | | place | 5 | green | 🏞️ | w=town mat=plant building=n natural=s
beach | seaside | landscape | 5 | yellow gold blue | 🏖️ | w=sea,beach mat=stone
zoo | safari park | place | 5 | green | 🦁 | w=town building=s
farm | farmhouse | place | 5 | green brown | 🚜 | w=countryside,farm
castle | fort | place | 5 | grey | 🏰 | w=countryside,town mat=stone
church | chapel | place | 5 | grey | ⛪ | w=town,countryside mat=stone
museum | | place | 5 | any | 🏛️ | w=town
cinema | movie theatre, movies, pictures | place | 5 | any | 🎬 | w=town
swimming pool | swimming baths, pool | place | 5 | blue | 🏊 | w=town water=y
playground | play park | place | 5 | any | 🛝 | w=park,town,school building=n mat=metal
airport | | place | 5 | grey | 🛫 | w=town
train station | railway station, station | place | 5 | any | 🚉 | w=town
post office | | place | 5 | red any | 🏤 | w=town
lighthouse | | place | 5 | white red | 🗼 | w=sea,beach mat=stone
windmill | wind turbine | place | 5 | white brown | 🌬️ | w=countryside
igloo | | place | 5 | white | 🧊 | w=cold mat=water
treehouse | tree house | place | 4-5 | brown | 🌳 | w=garden,woods mat=wood
bridge | | place | 5 | grey any | 🌉 | w=river,town,road mat=stone,metal building=n
mountain | hill | landscape | 5 | grey white green | ⛰️ | w=countryside,cold
volcano | | landscape | 5 | grey red | 🌋 | w=hot
island | | landscape | 5 | green yellow | 🏝️ | w=sea
forest | wood, woods, jungle | landscape | 5 | green | 🌲 | w=woods,countryside mat=plant
desert | | landscape | 5 | yellow | 🏜️ | w=hot mat=stone
cave | | landscape | 5 | grey black | 🕳️ | w=countryside,~sea
river | stream | landscape | 5 | blue | 🏞️ | w=river,countryside mat=water water=y
pond | lake | landscape | 5 | blue green | 🦆 | w=river,park,garden mat=water water=y
waterfall | | landscape | 5 | white blue | 💦 | w=river,countryside mat=water water=y
fire station | | place | 5 | red | 🚒 | w=town
police station | | place | 5 | blue | 🚓 | w=town
bakery | baker's, bakers | place | 5 | any | 🥖 | w=town
café | cafe, coffee shop, tea room | place | 5 | any | ☕ | w=town
restaurant | | place | 5 | any | 🍽️ | w=town
funfair | fair, fairground, theme park | place | 5 | any | 🎡 | w=town,~beach
circus | big top | place | 5 | red yellow | 🎪 | w=town mat=fabric
theatre | theater | place | 5 | red gold | 🎭 | w=town
stadium | football ground | place | 5 | any | 🏟️ | w=town
aquarium | sea life centre | place | 5 | blue | 🐠 | w=town water=y
palace | | place | 5 | white gold | 👑 | w=town
pyramid | pyramids | place | 5 | yellow | 🔺 | w=hot mat=stone
skyscraper | tower block | place | 5 | grey silver | 🏙️ | w=town mat=glass,metal
house | home | place | 5 | any | 🏠 | w=town,countryside
shed | garden shed | place | 4-5 | brown green | 🛖 | w=garden mat=wood
barn | | place | 5 | red brown | 🛖 | w=farm,countryside mat=wood
greenhouse | | place | 5 | silver | 🪴 | w=garden mat=glass
bus stop | | place | 4-5 | any | 🚏 | w=town,road building=n mat=metal,glass
car park | parking | place | 5 | grey | 🅿️ | w=town building=n
space station | | place | 5 | white silver | 🛰️ | w=space mat=metal flies=y
tunnel | | place | 5 | grey black | 🚇 | w=road,countryside building=n mat=stone
# ---------------------------------------------------------------- everyday things
coin | money, pound coin, penny, pence | misc | 1 | gold silver | 🪙 | mat=metal
banknote | note, bank note, fiver, tenner | misc | 1 | any | 💷 | mat=paper,plastic
piggy bank | money box | misc | 2 | pink | 🐷 | mat=ceramic,plastic legs=4 w=bedroom
glasses | spectacles, specs | misc | 1 | any | 👓 | mat=plastic,glass,metal wear=y
magnifying glass | | misc | 1 | silver black | 🔍 | mat=glass,metal
compass | | misc | 1 | silver any | 🧭 | mat=metal
telescope | | misc | 3-4 | any | 🔭 | mat=metal,glass
binoculars | | misc | 2 | black | 🔭 | mat=metal,glass
hourglass | egg timer, sand timer | misc | 1 | gold any | ⏳ | mat=glass
birthday candle | | party | 1 | any | 🕯️ | mat=wax
christmas cracker | cracker | party | 2 | red gold any | 🎉 | mat=paper
present | gift, parcel | party | 1-4 | any | 🎁 | mat=paper
fairy lights | christmas lights | party | 2-4 | any | ✨ | elec=y
party hat | paper hat | party | 1 | any | 🥳 | mat=paper wear=y
ticket | | misc | 1 | any | 🎟️ | mat=paper
treasure chest | | misc | 3-4 | brown gold | 🧰 | mat=wood,metal w=~beach,~sea
flag | | misc | 2-5 | any | 🚩 | mat=fabric w=outside,~town,
lantern | | misc | 2 | any | 🏮 | mat=metal,glass,paper elec=s
bell | | misc | 1-5 | gold silver | 🔔 | mat=metal w=~school,~home
chain | | misc | 1-3 | silver | ⛓️ | mat=metal
thermometer | | misc | 1 | white | 🌡️ | mat=glass,plastic w=~bathroom
lunch tray | tray | kitchen | 2 | any | 🍽️ | mat=plastic,metal,wood
suitcase | | misc | 4 | any | 🧳 | wheels=s mat=plastic,fabric w=home
anchor | | misc | 4-5 | black silver | ⚓ | mat=metal w=sea water=y hold=n
paper aeroplane | paper plane | toy | 1 | white | ✈️ | mat=paper flies=y
wrapping paper | gift wrap | party | 2-3 | any | 🎁 | mat=paper smkt=y
nappy | diaper | misc | 1 | white | 👶 | mat=paper,plastic smkt=y wear=y
dummy | pacifier | misc | 1 | any | 👶 | mat=plastic,rubber
baby bottle | | kitchen | 1 | white any | 🍼 | mat=plastic,glass
calendar | | misc | 1-2 | any | 📅 | mat=paper w=home,kitchen,office
diary | journal | misc | 1 | any | 📔 | mat=paper
photo | photograph, picture | misc | 1 | any | 🖼️ | mat=paper
postcard | | misc | 1 | any | 🏞️ | mat=paper
traffic light | traffic lights | place | 4 | red yellow green black | 🚦 | w=road,town hold=n building=n mat=metal elec=y
lamp post | street light, streetlight | place | 5 | grey black | 🪔 | w=road,town hold=n building=n mat=metal elec=y
postbox | pillar box | place | 4 | red | 📮 | w=town,road hold=n building=n mat=metal
"""

FIELDS = ("alive", "natural", "eat", "hold", "ride", "smkt", "elec", "flies", "water", "drink", "grows", "hot",
          "sweet", "baked", "wear", "toy", "music", "sport", "building", "pet", "farmanimal", "wildanimal",
          "isfruit", "isveg")
# defaults that depend on the kind: {field: {kind: value}} (anything not listed is "n")
KIND_FIELDS = {
    "pet": {"pet": "y", "reptile": "s"},
    "farmanimal": {"farm": "y"},
    "wildanimal": {"wild": "y", "bird": "y", "sea": "y", "bug": "y", "reptile": "s"},
    "isfruit": {"fruit": "y"},
    "isveg": {"veg": "y"},
    "toy": {"toy": "y", "party": "s", "sport": "s"},
    "music": {"music": "y"},
    "sport": {"sport": "y"},
    "building": {"place": "y"},
    "sweet": {"sweet": "y"},
    "baked": {"bakery": "y"},
    "wear": {"clothes": "y"},
}
YNS = {"y": "yes", "n": "no", "s": "sometimes", "yes": "yes", "no": "no", "sometimes": "sometimes"}


def norm(s):
    """How names and guesses are compared: lower case, letters/digits/spaces only, no 'a'/'an'/'the' in front."""
    s = str(s).lower().replace("&", " and ").replace("'", "").replace("’", "")
    s = re.sub(r"[^a-z0-9]+", " ", s).strip()
    s = re.sub(r"^(a|an|the|some|my|your)\s+", "", s)
    return s


def _parse():
    items, seen = [], {}
    for raw in ITEMS.strip().splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        parts = [p.strip() for p in line.split("|")]
        while len(parts) < 7:
            parts.append("")
        name, alts, kind, size, colours, emoji, extras = parts[:7]
        if kind not in KINDS:
            raise ValueError("unknown kind %r in %r" % (kind, line))
        k = KINDS[kind]
        it = {key: (list(v) if isinstance(v, list) else v) for key, v in BASE.items()}
        it.update({key: (list(v) if isinstance(v, list) else v) for key, v in k.items()})
        for f, per in KIND_FIELDS.items():
            if f not in k:
                it[f] = per.get(kind, "n")
        it["kind"] = kind
        it["name"] = name
        it["alts"] = [a.strip() for a in alts.split(",") if a.strip()]
        lo, _, hi = size.partition("-")
        it["size"] = (int(lo), int(hi or lo))
        cl = colours.split()
        it["colours"] = ["any"] if "any" in cl and len(cl) == 1 else cl
        it["any_colour"] = "any" in cl
        it["colours"] = [c for c in cl if c != "any"]
        it["emoji"] = emoji or "❓"
        skip = False
        for ex in extras.split():
            key, op, val = re.match(r"^([a-z]+)(\+?=)(.*)$", ex).groups()
            if key == "skip":
                skip = True
            elif key == "w":
                ws = [w for w in val.split(",") if w]
                it["w"] = (it["w"] + ws) if op == "+=" else ws
            elif key == "mat":
                it["mat"] = val.split(",")
            elif key in ("legs", "wheels"):
                it[key] = val if val == "s" else int(val)
            elif key in FIELDS:
                it[key] = YNS[val]
            else:
                raise ValueError("unknown extra %r in %r" % (ex, line))
        if skip:
            continue
        for f in FIELDS:
            it[f] = YNS.get(it.get(f, "n"), "no")
        if it["size"][1] >= 4 and it["hold"] == "yes" and kind not in ("toy",):
            pass
        it["id"] = re.sub(r"[^a-z0-9]+", "-", norm(name)).strip("-")
        if it["id"] in seen:
            raise ValueError("duplicate %r" % name)
        seen[it["id"]] = True
        it["names"] = [norm(name)] + [norm(a) for a in it["alts"]]
        items.append(it)
    return items


ALL = _parse()
BY_ID = {it["id"]: it for it in ALL}
NAME_INDEX = {}
for _it in ALL:
    for _n in _it["names"]:
        NAME_INDEX.setdefault(_n, []).append(_it["id"])
