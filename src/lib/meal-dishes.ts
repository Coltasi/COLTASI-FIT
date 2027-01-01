import { bestFirst, fitPlate, type Goal, type IdeaFood } from "@/lib/meal-idea";

/**
 * Meal ideas come from this list of real dishes, not from what's been logged or saved. No AI, so no cost per tap.
 * Weights are as eaten (cooked). To add a dish: a title, then each part with its grams and any swaps.
 */

/** name, then kcal, protein, carbs, fat per 100 g as eaten. */
const FOODS = {
  chicken: ["Grilled chicken breast", 165, 31, 0, 3.6],
  thigh: ["Roast chicken thigh, skinless", 180, 25, 0, 8.5],
  turkey: ["Grilled turkey breast", 135, 30, 0, 1],
  beef: ["Lean beef mince, browned", 175, 26, 0, 7.5],
  steak: ["Seared sirloin steak", 190, 29, 0, 8],
  pork: ["Grilled pork loin", 170, 29, 0, 6],
  cod: ["Baked cod", 105, 23, 0, 0.9],
  hake: ["Pan-fried hake", 115, 22, 0, 2.8],
  salmon: ["Baked salmon", 206, 22, 0, 12.4],
  prawns: ["Garlic prawns", 120, 23, 1, 2.5],
  tofu: ["Crispy tofu", 170, 16, 4, 10],
  eggs: ["Eggs", 143, 12.6, 0.7, 9.5],
  whites: ["Egg whites", 52, 11, 0.7, 0.2],
  rice: ["Cooked rice", 130, 2.7, 28, 0.3],
  potatoes: ["Roast baby potatoes", 100, 2.2, 19, 2],
  mash: ["Mashed potato", 95, 2, 16, 2.5],
  sweetpot: ["Roast sweet potato", 105, 2, 22, 1],
  pasta: ["Cooked pasta", 158, 5.8, 31, 0.9],
  noodles: ["Cooked egg noodles", 138, 4.5, 25, 2],
  couscous: ["Cooked couscous", 112, 3.8, 23, 0.2],
  quinoa: ["Cooked quinoa", 120, 4.4, 21, 1.9],
  lentils: ["Cooked lentils", 116, 9, 20, 0.4],
  chickpeas: ["Cooked chickpeas", 164, 9, 27, 2.6],
  beans: ["Cooked white beans", 125, 8, 22, 0.5],
  blackbeans: ["Cooked black beans", 132, 9, 23, 0.5],
  tortilla: ["Wholemeal tortilla", 300, 9, 49, 7],
  pitta: ["Wholemeal pitta", 260, 10, 50, 2],
  bread: ["Sourdough toast", 270, 9, 52, 2],
  broccoli: ["Steamed broccoli", 35, 2.8, 7, 0.4],
  greens: ["Green beans", 35, 1.8, 7, 0.2],
  asparagus: ["Grilled asparagus", 30, 2.5, 4, 0.5],
  spinach: ["Wilted spinach", 30, 3, 4, 0.5],
  peppers: ["Roast peppers and courgette", 45, 1.3, 6, 1.5],
  stirveg: ["Stir-fried vegetables", 55, 2.5, 7, 2],
  salad: ["Green salad", 20, 1.3, 3, 0.2],
  tomcuc: ["Tomato and cucumber salad", 20, 0.8, 4, 0.2],
  slaw: ["Red cabbage slaw", 45, 1.4, 7, 1.2],
  mushrooms: ["Sauteed mushrooms", 55, 3, 4, 3],
  tomsauce: ["Tomato sauce", 50, 1.6, 8, 1.5],
  passata: ["Spiced tomatoes", 35, 1.5, 6, 0.4],
  curry: ["Light curry sauce", 90, 2, 8, 5.5],
  teriyaki: ["Teriyaki sauce", 130, 3, 28, 0],
  salsa: ["Salsa", 35, 1.5, 7, 0.2],
  yogsauce: ["Yogurt garlic sauce", 75, 6, 5, 3.5],
  pesto: ["Pesto", 450, 5, 7, 44],
  oil: ["Olive oil", 884, 0, 0, 100],
  feta: ["Feta", 265, 14, 4, 21],
  parmesan: ["Parmesan", 400, 36, 3, 27],
  avocado: ["Avocado", 160, 2, 9, 15],
  hummus: ["Hummus", 250, 8, 14, 18],
  yogurt: ["Greek yogurt, 0% fat", 59, 10, 3.6, 0.4],
  cottage: ["Cottage cheese", 85, 12, 3.5, 2],
  oats: ["Oats", 379, 13, 67, 6.5],
  whey: ["Whey protein", 390, 78, 8, 6],
  milk: ["Semi-skimmed milk", 47, 3.4, 4.8, 1.6],
  berries: ["Mixed berries", 45, 1, 10, 0.3],
  banana: ["Banana", 89, 1.1, 23, 0.3],
  apple: ["Grated apple", 52, 0.3, 14, 0.2],
  honey: ["Honey", 304, 0.3, 82, 0],
  granola: ["Granola", 450, 10, 64, 17],
  almonds: ["Toasted almonds", 600, 21, 20, 52],
  pb: ["Peanut butter", 600, 25, 20, 50],
  salmonsmoked: ["Smoked salmon", 170, 22, 0, 9],
  ham: ["Lean cooked ham", 110, 19, 1, 3.5],
  lamb: ["Grilled lean lamb", 205, 28, 0, 10],
  duck: ["Seared duck breast, skinless", 180, 27, 0, 8],
  seabass: ["Pan-fried sea bass", 150, 23, 0, 6],
  monkfish: ["Roast monkfish", 97, 19, 0, 2],
  swordfish: ["Grilled swordfish", 170, 24, 0, 8],
  squid: ["Griddled squid", 120, 20, 3, 3],
  mussels: ["Steamed mussels", 110, 18, 5, 3],
  gnocchi: ["Cooked gnocchi", 160, 4, 33, 1],
  orzo: ["Cooked orzo", 150, 5, 30, 1],
  bulgur: ["Cooked bulgur", 90, 3, 19, 0.3],
  udon: ["Cooked udon noodles", 130, 3, 27, 0.5],
  ricenoodles: ["Cooked rice noodles", 108, 1.8, 24, 0.2],
  naan: ["Naan bread", 290, 9, 50, 6],
  corntortilla: ["Corn tortillas", 218, 6, 45, 3],
  bun: ["Burger bun", 270, 9, 49, 4],
  pizzabase: ["Thin pizza base", 270, 9, 52, 3],
  polenta: ["Soft polenta", 85, 2, 17, 1],
  squash: ["Roast butternut squash", 60, 1.2, 12, 1],
  aubergine: ["Roast aubergine", 60, 1, 7, 3.5],
  pakchoi: ["Garlic pak choi", 40, 1.6, 3, 2.5],
  edamame: ["Edamame", 121, 12, 9, 5],
  kimchi: ["Kimchi", 30, 2, 4, 0.5],
  cucumber: ["Smashed cucumber", 40, 1, 4, 2],
  mango: ["Mango salsa", 55, 0.8, 12, 0.3],
  guac: ["Guacamole", 155, 2, 8, 14],
  tzatziki: ["Tzatziki", 70, 4, 4, 4],
  chimichurri: ["Chimichurri", 280, 2, 4, 28],
  romesco: ["Romesco sauce", 280, 6, 10, 24],
  gochujang: ["Gochujang glaze", 200, 4, 42, 2],
  peanut: ["Peanut satay sauce", 260, 9, 14, 19],
  greencurry: ["Thai green curry sauce", 120, 2, 6, 10],
  tikka: ["Tikka masala sauce", 100, 2.5, 9, 6],
  miso: ["Miso ginger dressing", 180, 4, 20, 9],
  hoisin: ["Hoisin sauce", 220, 3, 44, 3],
  soy: ["Soy and ginger sauce", 80, 6, 12, 0],
  bbq: ["Barbecue sauce", 170, 1, 40, 0.5],
  lemon: ["Lemon herb dressing", 220, 0.5, 4, 23],
  marinara: ["Pizza tomato sauce", 50, 1.5, 8, 1.5],
  mozzarella: ["Light mozzarella", 170, 20, 2, 9],
  cheddar: ["Reduced-fat cheddar", 310, 27, 1, 22],
  olives: ["Olives", 145, 1, 4, 15],
  chorizo: ["Chorizo", 380, 22, 2, 32],
  pickled: ["Pickled red onion", 45, 1, 10, 0.1],
  // Broths, per 100 ml (see LIQUIDS).
  chickbroth: ["Chicken broth", 15, 2, 1, 0.5],
  beefbroth: ["Beef broth", 15, 2.5, 1, 0.3],
  bonebroth: ["Bone broth", 35, 6.5, 0.5, 0.6],
  vegbroth: ["Vegetable broth", 8, 0.3, 1.5, 0.1],
  misobroth: ["Miso broth", 25, 2, 3, 0.8],
  phobroth: ["Spiced pho broth", 20, 1.5, 3, 0.3],
} satisfies Record<string, [string, number, number, number, number]>;

