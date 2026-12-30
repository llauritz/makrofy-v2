// Foods for the extras bench (extras.mjs): does the AI fill also get fibre,
// sugar, saturated fat and salt right?
//
// Staples carry `parts`: a USDA SR Legacy description (exact) and a weight in
// grams. Their references are read from the USDA download at run time.
// Brands carry `label`: the values printed on the pack for the portion as
// written, with the page they were read from on 30 Dec 2026. A nutrient the
// page doesn't list is left out and not scored.
// `tol` is the allowed relative kcal error. Vague foods have no reference:
// the right reply is a question.

export const FOODS_VERSION = "2026-12-30"

const per = (label, grams) =>
  Object.fromEntries(
    Object.entries(label).map(([k, v]) => [k, (v * grams) / 100])
  )

export const FOODS = [
  // ── Staples: fibre ─────────────────────────────────────────────────────
  {
    text: "1 banana",
    kind: "staple",
    tol: 0.12,
    parts: [["Bananas, raw", 118]],
  },
  {
    text: "150 g Erbsen, gekocht",
    kind: "staple",
    tol: 0.12,
    parts: [
      ["Peas, green, frozen, cooked, boiled, drained, without salt", 150],
    ],
  },
  {
    text: "200 g cooked lentils",
    kind: "staple",
    tol: 0.1,
    parts: [["Lentils, mature seeds, cooked, boiled, without salt", 200]],
  },
  {
    text: "30 g almonds",
    kind: "staple",
    tol: 0.08,
    parts: [["Nuts, almonds", 30]],
  },
  {
    text: "100 g avocado",
    kind: "staple",
    tol: 0.08,
    parts: [["Avocados, raw, all commercial varieties", 100]],
  },
  {
    text: "50 g oats with 250 ml whole milk",
    kind: "staple",
    tol: 0.1,
    parts: [
      ["Cereals, oats, regular and quick, not fortified, dry", 50],
      ["Milk, whole, 3.25% milkfat, with added vitamin D", 258],
    ],
  },
  {
    text: "200 g de arroz blanco cocido",
    kind: "staple",
    tol: 0.08,
    parts: [["Rice, white, long-grain, regular, enriched, cooked", 200]],
  },
  {
    text: "150 g cooked chickpeas",
    kind: "staple",
    tol: 0.1,
    parts: [
      [
        "Chickpeas (garbanzo beans, bengal gram), mature seeds, cooked, boiled, without salt",
        150,
      ],
    ],
  },
  // ── Staples: sugar ─────────────────────────────────────────────────────
  {
    text: "30 g raisins",
    kind: "staple",
    tol: 0.08,
    parts: [
      [
        "Raisins, dark, seedless (Includes foods for USDA's Food Distribution Program)",
        30,
      ],
    ],
  },
  {
    text: "200 ml de jugo de naranja",
    kind: "staple",
    tol: 0.15,
    parts: [
      [
        "Orange juice, raw (Includes foods for USDA's Food Distribution Program)",
        208,
      ],
    ],
  },
  { text: "20 g honey", kind: "staple", tol: 0.08, parts: [["Honey", 20]] },
  {
    text: "250 ml whole milk",
    kind: "staple",
    tol: 0.1,
    parts: [["Milk, whole, 3.25% milkfat, with added vitamin D", 258]],
  },
  {
    text: "20 g dark chocolate, 70–85%",
    kind: "staple",
    tol: 0.1,
    parts: [["Chocolate, dark, 70-85% cacao solids", 20]],
  },
  // ── Staples: saturated fat and salt ────────────────────────────────────
  {
    text: "20 g salted butter",
    kind: "staple",
    tol: 0.08,
    parts: [["Butter, salted", 20]],
  },
  {
    text: "10 g olive oil",
    kind: "staple",
    tol: 0.08,
    parts: [["Oil, olive, salad or cooking", 10]],
  },
  {
    text: "2 Eier, gekocht",
    kind: "staple",
    tol: 0.15,
    parts: [["Egg, whole, cooked, hard-boiled", 100]],
  },
  {
    text: "150 g grilled chicken breast",
    kind: "staple",
    tol: 0.12,
    parts: [
      ["Chicken, broilers or fryers, breast, meat only, cooked, roasted", 150],
    ],
  },
  {
    text: "100 g raw salmon",
    kind: "staple",
    tol: 0.12,
    parts: [["Fish, salmon, Atlantic, farmed, raw", 100]],
  },
  {
    text: "30 g feta",
    kind: "staple",
    tol: 0.1,
    parts: [["Cheese, feta", 30]],
  },
  {
    text: "40 g cheddar",
    kind: "staple",
    tol: 0.1,
    parts: [
      [
        "Cheese, cheddar (Includes foods for USDA's Food Distribution Program)",
        40,
      ],
    ],
  },
  {
    text: "150 g cottage cheese",
    kind: "staple",
    tol: 0.15,
    parts: [["Cheese, cottage, creamed, large or small curd", 150]],
  },
  {
    text: "80 g white bread with 10 g salted butter",
    kind: "staple",
    tol: 0.1,
    parts: [
      ["Bread, white, commercially prepared (includes soft bread crumbs)", 80],
      ["Butter, salted", 10],
    ],
  },
  {
    text: "50 g hummus",
    kind: "staple",
    tol: 0.2,
    parts: [["Hummus, commercial", 50]],
  },

  // ── Brands, from the label ─────────────────────────────────────────────
  {
    text: "15 g Nutella",
    kind: "branded",
    tol: 0.08,
    src: "https://www.rewe.de/shop/p/nutella-450g/900852",
    label: per(
      { kcal: 539, p: 6.3, f: 30.9, c: 57.5, su: 56.3, sf: 10.6, sa: 0.107 },
      15
    ),
  },
  {
    text: "100 g Haribo Goldbären",
    kind: "branded",
    tol: 0.06,
    src: "https://www.rewe.de/shop/p/haribo-fruchtgummi-goldbaeren-175g/7772669",
    label: { kcal: 343, p: 6.9, f: 0.5, c: 77, su: 46, sf: 0.1, sa: 0.07 },
  },
  {
    text: "half a 415 g can of Heinz baked beans",
    kind: "branded",
    tol: 0.08,
    src: "https://www.sainsburys.co.uk/gol-ui/product/heinz-baked-beans-in-a-rich-tomato-sauce-415g",
    label: { kcal: 168, p: 10, f: 0.7, c: 32.1, fi: 8, su: 8.9, sa: 1.3 },
  },
  {
    text: "2 Weetabix",
    kind: "branded",
    tol: 0.08,
    src: "https://weetabix.co.uk/our-products/weetabix/weetabix/",
    label: {
      kcal: 136,
      p: 4.5,
      f: 0.8,
      c: 26,
      fi: 3.8,
      su: 1.6,
      sf: 0.2,
      sa: 0.1,
    },
  },
  {
    text: "Red Bull 250 ml",
    kind: "branded",
    tol: 0.06,
    src: "https://www.redbull.com/gb-en/energydrink/products/red-bull-energy-drink-ingredients-list",
    label: { kcal: 115, p: 0, f: 0, c: 27.5, su: 27.5, sf: 0, sa: 0.25 },
  },
  {
    text: "30 g Pringles Original",
    kind: "branded",
    tol: 0.08,
    src: "https://www.tesco.com/groceries/en-GB/products/268283426",
    label: per(
      { kcal: 516, p: 3.8, f: 33, c: 51, fi: 2.6, su: 1.4, sf: 3.4, sa: 1.4 },
      30
    ),
  },

  // The recipe differs by country (540 to 590 kcal elsewhere), so more slack.
  {
    text: "Big Mac",
    kind: "branded",
    tol: 0.13,
    src: "https://www.mcdonalds.be/en/our-menu/big-mac",
    label: {
      kcal: 524,
      p: 27,
      f: 27,
      c: 43,
      fi: 3.6,
      su: 8.8,
      sf: 9.8,
      sa: 2.2,
    },
  },

  // ── Vague: asking for more nutrients must not stop the question ────────
  { text: "sandwich", kind: "vague" },
  { text: "a bowl of pasta", kind: "vague" },
  { text: "Curry", kind: "vague" },
]
