// What the scripted provider knows to say about each made-up person on a first date, for
// scripts/fake-provider.mjs. Every line stays within that person's profile in
// site/js/demo-data.js, and says so where the profile has no answer.
//
// open     what the person is like, for the first round
// threads  things to ask more about: [theme, key, ask, tell, fact]. The key is in "ask",
//          and is how the person's wingman knows which one is meant. "fact" is for the report
// back     a question their wingman asks about the visitor at the end of the second
//          thread, and the theme that answers it
// close    what to know before a first coffee
// topics   what the two could talk about
// gap      what the profile doesn't say

/** Words in the visitor's profile that touch a theme. */
export const THEMES = {
  food: /\b(cook|bak|food|dinner|lunch|bread|kitchen|recipe|noodle|soup|eat)/i,
  outdoors: /\b(hik|climb|walk|outdoor|run|swim|surf|sail|sea|cycl|bike|garden|mountain|hill|sport|camp)/i,
  music: /\b(music|sing|choir|band|guitar|piano|concert|record|danc|cello|bass)/i,
  making: /\b(build|craft|repair|fix|paint|draw|pottery|make things|making|furniture|sew|knit|diy)/i,
  words: /\b(book|read|novel|poe|writ|language|film|cinema|museum)/i,
  family: /\b(famil|kids|child|daughter|son|parents|sister|brother|mum|niece|nephew|home)/i,
  friends: /\b(friend|loyal|promise|neighbou?r|company)/i,
  play: /\b(game|chess|quiz|cards|funny|laugh|joke|play|humou?r)/i,
  travel: /\b(travel|trip|move|abroad|train|country|adventure)/i,
  calm: /\b(quiet|calm|slow|patien|gentle|relax|kind|listen|silence|tea)/i,
  animals: /\b(dog|cat|pet|animal)/i,
};