/** Typical fiber per 100 g as eaten. Anything not listed has next to none. */
const FIBER: Partial<Record<keyof typeof FOODS, number>> = {
  tofu: 1, rice: 0.4, potatoes: 2, mash: 1.5, sweetpot: 3.3, pasta: 1.8, noodles: 1.2, couscous: 1.4, quinoa: 2.8, lentils: 7.9, chickpeas: 7.6, beans: 6.3, blackbeans: 8.7,
  tortilla: 6, pitta: 6, bread: 3, broccoli: 3, greens: 3.2, asparagus: 2, spinach: 2.4, peppers: 1.8, stirveg: 2.5, salad: 1.5, tomcuc: 1, slaw: 2.2, mushrooms: 1.5,
  tomsauce: 1.5, passata: 1.4, curry: 1.2, salsa: 1.5, pesto: 1.5, avocado: 6.7, hummus: 5.5, oats: 10, whey: 1, berries: 4, banana: 2.6, apple: 2.4, granola: 7, almonds: 11, pb: 6,
  gnocchi: 2, orzo: 1.8, bulgur: 4.5, udon: 1, ricenoodles: 0.9, naan: 2.2, corntortilla: 6, bun: 2.5, pizzabase: 2.5, polenta: 1, squash: 2.5, aubergine: 2.8, pakchoi: 1, edamame: 5,
  kimchi: 2, cucumber: 0.6, mango: 1.5, guac: 5.5, tzatziki: 0.4, chimichurri: 1.5, romesco: 3, gochujang: 1.5, peanut: 2.5, greencurry: 0.8, tikka: 1.5, miso: 1, hoisin: 1.5, bbq: 0.5,
  marinara: 1.5, olives: 3, pickled: 1.2,
};

