// Seasonal guide pages (13 Dec 2026, Diego said yes to "prepare January's pages now").
// Built by tools/build_pages.js into <slug>/. Each section: h (heading), p (paragraphs), optional items [title, text, site-relative link or ''].
// Links must point to pages the build generates; the build reports any that don't exist and drops the link.
module.exports = [
{
  slug: 'dry-january',
  title: 'Dry January: Alcohol-Free Wine, Spirits and Mocktails',
  desc: 'A sommelier\'s guide to Dry January: what alcohol-free really means on a UK label, how alcohol-free wine is made, the styles that work, and easy mocktails.',
  keywords: ['Dry January', 'alcohol-free wine', 'best alcohol-free wine', 'non-alcoholic wine UK', 'low alcohol wine', 'mocktails', 'non-alcoholic spirits', 'alcohol-free sparkling wine'],
  h1: 'Dry January: A Sommelier\'s Guide to Alcohol-Free Wine, Spirits and Mocktails',
  crumb: 'Dry January',
  hero: ['dry-january-mint-mocktail-glasses.webp', 'Alison Marras', 'foodbymars', 'Two tall glasses of mint and lime mocktail with crushed ice'],
  intro: [
    'Dry January has gone from a fringe challenge to a fixture of the British calendar, and the drinks have finally caught up. Bars now list alcohol-free cocktails next to the classics, restaurants offer non-alcoholic pairings, and supermarket shelves carry alcohol-free sparkling wine, botanical spirits and grown-up aperitifs.',
    'This guide explains what the words on the label mean, how the wine is made, which styles are worth buying, and how to make a handful of simple mocktails at home, so a month off alcohol can still taste like a treat.'
  ],
  sections: [
    { h: 'What alcohol-free means on a UK label', p: [
      'The UK uses some of the strictest definitions in the world. A drink sold as alcohol-free must contain no more than 0.05% alcohol by volume. Drinks labelled de-alcoholised have had alcohol removed and contain no more than 0.5%, and low alcohol means 1.2% or less.',
      'Much of Europe and the USA treat 0.5% as alcohol-free, so an imported bottle and a British one at the same strength can carry different words. The government has consulted on moving the UK threshold to 0.5%, so check the ABV printed on the label rather than the headline wording. Anyone who must avoid alcohol completely, for example in pregnancy or for medical reasons, should choose 0.0% drinks.'
    ]},
    { h: 'How alcohol-free wine is made', p: [
      'Almost all alcohol-free wine starts life as normal wine. The alcohol is then taken out, usually by vacuum distillation, which boils it off at low temperature to protect the aromas, by a spinning cone column, which strips alcohol and aroma separately and then puts the aromas back, or by reverse osmosis, which filters the wine through a fine membrane.',
      'Removing alcohol also removes body and warmth, so many producers add a little grape juice or sugar to restore balance. That is why the best results come from styles that rely on aroma, acidity and bubbles rather than weight.'
    ]},
    { h: 'The styles that work best', items: [
      ['Alcohol-free sparkling wine', 'The most convincing category. Bubbles and crisp acidity fill the gap left by alcohol, so it works for a toast, with canapés or with fried food. Look for drier styles labelled brut, since many are on the sweet side.', 'grapes/champagne-chardonnay-pinot-noir-meunier/'],
      ['Aromatic whites', 'Grapes with loud aromas survive de-alcoholisation best: Muscat, Riesling, Sauvignon Blanc and Gewürztraminer still smell of grapes, citrus and flowers. Serve them very cold.', 'grapes/muscat/'],
      ['Rosé', 'Light and fruity by nature, rosé loses less than red. Good for summery salads, prawns and spicy food.', ''],
      ['Reds', 'The hardest style to get right, because tannin and alcohol give red wine its structure. Lighter, fruity reds such as Tempranillo and Merlot-based bottles usually work better than big Cabernets. Serve slightly cool.', ''],
      ['Low rather than no', 'If you are cutting down rather than stopping, naturally light wines are worth knowing: Moscato d\'Asti is around 5% and German Kabinett Riesling often around 8%, both made without removing any alcohol.', 'grapes/riesling/']
    ]},
    { h: 'Non-alcoholic spirits and aperitifs', p: [
      'Alcohol-free spirits are usually made by distilling botanicals such as juniper, citrus peel, herbs and spices in water, or by blending extracts. They will not taste exactly like gin or whisky, because alcohol carries flavour and adds heat, but they make excellent long drinks with good tonic or soda.',
      'Bitter alcohol-free aperitifs, in the style of a red Italian bitter, are the most satisfying for wine lovers: over ice with soda and an orange slice they give the same bittersweet start to a meal as a spritz.'
    ]},
    { h: 'Four easy mocktails', items: [
      ['Virgin Mary', 'Shake 120 ml tomato juice, 15 ml lemon juice, a few dashes of Worcestershire sauce and hot sauce, a pinch of celery salt and black pepper with ice, then strain over fresh ice and add a celery stick. It is a Bloody Mary without the vodka.', 'cocktails/bloody-mary/'],
      ['Nojito', 'Muddle 8 mint leaves with 20 ml lime juice and 15 ml sugar syrup, fill with crushed ice and top with soda. The Mojito\'s fresh mint and lime need nothing else.', 'cocktails/mojito/'],
      ['Alcohol-free spritz', 'Fill a wine glass with ice, add 50 ml alcohol-free bitter aperitif and 75 ml alcohol-free sparkling wine, top with a splash of soda and garnish with an orange slice.', 'cocktails/aperol-spritz/'],
      ['Ginger and lime highball', 'Pour 50 ml alcohol-free botanical spirit over ice in a tall glass, add 10 ml lime juice and top with ginger beer. A wedge of lime and a sprig of mint finish it.', '']
    ]},
    { h: 'Food pairing without alcohol', p: [
      'The same rules apply as with wine: match weight with weight and use acidity to cut richness. Alcohol-free sparkling wine is the most versatile partner, cold-brewed teas and kombucha bring the tannin and tang that red wine usually supplies, and good apple or grape juices cut with soda work with cheese and roast pork.',
      'Many restaurants now offer a non-alcoholic pairing alongside the wine flight, built from teas, juices, ferments and shrubs; it is worth asking for when you book.'
    ]},
    { h: 'Tips for hosts', p: [
      'Serve alcohol-free drinks in the same glasses as everyone else, chill them well, and keep a bottle open in the fridge door: without alcohol to protect them, most alcohol-free wines lose their freshness within a few days of opening. Keep a jug of iced water on the table too, Dry January or not.'
    ]}
  ],
  cta: [['All cocktails', 'cocktails/'], ['Food and wine pairing', 'food-pairing/']]
},
{
  slug: 'burns-night-wine-whisky',
  title: 'Burns Night Wine and Whisky: A Burns Supper Guide',
  desc: 'What to drink at a Burns Supper on 25 January: the best wine with haggis, which whisky to toast with, Scotch regions explained and whisky cocktails.',
  keywords: ['Burns Night', 'Burns Supper', 'wine with haggis', 'whisky with haggis', 'Burns Night drinks', 'Burns Night menu', 'Scotch whisky regions', 'haggis neeps and tatties'],
  h1: 'Burns Night: Wine and Whisky for a Burns Supper',
  crumb: 'Burns Night',
  hero: ['burns-night-snowy-scottish-highlands-glen.webp', 'Neeraj Pramanik', 'neerajkpramanik', 'Snow-covered glen in the Scottish Highlands with a river and a winding road'],
  intro: [
    'Every year on 25 January, Scots and their friends around the world sit down to a Burns Supper to celebrate Robert Burns, born on that day in 1759 in a cottage in Alloway, Ayrshire. There is haggis, there is poetry, and there is a great deal of whisky.',
    'Whisky is the classic toast, but a Burns Supper is a full dinner and wine has a place at the table too. Scotland\'s long love affair with French claret is part of the tradition. Here is what to pour with each course.'
  ],
  sections: [
    { h: 'A short history of the Burns Supper', p: [
      'The first Burns Supper was held by nine of his friends at Burns Cottage in Alloway in July 1801, to mark five years since his death. They ate haggis, read his poems and drank to his memory, and the format has barely changed since.',
      'Burns clubs soon spread across Scotland and moved the celebration to his birthday in January. A traditional evening runs in order: the haggis is piped in, someone performs his Address to a Haggis and cuts it open, guests say the Selkirk Grace, and after dinner come the Immortal Memory speech, the Toast to the Lassies and the reply, ending with everyone singing Auld Lang Syne.'
    ]},
    { h: 'The Burns Supper menu and its wines', items: [
      ['Cock-a-leekie soup', 'Chicken, leek and prunes in a light broth. A crisp, aromatic white keeps it fresh: English Bacchus, Albariño or an unoaked Chardonnay.', 'food-pairing/cock-a-leekie-soup/'],
      ['Haggis, neeps and tatties', 'Peppery, spiced and rich, haggis needs a red with fruit and spice rather than heavy tannin. Northern Rhône Syrah and Grenache-based Côtes du Rhône are ideal, Malbec and Zinfandel work for those who like it bolder, and a good claret honours the old Scottish taste for Bordeaux. Mashed swede and potato soften everything, so the wine can be generous.', 'grapes/syrah-shiraz/'],
      ['Whisky with the haggis', 'Many hosts pour a dram with the main course or a splash over the haggis. A rich, sherry-cask Speyside or a rounded Highland malt is the friendliest choice; save the smoky Islay malts for those who love them.', 'spirits/speyside/'],
      ['Scottish cheeseboard', 'A crumbly farmhouse cheddar suits Tawny Port or an older Highland malt; a creamy blue cheese loves Sauternes or a sweet Port.', 'grapes/touriga-nacional/'],
      ['Cranachan', 'Raspberries, whisky-and-honey cream and toasted oats. English sparkling rosé echoes the raspberries, or serve a late-harvest Riesling; a small glass of the same whisky used in the cream also works.', 'food-pairing/cranachan/']
    ]},
    { h: 'Choosing a whisky for the toasts', p: [
      'Scotch whisky is grouped into regions, each with its own broad style, though every distillery is different. Speyside malts are often fruity, honeyed or sherried; the Highlands range from light and floral to rich and robust; Islay is famous for peat smoke and sea air; the Lowlands tend to be light and grassy; Campbeltown sits between fruit and brine; and the Islands mix gentle smoke with salt.',
      'For a crowd, a fruity Speyside or Highland single malt or a quality blend pleases most guests. Serve it neat in small glasses with a jug of still water so everyone can add a few drops, which opens up the aroma.'
    ], items: [
      ['Speyside', 'Fruity, honeyed and often matured in sherry casks.', 'spirits/speyside/'],
      ['Highlands', 'The largest region, from light and floral to rich and warming.', 'spirits/highlands/'],
      ['Islay', 'Peat smoke, iodine and sea spray.', 'spirits/islay/'],
      ['Lowlands', 'Light, grassy and gentle.', 'spirits/lowlands/'],
      ['Campbeltown', 'Oily, fruity and briny.', 'spirits/campbeltown/'],
      ['Islands', 'Maritime malts with a touch of smoke.', 'spirits/scottish-islands/']
    ]},
    { h: 'Whisky cocktails for Burns Night', items: [
      ['Rob Roy', 'A Manhattan made with Scotch, usually said to be named after an 1890s New York operetta about the Scottish outlaw.', 'cocktails/rob-roy/'],
      ['Rusty Nail', 'Scotch and Drambuie over ice, a simple after-dinner drink.', 'cocktails/rusty-nail/'],
      ['Penicillin', 'A modern classic with blended Scotch, lemon, honey and ginger, and a float of smoky Islay malt.', 'cocktails/penicillin/'],
      ['Blood and Sand', 'Scotch, cherry liqueur, sweet vermouth and orange juice in equal parts.', 'cocktails/blood-and-sand/']
    ]},
    { h: 'The Auld Alliance and claret', p: [
      'Long before Bordeaux became an English favourite, Scotland had close ties with France through the Auld Alliance, and claret arrived through the port of Leith in large quantities. That is why a bottle of red Bordeaux at a Burns Supper is as traditional as it is delicious.'
    ], items: [
      ['Hogmanay, Auld Lang Syne and Scotland\'s love of claret', 'The story of Scotland\'s claret habit and the song that ends every Burns Supper.', 'stories/hogmanay-auld-lang-syne-and-scotlands-love-of-claret/']
    ]}
  ],
  cta: [['Scotch whisky regions', 'spirits/'], ['All food and wine pairings', 'food-pairing/']]
},
{
  slug: 'valentines-day-wine',
  title: 'Valentine\'s Day Wine Pairing: A Romantic Dinner Menu',
  desc: 'A Valentine\'s dinner menu with the perfect wine for each course: Champagne with oysters, red with steak, Pinot Noir with risotto and the right wine for chocolate.',
  keywords: ['Valentine\'s Day wine', 'Valentine\'s dinner wine pairing', 'romantic dinner wine', 'wine with chocolate', 'Champagne and oysters', 'rosé Champagne', 'Valentine\'s cocktails', 'wine with steak'],
  h1: 'Valentine\'s Day: A Romantic Dinner Menu and Its Wines',
  crumb: 'Valentine\'s Day',
  hero: ['valentines-dinner-oysters-roses-candlelit-table.webp', 'Raymond Yeung', 'optiny', 'Candlelit restaurant table with oysters, steak tartare, bread and a bouquet of roses'],
  intro: [
    'A Valentine\'s dinner is one of the few meals of the year where it is worth opening something special. The good news is that the classic romantic dishes, oysters, steak, mushrooms and chocolate, all have famously good wine partners.',
    'Here is a simple menu with the wine that suits each course, a few alternatives at different prices, and a note on the one pairing almost everyone gets wrong: wine with chocolate.'
  ],
  sections: [
    { h: 'Start with something sparkling', p: [
      'Few things set the mood like the pop of a cork. Rosé Champagne is the Valentine\'s classic: its red-berry fruit and pink colour make it feel celebratory, and it is versatile enough to carry on into the starter. English sparkling rosé from Sussex, Kent or Hampshire offers similar finesse, and Crémant or Cava are good-value alternatives.'
    ], items: [
      ['English sparkling rosé', 'Traditional-method rosé from English vineyards, with bright strawberry fruit and fine bubbles.', 'english-wine/'],
      ['Kir Royale', 'A splash of crème de cassis topped with Champagne: pretty, pink and simple.', 'cocktails/kir-royale/'],
      ['French 75', 'Gin, lemon and sugar topped with Champagne, crisp and elegant.', 'cocktails/french-75/']
    ]},
    { h: 'Starters', items: [
      ['Oysters', 'The classic partners are Champagne, Muscadet and Chablis: crisp, mineral and saline, like a squeeze of lemon.', 'food-pairing/oysters/'],
      ['Smoked salmon blinis', 'Champagne or a Blanc de Blancs sparkling wine cuts the oily fish and crème fraîche.', 'food-pairing/smoked-salmon-blinis/'],
      ['Pan-fried scallops', 'Sweet, caramelised scallops love Chablis, Albariño or a dry Riesling.', 'food-pairing/pan-fried-scallops/']
    ]},
    { h: 'Main courses', items: [
      ['Steak', 'A tannic red stands up to the char and fat: Cabernet Sauvignon, Malbec, Rioja or a Syrah with peppery spice.', 'food-pairing/steak/'],
      ['Rack of lamb', 'Lamb and Cabernet Sauvignon are a classic match; Bordeaux or Rioja Reserva both shine.', 'food-pairing/rack-of-lamb/'],
      ['Lobster thermidor', 'A rich, creamy sauce calls for white Burgundy or a Blanc de Blancs Champagne.', 'food-pairing/lobster-thermidor/'],
      ['Mushroom risotto', 'The best vegetarian choice for a romantic dinner, with the earthy charm of Pinot Noir or Nebbiolo.', 'food-pairing/mushroom-risotto/']
    ]},
    { h: 'Dessert, and the truth about wine with chocolate', p: [
      'Chocolate is the most common Valentine\'s dessert and the hardest to pair. It coats the mouth and is sweeter than any dry wine, so a dry red tastes thin and bitter next to it. The rule is simple: the wine must be at least as sweet as the dessert.'
    ], items: [
      ['Chocolate mousse or fondant', 'Ruby or Late Bottled Vintage Port, or the sweet reds of Banyuls and Maury in southern France, have the dark fruit and sweetness to match.', 'food-pairing/chocolate-fondant/'],
      ['Strawberries and raspberries', 'Brachetto d\'Acqui, a lightly sparkling, sweet red from Piedmont, or a glass of rosé Champagne.', ''],
      ['Tiramisu', 'Moscato d\'Asti for something light, or raisiny Pedro Ximénez sherry to echo the coffee.', 'food-pairing/tiramisu/']
    ]},
    { h: 'Planning the bottles', p: [
      'For a dinner for two, two bottles are plenty: one sparkling wine for the aperitif and starter, and one red or white for the main course, with a half bottle or a glass of something sweet for dessert. Chill sparkling wine for three hours, serve whites around 10°C and reds slightly cool, and open the red half an hour before the main course.'
    ]}
  ],
  cta: [['English and Welsh wine', 'english-wine/'], ['All food and wine pairings', 'food-pairing/']]
}
];