export const PEOPLE = {
  Maya: {
    open: "Maya is warm, a bit sarcastic, and happiest when a plan falls apart into something better. For an example: she trains for half marathons, badly by her own account, and cooks for friends, well.",
    threads: [
      ["food", "cooks for friends", "You said she cooks for friends. Is that a big noisy table or a few people round the stove?", "I don't know how big the table is, that isn't in her profile. What it does say is that she cares about long dinners and showing up for people, so I'd expect nobody to be rushed out.", "cooks for friends and loves a long dinner"],
      ["outdoors", "half marathons", "Trains for half marathons, badly? What keeps her going if she isn't good at it?", "The profile doesn't give a reason, but it fits the rest of her: she laughs at herself, and she'd like someone who can do the same. She isn't chasing medals.", "keeps running half marathons without taking herself seriously"],
      ["friends", "plan falls apart", "What does it look like when a plan falls apart and she enjoys it?", "There's no story about it in her profile. She calls it falling apart into something better, so a cancelled booking would probably amuse her more than upset her.", "likes it when a plan goes wrong and turns into something better"],
    ],
    back: ["Can yours laugh at themselves?", "play"],
    close: "Expect some teasing, and don't mistake it for coldness: warm is the first word in her profile. She has a dog, and she wants something that lasts, so she isn't there to pass the time.",
    topics: ["the best dinner that went wrong", "running slowly on purpose", "leaving a place better than you found it"],
    gap: "how much time running and dinners leave her in a normal week",
  },
  Tomas: {
    open: "Quiet for the first half hour, and then Tomas won't stop talking about films. At weekends he builds furniture, and he's learning to surf with more enthusiasm than balance.",
    threads: [
      ["words", "films", "He goes from quiet to talking about films. What gets him started?", "I don't know which films, his profile keeps that to itself. Only that he starts quiet and then doesn't stop, so asking for one favourite may cost you the evening.", "opens up as soon as films come up"],
      ["making", "builds furniture", "You mentioned he builds furniture. Is it the making he likes, or having the thing at the end?", "The making, as far as I can tell. Making things by hand is the first thing he says he cares about. What he has built isn't in there.", "builds furniture and cares about making things by hand"],
      ["family", "two nieces", "His profile mentions two nieces. Is he close to them?", "They're one of only three things he says he cares about, next to making things by hand and never being late. How often he sees them, I don't know.", "puts his two nieces near the top of what matters"],
    ],
    back: ["Does yours have things going on of their own?", "making"],
    close: "Be on time. He really does list never being late as something he cares about. And give him a while to warm up, the talking comes later.",
    topics: ["one film everybody should see", "things made by hand", "falling off a surfboard"],
    gap: "whether he'd want children of his own, only that he's open either way",
  },
  Ines: {
    open: "Ines is direct, funny and always halfway through three books. She teaches herself languages on the tram, and she loses every board game gracefully.",
    threads: [
      ["words", "three books", "Halfway through three books at once? Does she ever finish one?", "Her profile only promises halfway. It does say she likes someone with opinions, so I'd guess she'd rather argue about a book than recommend it.", "is always in the middle of three books"],
      ["travel", "languages on the tram", "She learns languages on the tram. Is that for travelling, or just for fun?", "It doesn't say why. She does want someone who loves to travel, so the two may well be connected, but that's my reading and not her words.", "teaches herself languages on the way to somewhere else"],
      ["play", "a good argument", "What is a good argument, in her eyes?", "One that ends in laughing. Those are her own words. She asks for opinions and patience in the same sentence, which tells you how it usually goes.", "likes an argument that ends in laughing"],
    ],
    back: ["Does yours like to travel?", "travel"],
    close: "She means what she says, so take her directness as a compliment. And bring an opinion. It hardly matters which one.",
    topics: ["a book worth abandoning", "learning a language in public", "board games and losing well"],
    gap: "how often she's in Lisbon, or would like to be",
  },
  Arjun: {
    open: "Arjun is cheerful and restless. Five-a-side twice a week, baking when he's stressed, and a call to his mum every Sunday. That's his week in one line.",
    threads: [
      ["food", "bakes when stressed", "He bakes when stressed. Who gets to eat it all?", "I'd love to tell you, but that isn't in his profile. He is the friend who remembers birthdays, so I have a suspicion where the cakes end up.", "bakes when life gets busy"],
      ["family", "calls his mum", "He calls his mum every Sunday. How big a part does family play for him?", "The biggest. It's the first word in what he cares about, and he'd like a family of his own one day. He says that openly.", "puts family first and calls his mum every Sunday"],
      ["outdoors", "five-a-side", "Football twice a week, five-a-side. Does he ever sit still?", "Restless is his own word. He's after someone active who likes a busy weekend, so a day on the sofa would be the exception, not the plan.", "is always moving, with football twice a week"],
    ],
    back: ["Does yours like being busy, or would that wear them out?", "outdoors"],
    close: "He doesn't drink, so coffee suits him well. He also remembers birthdays, and yours will probably come up.",
    topics: ["what to bake on a bad day", "Sunday phone calls", "a perfect busy Saturday"],
    gap: "how he spends a day with nothing planned, if he ever has one",
  },
  Lena: {
    open: "Lena is thoughtful, with a dry sense of humour. She paints, she climbs indoors, and she has strong feelings about bread. Really, bread is in the first two lines of her profile.",
    threads: [
      ["food", "feelings about bread", "I have to ask about the strong feelings about bread. For or against?", "She doesn't explain, and I think she'd enjoy being asked. Sourdough or white, her profile is silent on it. I'd bring it up in the first five minutes.", "has strong feelings about bread"],
      ["making", "paints", "You said she paints. Does she show people what she makes?", "I don't know, that isn't in her profile. She describes herself as thoughtful and is fine with silence, so I'd ask gently instead of asking to see it.", "paints, and doesn't make a show of it"],
      ["calm", "telling the truth", "She cares about telling the truth even when it's awkward. What does that mean for someone getting to know her?", "That you'll know where you stand. There's no example in her profile, but it sits right next to time outdoors as something she cares about.", "tells the truth even when it's awkward"],
    ],
    back: ["How is yours with silence?", "calm"],
    close: "There's an old rescue dog, and dog hair is part of the deal: she asks for someone who is fine with it. If the talk goes quiet, that isn't a bad sign with her.",
    topics: ["what makes good bread", "painting and climbing indoors", "old dogs"],
    gap: "what she'd do on a free weekend besides being outdoors",
  },
  Sam: {
    open: "Sam talks a lot, is loyal, and is a terrible dancer who dances anyway. There's a weekly pub quiz team too, and Sam runs it and takes it far too seriously.",
    threads: [
      ["play", "pub quiz", "How seriously does Sam take the pub quiz?", "Too seriously, says the profile, and nothing about whether they ever win. If your person knows a lot about one odd subject, they may get recruited on the spot.", "runs a pub quiz team and takes it too seriously"],
      ["music", "dances anyway", "I like that Sam dances anyway. Is live music a big part of life?", "It's one of the three things Sam cares about, with old friends and people who say what they mean. Which music, I don't know, that isn't in there.", "dances badly and gladly, and loves live music"],
      ["friends", "old friends", "Sam puts old friends first. Is there room for someone new?", "I'd say so. Sam is looking for someone who likes going out as much as staying in, so it isn't all pub nights. How full the week is, the profile doesn't say.", "is loyal to old friends"],
    ],
    back: ["Would yours get up and dance, or hold the coats?", "music"],
    close: "Say what you mean, Sam likes that more than politeness. And yes, Sam smokes. Better to know now than at the door.",
    topics: ["your one unbeatable quiz subject", "the last good concert", "dancing badly on purpose"],
    gap: "how many evenings a week Sam is out",
  },
  Noor: {
    open: "Noor is curious and steady. She cycles everywhere, volunteers at a community garden, and makes very good tea. Small things, done properly.",
    threads: [
      ["outdoors", "community garden", "What does she do at the community garden?", "Volunteers, that's all it says. But her neighbourhood is one of the things she cares about, so I think it's about the people there as much as the plants.", "gives her time to a community garden"],
      ["calm", "small things properly", "She likes doing small things properly. Where would you see that?", "In the tea, for one. It's the only skill she claims, and she says it's very good. Anything more would be me guessing.", "does small things properly, starting with tea"],
      ["family", "build a home", "She wants to build a home together. How clear is she about that?", "Very. She'd like a kind, grounded partner, a home together, and children. Her faith comes first in what she cares about, and she says that openly too.", "knows she wants to build a home with someone"],
    ],
    back: ["Is yours a tea person?", "calm"],
    close: "Skip the wine: she doesn't drink, and she'd like a partner who doesn't either. She'll probably arrive by bike.",
    topics: ["how to make a proper cup of tea", "what grows in a shared garden", "cycling in a hilly city"],
    gap: "how strict she is about a partner who drinks now and then",
  },
  Kai: {
    open: "Easygoing and a little nerdy, that's Kai. He fixes old cameras, hikes on Sundays, and will absolutely show you photos of his cat. The profile warns you about that one.",
    threads: [
      ["making", "old cameras", "He fixes old cameras. Does he take pictures with them as well?", "Of the cat, at least. Beyond that I don't know. Patience and craft are the first two things he cares about, so the fixing may be the point.", "repairs old cameras with a lot of patience"],
      ["outdoors", "hikes on Sundays", "Hikes on Sundays: alone, or does he like company?", "It isn't in his profile. He does want someone who likes quiet weekends, so I'd picture two people and not much talking on the way up.", "hikes on Sundays and likes a quiet weekend"],
      ["friends", "since school", "He still has the friends he's had since school. What does that say about him?", "That he keeps people. It's one of three things he says he cares about, and he doesn't mind a slow start with someone new either.", "has kept his friends since school"],
    ],
    back: ["Is yours in a hurry, or fine with a slow start?", "calm"],
    close: "Let him take his time, he's relaxed about a slow start and hopes you are too. Asking to see the cat is a safe opening.",
    topics: ["old cameras", "the best Sunday walk", "cat photos, there will be some"],
    gap: "how a relationship between two cities would work for him",
  },
  Joana: {
    open: "Joana is practical, warm and quick to laugh. She throws pots in a shared studio, burns the first pancake every Sunday, and has two teenagers who find her embarrassing.",
    threads: [
      ["family", "two teenagers", "Two teenagers who find her embarrassing! How much of her life do they fill?", "Family comes first, and she says so twice. She wants someone who understands that and likes a house with noise in it. Their weekly plan isn't in her profile, quite rightly.", "has two teenagers and a loud house"],
      ["making", "throws pots", "You said she throws pots. Is that her quiet time?", "Could be. She cares about a tidy workbench, right after her kids. But she never says why she does it, so I'd ask her.", "makes pottery and keeps a tidy workbench"],
      ["food", "first pancake", "Why does the first pancake burn every single Sunday?", "No explanation is offered. I like that she put it in. It tells you Sundays have a routine and that she can laugh about it.", "burns the first pancake every Sunday and laughs about it"],
    ],
    back: ["Would yours enjoy a noisy house?", "family"],
    close: "Her kids decide a lot of her calendar, so a moved date isn't a brush-off. Be patient and be funny. She asks for both.",
    topics: ["Sunday pancakes", "making things out of clay", "good neighbours"],
    gap: "how much free time she has between work, the studio and two teenagers",
  },
  Marcus: {
    open: "Marcus is unhurried and a good listener. He plays double bass in a trio nobody has heard of, and he knows every late kitchen in the city.",
    threads: [
      ["music", "double bass", "Double bass in a trio nobody has heard of. Does he mind that?", "He put it in his profile himself, so I'd say he's amused. He cares about music played by people in the same room, and the size of the room isn't mentioned.", "plays double bass and loves live music in small rooms"],
      ["food", "late kitchen", "He knows every late kitchen. Is he a night person, then?", "He likes a long evening, that much is there. He also cares about his grandmother's recipes, so it isn't only restaurants.", "knows where to eat late and treasures his grandmother's recipes"],
      ["friends", "keeping his word", "Keeping his word is on his list. What does that look like?", "There's no example, and I won't make one up. It's one of only three things he names, so if he says eight o'clock I'd believe him.", "makes a point of keeping his word"],
    ],
    back: ["What is yours passionate about?", "music"],
    close: "Leave the evening open. He likes a real conversation and doesn't rush it, and he'll listen more than he talks at first.",
    topics: ["a song worth hearing live", "food after midnight", "recipes from a grandmother"],
    gap: "how many evenings the trio takes",
  },
  Yuki: {
    open: "Yuki is quietly funny and notices everything. They draw plants, grow too many of them, and can name most trees from the train window.",
    threads: [
      ["making", "draw plants", "They draw plants as well as growing them. Which came first?", "I don't know, that isn't in the profile. Too many is Yuki's own count of the plants, though, so nobody is being strict about it.", "draws plants and grows too many"],
      ["travel", "train window", "Naming trees from the train window is lovely. Do they travel a lot?", "Slow travel is one of the things Yuki cares about. How far or how often isn't there. I'd guess the train is half the fun.", "likes slow travel and a window seat"],
      ["calm", "comfortable silence", "Yuki likes a comfortable silence. How would someone tell it from an awkward one?", "Good question, and the profile leaves it open. It describes Yuki as very observant, so I think they'd know the difference before you did.", "enjoys a comfortable silence"],
    ],
    back: ["Could yours spend a whole afternoon in a botanical garden?", "outdoors"],
    close: "The jokes are quiet, so listen for them. Yuki doesn't drink, and would rather have a slow afternoon than a big night.",
    topics: ["trees you can name", "journeys by train", "keeping a plant alive"],
    gap: "whether Yuki would come to Lisbon often",
  },
  Diego: {
    open: "Diego is sunburnt and optimistic. He repairs old wooden boats, surfs before breakfast, and tells long stories with no ending.",
    threads: [
      ["making", "wooden boats", "He repairs old wooden boats. Is it a job or a love?", "It doesn't say, and I'd rather not guess at his work. He does care about fixing things instead of replacing them, and that goes further than boats.", "would sooner fix a thing than replace it"],
      ["outdoors", "surfs before breakfast", "Surfs before breakfast? Would someone who sleeps late fit into that?", "He wants someone easygoing, and nowhere does he ask for another early riser. The sea is the first thing he cares about, so that hour is probably his.", "starts the day in the sea"],
      ["play", "stories with no ending", "Long stories with no ending: do you know one?", "I can't, his profile stops there too. Fitting, really. You'd need a bit of patience and a good chair.", "tells long stories that never quite end"],
    ],
    back: ["How does yours feel about sand in the car?", "outdoors"],
    close: "There's a dog on the sofa and sand in the car, he says so himself. He also smokes now and then. If that's fine with your person, the rest is easy.",
    topics: ["a story with no ending", "things worth repairing", "the sea in winter"],
    gap: "how he'd manage the distance from Faro",
  },
  Amara: {
    open: "Amara has a big laugh and gets up early. She teaches dance to beginners, sings in the kitchen, and plans every trip in a colour-coded notebook.",
    threads: [
      ["music", "dance to beginners", "She teaches dance to beginners. Does she need a partner who can dance?", "Need, no. She'd like someone who will dance at weddings, which is about willing and not about good. Making shy people feel welcome is something she cares about.", "teaches beginners to dance and puts shy people at ease"],
      ["travel", "colour-coded notebook", "What goes into the colour-coded notebook?", "Every trip. Which colour is for what stays a mystery, her profile doesn't say. If your person likes to wander without a plan, that's worth a chat.", "plans every trip in a colour-coded notebook"],
      ["family", "her sisters", "She names her sisters and her church choir. How big a part of her week are they?", "They're the first things she cares about, choir and then sisters. I don't know how many evenings that is. She wants children too, and says it plainly.", "is close to her sisters and her church choir"],
    ],
    back: ["Would yours dance at a wedding?", "music"],
    close: "She doesn't drink, she's up early, and she laughs loudly. A morning coffee would suit her better than a late one.",
    topics: ["dancing at weddings", "how you plan a trip", "singing in the kitchen"],
    gap: "how she feels about a trip with no plan at all",
  },
  Henrik: {
    open: "Henrik is calm, bookish and fond of bad puns. He moved south for the light, walks ten kilometres most days, and has a grown son who beats him at chess.",
    threads: [
      ["outdoors", "ten kilometres", "Ten kilometres most days is a lot. Does he like company on those walks?", "He hopes for it: walks are on his short list for a companion, with concerts and unhurried breakfasts. How fast he goes, he doesn't say.", "walks most days and would like company"],
      ["words", "long letters", "He cares about long letters. Does he still write them?", "I believe so, but the profile only says he cares about them, next to good manners. Whom he writes to isn't there.", "still believes in long letters"],
      ["play", "bad puns", "How bad are the bad puns?", "He offers no sample, sadly, or luckily. He's calm and bookish otherwise, so they'll come when you don't expect them.", "is fond of bad puns"],
    ],
    back: ["Does yours have stories to tell?", "words"],
    close: "He's fifty-eight and looking for a companion, not a project. Manners matter to him, so a late cancellation would sting more than a dull joke.",
    topics: ["the light in the south", "a letter you kept", "losing at chess to your own child"],
    gap: "what he left behind when he moved south",
  },
  Priya: {
    open: "Priya is sharp, playful and a little competitive. She plays club chess, cooks her aunt's curries from memory, and explains the night sky to anyone who stands still.",
    threads: [
      ["play", "club chess", "Club chess and a little competitive. What is she like when she loses?", "Her profile asks for someone who can lose a game well. It's careful not to say how she loses. Draw your own conclusions.", "plays club chess and likes to win"],
      ["food", "her aunt's curries", "She cooks her aunt's curries from memory. Is food how she looks after people?", "It might be. What's written down is a big family she cares about and recipes nobody wrote down for her. The rest I'd leave to her.", "cooks her aunt's curries from memory"],
      ["words", "night sky", "She explains the night sky to people. Teacher, or enthusiast?", "Enthusiast, going by the text. Learning something every day is the first thing she cares about. Her work isn't in there and I wouldn't tell you if it were.", "learns something new every day and shares it"],
    ],
    back: ["Can yours lose a game well?", "play"],
    close: "She's allergic to pets, so mention any fur on your coat. And if there's a chessboard in the café, know what you're starting.",
    topics: ["the sky tonight", "food you cook from memory", "being a good loser"],
    gap: "how close by her big family lives",
  },
  Mateo: {
    open: "Mateo is energetic, and steady when it counts. He climbs, volunteers with the mountain rescue team, and makes the same excellent soup every Monday.",
    threads: [
      ["outdoors", "mountain rescue", "Mountain rescue is serious. What does that ask of someone close to him?", "His profile doesn't go into it, and I don't want to guess. Being useful is the first thing he cares about, so I'd expect him to go when they call.", "volunteers with mountain rescue"],
      ["food", "same excellent soup", "The same excellent soup every Monday? Never a different one?", "Every Monday, same soup, and he's proud of it. The recipe isn't in the profile. I did look.", "makes the same soup every Monday"],
      ["animals", "lazy greyhound", "A man who climbs and a very lazy greyhound. Who wins at weekends?", "Early mornings in the hills are on his list, and so is the dog. I suspect one of them stays in bed. He has a sense of humour about it.", "shares his home with a very lazy greyhound"],
    ],
    back: ["Does yours mind muddy boots in the hall?", "outdoors"],
    close: "He doesn't drink, he's up early, and he wants children one day. Braga is home and he's staying put, so that's worth talking about.",
    topics: ["soup", "early mornings in the hills", "the laziest dog in Braga"],
    gap: "how often the rescue team calls him out",
  },
  Zofia: {
    open: "Zofia is restless in a good way. They sail, collect postcards, and have moved country four times with the same small suitcase.",
    threads: [
      ["travel", "four times", "Moved country four times with one suitcase. Is a fifth on the way?", "The profile says open to moving, no more than that. Freedom is the first thing Zofia cares about, so I wouldn't promise you a no.", "has moved country four times with one suitcase"],
      ["friends", "odd invitations", "Zofia says yes to odd invitations. What was the best one?", "I wish I knew, there's no story in the profile. Saying yes to them is something they care about, so your person could simply make one.", "says yes to odd invitations"],
      ["outdoors", "sail", "You said they sail. Is that something to share, or time alone?", "It isn't there. What is there is a wish for someone independent, so I'd think both. Close friends in many places, too, which takes some sailing.", "sails and keeps friends in many places"],
    ],
    back: ["Does yours have a favourite journey?", "travel"],
    close: "Zofia isn't planning on children and likes their freedom, and says both up front. Bring a postcard if you want to make a good start.",
    topics: ["what fits in one suitcase", "the oddest invitation you accepted", "postcards"],
    gap: "how long Zofia plans to stay in Faro",
  },
  Omar: {
    open: "Omar is generous, and a bit of a perfectionist. He bakes flatbread for the whole street, reads poetry aloud, and is learning the oud from videos.",
    threads: [
      ["food", "flatbread", "Flatbread for the whole street! How did that start?", "How it started isn't in his profile. Feeding people properly is something he cares about, and a street is just more people. That's how I read him.", "bakes flatbread for his whole street"],
      ["family", "young daughter", "He has a young daughter. What does he hope for there?", "Someone who is good with children, he says that directly. She's the first thing he cares about. More about her I wouldn't share even if it were written down.", "puts his young daughter first"],
      ["words", "poetry aloud", "He reads poetry aloud. To whom?", "It doesn't say. Quiet Friday evenings are on his list, so maybe that's when. I'd ask which poem, not whether.", "reads poetry aloud and loves a quiet evening"],
    ],
    back: ["Is yours good with children?", "family"],
    close: "He prefers tea to wine, and he likes things done right, so he may be harder on himself than on you. His daughter comes first.",
    topics: ["bread for a crowd", "a poem you know by heart", "learning an instrument late"],
    gap: "how much time he has when his daughter is with him",
  },
  Beatriz: {
    open: "Beatriz is sixty-something and not slowing down. She swims in the sea all year, sings alto, and beats her grandchildren at cards without mercy.",
    threads: [
      ["play", "at cards", "Without mercy at cards, against her own grandchildren?", "Without mercy, it's right there. A good joke is one of the things she cares about, so I think everybody at the table knows what they're in for.", "beats her grandchildren at cards without mercy"],
      ["outdoors", "swims in the sea", "She swims in the sea all year. In January too?", "All year is what it says, so yes, January. Whether she expects company in the water isn't in there. I'd ask before you pack a towel.", "swims in the sea all year"],
      ["food", "lunch in a hurry", "Never eating lunch in a hurry: is that a rule for guests too?", "It's one of three things she cares about, so I'd plan for two hours. What's on the table, her profile doesn't say.", "never hurries a lunch"],
    ],
    back: ["Does yours still go dancing?", "music"],
    close: "She'd like someone lively who still goes dancing. She smokes now and then, she has a cat, and she has no plans to leave Lisbon.",
    topics: ["cold water", "card games and bad losers", "where to go dancing"],
    gap: "what kind of dancing she means",
  },
  Jonas: {
    open: "Jonas looks serious and isn't. They make cider in a shed, play records too loudly, and are restoring a stone cottage one wall at a time.",
    threads: [
      ["making", "stone cottage", "One wall at a time on a stone cottage. How far along is it?", "I don't know which wall it is now. The kitchen is unfinished, that one is certain, and Jonas would like someone who doesn't mind.", "is restoring a stone cottage wall by wall"],
      ["music", "records too loudly", "Records too loudly: what's playing?", "No titles, I'm afraid. Too loudly is their own judgement, so there may be neighbours with an opinion.", "plays records too loudly"],
      ["friends", "with a shovel", "Friends who turn up with a shovel. Is that a test?", "Ha, close to one. It's something Jonas cares about, along with patience and homemade things. Helping is clearly how friendship works up there.", "values friends who turn up and help"],
    ],
    back: ["Is yours any good with their hands?", "making"],
    close: "Jonas smokes, loves the countryside and is staying put near Braga. The serious face is only the face.",
    topics: ["homemade cider", "a record to play loudly", "living in a house that isn't finished"],
    gap: "when the cottage will be done, if ever",
  },
  Nia: {
    open: "Nia is bright, blunt and always outdoors. She counts seagrass, plays beach volleyball, and argues about maps for fun.",
    threads: [
      ["play", "about maps", "She argues about maps for fun. How does one argue about maps?", "I don't know, and I'd love to hear it. Her profile leaves it at that. She likes people who say what they think, so take a side.", "argues about maps for the fun of it"],
      ["outdoors", "seagrass", "Counting seagrass is a wonderful detail. Why does it matter to her?", "Clean water is the first thing she cares about, so the two belong together. How you count it isn't explained.", "cares about clean water and spends her days outdoors"],
      ["friends", "old flatmates", "A weekly call with old flatmates. Does she keep people close?", "Every week, by her own account, so yes. How long they've been doing it isn't there. For someone who calls herself blunt, that's a tender detail.", "calls her old flatmates every week"],
    ],
    back: ["Does yours say what they think?", "friends"],
    close: "She'll be blunt, and she'll like it if you are too. She doesn't drink, and she'd move for the right adventure, so distance scares her less than most.",
    topics: ["the best map you own", "what lives under water", "saying it straight"],
    gap: "what she'd count as the right adventure",
  },
  Wei: {
    open: "Wei is precise at work and silly at home. He builds tiny model houses, hunts for perfect noodles, and gives his cat a full birthday party.",
    threads: [
      ["animals", "birthday party", "A full birthday party for the cat? With guests?", "Full is the word he uses. The guest list isn't in his profile. I'd take it as proof that the silly half is real.", "throws his cat a full birthday party"],
      ["making", "model houses", "Tiny model houses: is it the patience he enjoys, or the design?", "Both are in there. He cares about good design, and about doing one thing at a time. Which of the two gets him to the table, I couldn't say.", "builds tiny model houses"],
      ["food", "perfect noodles", "Has he found the perfect noodles yet?", "He's still hunting, so no. He'd enjoy planning a whole meal around one ingredient with someone. That's in his wish for a partner, which I find charming.", "is still hunting for the perfect noodles"],
    ],
    back: ["Is yours the organised kind?", "making"],
    close: "He'd like a family one day and says so, and his parents matter to him. If he goes quiet he's probably doing one thing at a time.",
    topics: ["a meal around one ingredient", "tiny houses", "how to throw a party for a cat"],
    gap: "how he spends a weekend away from the workbench",
  },
  Rosa: {
    open: "Rosa is witty and stubborn, and soft underneath. They translate novels, smoke on the balcony, and write strongly worded postcards to friends.",
    threads: [
      ["words", "translate novels", "They translate novels. Do words follow them home?", "Words are the first thing Rosa cares about, so I doubt they ever leave. Which novels, the profile doesn't say.", "lives with words and translates novels"],
      ["play", "strongly worded postcards", "What is in the strongly worded postcards?", "Strong words, and I have no sample. They go to friends, so I read it as affection. Rosa enjoys a debate and asks for someone who does too.", "writes strongly worded postcards to friends"],
      ["calm", "old films", "Rosa cares about cinemas that still show old films. Is that a good first evening?", "It would fit: unhurried and well read is what they're looking for. Which cinema or which film, I don't know.", "loves cinemas that still show old films"],
    ],
    back: ["Does yours enjoy a debate?", "play"],
    close: "Rosa smokes, doesn't want children, and is staying in Coimbra. All three are stated plainly. Come with a book you'd defend.",
    topics: ["a line that can't be translated", "old films in old cinemas", "postcards with an opinion"],
    gap: "how Rosa feels about a partner who doesn't smoke",
  },
  Eli: {
    open: "Eli is gentle, a bit chaotic, and always on a bike. They fix bikes for friends, run a tiny comics club, and forget where the tea was put down.",
    threads: [
      ["words", "comics club", "A tiny comics club! How tiny?", "Tiny is all I've got. Small bookshops are on the list of what Eli cares about, so I imagine the two are connected, but that's me.", "runs a tiny comics club and loves small bookshops"],
      ["animals", "foster dog", "What's the story with the foster dog who moved in for good?", "Clearly moved in for good, says Eli, so I don't think anyone is looking for another home. The dog's name isn't in there.", "has a foster dog who moved in for good"],
      ["making", "fix bikes", "They fix bikes for friends. Is helping how they show they care?", "I'd say so. Fairness comes first in what Eli cares about, and they want someone who likes making things. The rest I'd have to invent, so I won't.", "fixes bikes for friends"],
    ],
    back: ["Does yours like making things?", "making"],
    close: "Expect a bit of chaos, a cold cup of tea somewhere, and a dog. Eli doesn't drink and isn't planning on children.",
    topics: ["comics worth lending", "repairing a bike together", "where the tea went"],
    gap: "how the chaos goes together with someone else's calendar",
  },
};