/** Foods measured in millilitres, not grams. */
const LIQUIDS = new Set<keyof typeof FOODS>(["chickbroth", "beefbroth", "bonebroth", "vegbroth", "misobroth", "phobroth"]);

/** The word each food takes in a dish title. */
const WORD: Partial<Record<keyof typeof FOODS, string>> = { chicken: "chicken", thigh: "chicken", turkey: "turkey", beef: "beef", steak: "steak", pork: "pork", cod: "cod", hake: "hake", salmon: "salmon", prawns: "prawn", lamb: "lamb", duck: "duck", seabass: "sea bass", monkfish: "monkfish", swordfish: "swordfish", ham: "ham", tofu: "tofu", yogurt: "yogurt", cottage: "cottage cheese", rice: "rice", potatoes: "potatoes", mash: "mash", sweetpot: "sweet potato", noodles: "noodles", couscous: "couscous", quinoa: "quinoa", beans: "white beans", chickpeas: "chickpea" };

/** In a title, {0} and {1} are the first and second part, so it still reads right after a swap. */
type Dish = [title: string, parts: [keyof typeof FOODS, number][][]];

const LUNCH_DINNER: Dish[] = [
  ["Greek {0} bowl", [[["chicken", 170], ["turkey", 170]], [["rice", 150], ["couscous", 150]], [["tomcuc", 150]], [["yogsauce", 60]]]],
  ["{0} with tomato and {1}", [[["cod", 220], ["hake", 220]], [["beans", 150], ["potatoes", 220]], [["passata", 150]], [["oil", 8]]]],
  ["{0} with {1} and asparagus", [[["salmon", 150]], [["potatoes", 220], ["sweetpot", 220]], [["asparagus", 150]]]],
  ["{0} burrito bowl", [[["beef", 160], ["chicken", 160]], [["rice", 130], ["blackbeans", 150]], [["salsa", 80]], [["salad", 80]], [["avocado", 40]]]],
  ["{0} garlic {1}", [[["prawns", 200], ["chicken", 200]], [["noodles", 180], ["rice", 180]], [["stirveg", 200]]]],
  ["Teriyaki {0} {1} bowl", [[["salmon", 140], ["tofu", 180]], [["rice", 160], ["noodles", 160]], [["broccoli", 180]], [["teriyaki", 30]]]],
  ["{0} fajita wraps", [[["chicken", 160], ["steak", 160]], [["tortilla", 110]], [["peppers", 180]], [["yogsauce", 50]]]],
  ["{0} with {1} and green beans", [[["steak", 170], ["pork", 170]], [["mash", 220], ["potatoes", 220]], [["greens", 180]]]],
  ["Beef bolognese", [[["beef", 160]], [["pasta", 180]], [["tomsauce", 180]], [["parmesan", 10]]]],
  ["{0} and chickpea curry", [[["chicken", 160], ["prawns", 190]], [["rice", 130], ["chickpeas", 100]], [["curry", 150]], [["spinach", 100]]]],
  ["{0} with sweet potato and slaw", [[["pork", 170], ["turkey", 170]], [["sweetpot", 220]], [["slaw", 150]]]],
  ["{0} with lemony {1}", [[["hake", 200], ["cod", 200]], [["couscous", 170], ["quinoa", 170]], [["peppers", 200]], [["oil", 8]]]],
  ["{0} and {1} salad", [[["chicken", 150], ["turkey", 150]], [["beans", 180], ["chickpeas", 180]], [["tomcuc", 200]], [["oil", 10]]]],
  ["{0} pesto pasta", [[["chicken", 150], ["prawns", 180]], [["pasta", 180]], [["greens", 120]], [["pesto", 15]]]],
  ["Harissa chicken with couscous", [[["thigh", 170]], [["couscous", 170]], [["peppers", 200]], [["yogsauce", 50]]]],
  ["{0} pitta with hummus", [[["turkey", 150], ["chicken", 150]], [["pitta", 90]], [["salad", 100]], [["hummus", 40]]]],
  ["{0} and broccoli stir-fry", [[["steak", 160], ["tofu", 190]], [["noodles", 160], ["rice", 160]], [["broccoli", 200]], [["teriyaki", 30]]]],
  ["Mushroom omelette and toast", [[["eggs", 120]], [["whites", 150]], [["mushrooms", 120]], [["bread", 80]], [["salad", 80]]]],
  ["Spiced lentils with {0}", [[["chicken", 140], ["pork", 140]], [["lentils", 200]], [["passata", 120]], [["spinach", 100]]]],
  ["{0} and tomato {1}", [[["prawns", 200], ["cod", 220]], [["rice", 170], ["quinoa", 170]], [["passata", 150]], [["peppers", 150]], [["oil", 8]]]],
  ["{0} tacos with slaw", [[["cod", 200], ["prawns", 200]], [["tortilla", 100]], [["slaw", 150]], [["yogsauce", 50]], [["salsa", 60]]]],
  ["{0} quinoa salad with feta", [[["chicken", 150], ["turkey", 150]], [["quinoa", 160]], [["tomcuc", 180]], [["feta", 30]]]],
  ["Sticky tofu {1}", [[["tofu", 220]], [["noodles", 170], ["rice", 170]], [["stirveg", 220]], [["teriyaki", 30]]]],
  ["{0} and tomato pasta", [[["prawns", 180], ["chicken", 150]], [["pasta", 190]], [["tomsauce", 180]]]],
  ["{0} bibimbap", [[["beef", 150], ["tofu", 180]], [["rice", 150]], [["stirveg", 150]], [["kimchi", 80]], [["gochujang", 20]]]],
  ["Thai green curry with {0}", [[["chicken", 160], ["prawns", 200]], [["rice", 140]], [["greencurry", 150]], [["greens", 150]]]],
  ["{0} satay noodles", [[["chicken", 160], ["tofu", 200]], [["ricenoodles", 180]], [["stirveg", 180]], [["peanut", 30]]]],
  ["Miso {0} with udon and pak choi", [[["salmon", 140], ["cod", 220]], [["udon", 180]], [["pakchoi", 180]], [["miso", 20]]]],
  ["Hoisin {0} noodles", [[["duck", 150], ["pork", 150]], [["noodles", 170]], [["stirveg", 200]], [["hoisin", 25]]]],
  ["Soy ginger {0} with edamame rice", [[["seabass", 170], ["hake", 170]], [["rice", 140]], [["edamame", 80]], [["pakchoi", 150]], [["soy", 30]]]],
  ["{0} tikka masala with naan", [[["chicken", 170], ["prawns", 200]], [["naan", 80], ["rice", 140]], [["tikka", 130]], [["cucumber", 100]]]],
  ["Gochujang {0} with smashed cucumber", [[["thigh", 170], ["pork", 170]], [["rice", 160]], [["cucumber", 200]], [["gochujang", 30]]]],
  ["{0} poke bowl", [[["salmon", 130], ["tofu", 150]], [["rice", 150]], [["edamame", 80]], [["mango", 80]], [["soy", 25]]]],
  ["{0} pho-style noodle soup", [[["steak", 150], ["chicken", 150]], [["ricenoodles", 180]], [["pakchoi", 180]], [["soy", 20]]]],
  ["{0} paella", [[["prawns", 150], ["chicken", 150]], [["rice", 180]], [["mussels", 100]], [["passata", 100]], [["peppers", 100]], [["oil", 8]]]],
  ["Grilled {0} with romesco and potatoes", [[["swordfish", 160], ["monkfish", 220]], [["potatoes", 220]], [["asparagus", 150]], [["romesco", 30]]]],
  ["Griddled squid with white beans", [[["squid", 220]], [["beans", 180], ["potatoes", 220]], [["salad", 100]], [["lemon", 15]]]],
  ["{0} and chorizo stew", [[["chicken", 150], ["cod", 220]], [["chorizo", 25]], [["chickpeas", 150]], [["passata", 150]], [["spinach", 80]]]],
  ["Mussels in tomato broth with toast", [[["mussels", 300]], [["bread", 100]], [["passata", 150]], [["salad", 80]]]],
  ["Sea bass with roast aubergine and orzo", [[["seabass", 170], ["cod", 220]], [["orzo", 170]], [["aubergine", 150]], [["lemon", 12]]]],
  ["Lamb koftas with tzatziki and bulgur", [[["lamb", 150], ["beef", 150]], [["bulgur", 200]], [["tomcuc", 180]], [["tzatziki", 70]]]],
  ["{0} shawarma wrap", [[["chicken", 160], ["lamb", 160]], [["pitta", 100]], [["salad", 100]], [["pickled", 40]], [["yogsauce", 50]]]],
  ["{0} souvlaki with potatoes", [[["pork", 170], ["chicken", 170]], [["potatoes", 230]], [["tomcuc", 180]], [["tzatziki", 70]]]],
  ["Moroccan {0} with bulgur and squash", [[["lamb", 150], ["chicken", 150]], [["bulgur", 190]], [["squash", 200]], [["yogsauce", 40]]]],
  ["{0} fattoush with feta", [[["chicken", 160], ["steak", 160]], [["pitta", 70]], [["tomcuc", 220]], [["feta", 30]], [["lemon", 12]]]],
  ["Stuffed aubergine with {0}", [[["lamb", 140], ["turkey", 140]], [["aubergine", 250]], [["couscous", 150]], [["passata", 100]], [["feta", 25]]]],
  ["{0} meatballs with orzo", [[["turkey", 170], ["beef", 170]], [["orzo", 180]], [["tomsauce", 180]], [["parmesan", 10]]]],
  ["Gnocchi with {0} and spinach", [[["chicken", 160], ["prawns", 200]], [["gnocchi", 200]], [["spinach", 120]], [["tomsauce", 120]], [["parmesan", 10]]]],
  ["{0} margherita pizza", [[["ham", 90], ["prawns", 130]], [["pizzabase", 130]], [["marinara", 80]], [["mozzarella", 80]], [["salad", 80]]]],
  ["{0} with soft polenta and mushrooms", [[["steak", 160], ["pork", 160]], [["polenta", 250]], [["mushrooms", 180]], [["greens", 120]]]],
  ["Chimichurri {0} with sweet potato", [[["steak", 170], ["chicken", 170]], [["sweetpot", 230]], [["salad", 100]], [["chimichurri", 20]]]],
  ["Duck with squash and green beans", [[["duck", 170], ["pork", 170]], [["squash", 220]], [["potatoes", 150]], [["greens", 150]], [["oil", 5]]]],
  ["{0} burger with slaw", [[["beef", 160], ["turkey", 160]], [["bun", 90]], [["slaw", 140]], [["cheddar", 20]], [["bbq", 20]]]],
  ["Barbecue {0} with potatoes and slaw", [[["thigh", 170], ["pork", 170]], [["potatoes", 230]], [["slaw", 160]], [["bbq", 30]]]],
  ["Carnitas-style {0} tacos", [[["pork", 160], ["chicken", 160]], [["corntortilla", 100]], [["slaw", 100]], [["salsa", 60]], [["guac", 40]]]],
  ["{0} tacos with mango salsa", [[["prawns", 200], ["cod", 220]], [["corntortilla", 100]], [["mango", 100]], [["slaw", 100]], [["guac", 40]]]],
  ["{0} quesadilla", [[["chicken", 140], ["beef", 140]], [["tortilla", 110]], [["cheddar", 30]], [["peppers", 120]], [["salsa", 60]]]],
  ["{0} and rice noodle soup", [[["chicken", 150], ["prawns", 150]], [["chickbroth", 400], ["bonebroth", 400]], [["ricenoodles", 150]], [["pakchoi", 150]], [["soy", 15]]]],
  ["{0} and white bean soup with toast", [[["chicken", 140], ["turkey", 140]], [["chickbroth", 400], ["bonebroth", 400]], [["beans", 150]], [["spinach", 100]], [["bread", 70]]]],
  ["Miso {0} broth with udon", [[["tofu", 150], ["prawns", 150]], [["misobroth", 350]], [["udon", 170]], [["pakchoi", 120]]]],
  ["Beef pho", [[["steak", 130]], [["phobroth", 400], ["beefbroth", 400]], [["ricenoodles", 170]], [["salad", 80]], [["soy", 15]]]],
  ["{0} and lentil soup", [[["thigh", 130], ["turkey", 140]], [["vegbroth", 400], ["chickbroth", 400]], [["lentils", 150]], [["peppers", 120]], [["yogsauce", 40]]]],
  ["{0} chilli with rice", [[["beef", 160], ["turkey", 160]], [["rice", 140]], [["blackbeans", 120]], [["passata", 150]], [["yogsauce", 40]]]],
];

