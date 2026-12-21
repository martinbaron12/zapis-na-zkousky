import {
  Cormorant_Garamond,
  Crimson_Pro,
  EB_Garamond,
  Fraunces,
  Geist,
  Geist_Mono,
  Libre_Baskerville,
  Literata,
  Newsreader,
  Playfair_Display,
  Source_Serif_4,
  Spectral,
} from "next/font/google";

// Prohlížeč stáhne jen písma, která aktivní vzhled opravdu použije.

const geist = Geist({ variable: "--font-geist-sans", subsets: ["latin", "latin-ext"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin", "latin-ext"], preload: false });
const baskerville = Libre_Baskerville({ variable: "--font-baskerville", subsets: ["latin", "latin-ext"], preload: false });
const garamond = EB_Garamond({ variable: "--font-garamond", subsets: ["latin", "latin-ext"], preload: false });
const sourceSerif = Source_Serif_4({ variable: "--font-source-serif", subsets: ["latin", "latin-ext"], preload: false });
const cormorant = Cormorant_Garamond({ variable: "--font-cormorant", subsets: ["latin", "latin-ext"], preload: false });
const spectral = Spectral({ variable: "--font-spectral", subsets: ["latin", "latin-ext"], weight: ["400", "500", "600", "700"], preload: false });
const newsreader = Newsreader({ variable: "--font-newsreader", subsets: ["latin", "latin-ext"], preload: false });
const playfair = Playfair_Display({ variable: "--font-playfair", subsets: ["latin", "latin-ext"], preload: false });
const literata = Literata({ variable: "--font-literata", subsets: ["latin", "latin-ext"], preload: false });
const crimson = Crimson_Pro({ variable: "--font-crimson", subsets: ["latin", "latin-ext"], preload: false });
const fraunces = Fraunces({ variable: "--font-fraunces", subsets: ["latin", "latin-ext"], preload: false });

export const fontVariables = [
  geist,
  geistMono,
  baskerville,
  garamond,
  sourceSerif,
  cormorant,
  spectral,
  newsreader,
  playfair,
  literata,
  crimson,
  fraunces,
]
  .map((f) => f.variable)
  .join(" ");