const BREAKFAST: Dish[] = [
  ["Berry protein oats", [[["oats", 60]], [["whey", 30]], [["milk", 150]], [["berries", 120]]]],
  ["{0} berry bowl", [[["yogurt", 250], ["cottage", 250]], [["berries", 150]], [["granola", 35]], [["honey", 10]]]],
  ["Smoked salmon scrambled eggs on toast", [[["eggs", 120]], [["salmonsmoked", 80]], [["bread", 80]]]],
  ["Spinach and feta egg-white omelette", [[["whites", 200]], [["eggs", 60]], [["spinach", 100]], [["feta", 25]], [["bread", 70]]]],
  ["Banana peanut butter protein pancakes", [[["oats", 50]], [["whites", 150]], [["banana", 100]], [["pb", 15]]]],
  ["Cottage cheese avocado toast with eggs", [[["bread", 80]], [["cottage", 120]], [["avocado", 40]], [["eggs", 110]]]],
  ["Overnight apple oats", [[["oats", 55]], [["yogurt", 180]], [["apple", 120]], [["almonds", 15]]]],
  ["Ham and mushroom eggs", [[["eggs", 120]], [["ham", 80]], [["mushrooms", 120]], [["bread", 70]]]],
  ["Banana peanut butter shake", [[["whey", 35]], [["milk", 300]], [["banana", 120]], [["pb", 12]]]],
  ["Baked eggs in spiced tomatoes", [[["eggs", 170]], [["passata", 200]], [["bread", 80], ["pitta", 80]], [["feta", 20]]]],
  ["Shakshuka with feta", [[["eggs", 120]], [["passata", 200]], [["feta", 30]], [["bread", 80], ["pitta", 80]], [["whites", 100]]]],
  ["Breakfast burrito", [[["eggs", 150]], [["tortilla", 90]], [["blackbeans", 80]], [["salsa", 50]], [["cheddar", 15]]]],
  ["Turkish eggs with yogurt and toast", [[["eggs", 120]], [["yogurt", 200]], [["bread", 80]], [["whites", 100]]]],
  ["Ham and cheese egg muffin", [[["eggs", 120]], [["ham", 80]], [["bun", 80]], [["cheddar", 20]]]],
  ["Smoked salmon and avocado bagel plate", [[["salmonsmoked", 100]], [["bread", 90]], [["avocado", 50]], [["cottage", 100]]]],
  ["Mango protein yogurt pot", [[["yogurt", 300]], [["mango", 120]], [["granola", 40]], [["whey", 15]]]],
  ["Banana berry smoothie bowl", [[["yogurt", 200]], [["whey", 25]], [["banana", 100]], [["berries", 100]], [["granola", 30]]]],
  ["Peanut butter and banana overnight oats", [[["oats", 55]], [["yogurt", 150]], [["banana", 90]], [["pb", 15]], [["whey", 15]]]],
  ["Cottage cheese pancakes with berries", [[["oats", 45]], [["cottage", 150]], [["eggs", 60]], [["berries", 120]], [["honey", 10]]]],
  ["Huevos rancheros", [[["eggs", 150]], [["corntortilla", 80]], [["salsa", 80]], [["blackbeans", 100]], [["avocado", 30]]]],
];

function toFood(key: keyof typeof FOODS, amount: number): IdeaFood {
  const [name, kcal, protein_g, carbs_g, fat_g] = FOODS[key];
  return { name, short: WORD[key] ?? key, amount, unit: LIQUIDS.has(key) ? "ml" : "g", savedId: null, per: { kcal, protein_g, carbs_g, fat_g, fiber_g: FIBER[key] ?? 0, base: 100 } };
}

/** Fish, poultry and so on, so two cuts of the same thing don't count as variety. */
const FAMILY: Partial<Record<keyof typeof FOODS, string>> = {
  chicken: "poultry", thigh: "poultry", turkey: "poultry", duck: "poultry", beef: "red", steak: "red", lamb: "red", pork: "pork", ham: "pork",
  cod: "white fish", hake: "white fish", seabass: "white fish", monkfish: "white fish", salmon: "oily fish", salmonsmoked: "oily fish",
  swordfish: "oily fish", prawns: "shellfish", squid: "shellfish", mussels: "shellfish",
};
const familyOf = (title: string) => {
  const main = [...LUNCH_DINNER, ...BREAKFAST].find((d) => d[0] === title)?.[1][0][0][0];
  return main && (FAMILY[main] ?? main);
};

/**
 * One dish that fits what's left today and hasn't been shown lately. `seen` is oldest first.
 * Picks at random among the better fits, avoiding the protein of the last two ideas; once they've all been shown, the one shown longest ago comes back.
 */
export function pickDish(breakfast: boolean, goal: Goal, seen: string[], random: () => number = Math.random) {
  const ranked = (breakfast ? BREAKFAST : LUNCH_DINNER)
    .map(([title, parts]) => {
      const options = parts.map((opts) => opts.map(([k, g]) => toFood(k, g)));
      // Serve the dish as named; only reach for a swap when that can't stay within the day's limits.
      const cost = fitPlate(options.map((o) => o[0]), goal).cost;
      return cost < 1000 ? { title, parts: options, cost } : { title, ...bestFirst(options, goal) };
    })
    .sort((a, b) => a.cost - b.cost);
  // A cost of 1000 or more means it goes past a limit for the day.
  const within = ranked.filter((d) => d.cost < 1000);
  const fits = within.length ? within : ranked.slice(0, 5);
  const last = (title: string) => seen.lastIndexOf(title);
  const better = fits.slice(0, Math.max(10, Math.ceil(fits.length * 0.6)));
  let pool = better.filter((d) => last(d.title) < 0);
  if (!pool.length) pool = fits.filter((d) => last(d.title) < 0);
  if (!pool.length) pool = [[...fits].sort((a, b) => last(a.title) - last(b.title))[0]];
  // Change protein from the last two ideas where there's a choice (breakfast is mostly eggs and dairy, so only the last).
  const recent = seen.slice(breakfast ? -1 : -2).map(familyOf);
  const different = pool.filter((d) => !recent.includes(familyOf(d.title)));
  if (different.length) pool = different;
  return pool[Math.floor(random() * pool.length)];
}
