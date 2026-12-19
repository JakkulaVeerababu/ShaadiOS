/** The usher's instructions are translated. Guest labels and table IDs stay verbatim. */
export type Lang = "en" | "hi" | "te";

export const LANGS: { id: Lang; label: string }[] = [
  { id: "en", label: "English" },
  { id: "hi", label: "हिन्दी" },
  { id: "te", label: "తెలుగు" },
];

interface Text {
  skip: string;
  language: string;
  loading: string;
  offline: string;
  retry: string;
  changed: (revision: number) => string;
  showRevision: (revision: number) => string;
  kicker: string;
  revision: string;
  title: string;
  print: string;
  paused: string;
  empty: string;
  progress: (done: number, total: number) => string;
  allDone: string;
  order: string;
  entry: string;
  guests: (n: number) => string;
  coordinate: string;
  done: string;
  pending: string;
  acknowledge: string;
  acknowledged: string;
  release: string;
  saving: string;
  refresh: string;
  revised: string;
  unchanged: string;
  stepDone: (step: number, from: string | null, to: string) => string;
}

export const USHER_TEXT: Record<Lang, Text> = {
  en: {
    skip: "Skip to instructions",
    language: "Language for ushers",
    loading: "Loading instructions…",
    offline: "Offline. The latest instructions are unavailable.",
    retry: "Retry",
    changed: (r) => `The organiser saved revision ${r}.`,
    showRevision: (r) => `Show revision ${r}`,
    kicker: "Approved instructions only",
    revision: "revision",
    title: "Where to take each party",
    print: "Print sheet",
    paused: "Please stop. Confirm the latest seating plan with the organiser before directing guests.",
    empty: "No approved changes yet. Instructions appear here once the organiser approves a plan.",
    progress: (d, t) => `${d} of ${t} done`,
    allDone: "all steps complete",
    order: "follow the list in order so each group has room",
    entry: "Entry",
    guests: (n) => `${n} ${n === 1 ? "guest" : "guests"}`,
    coordinate: "Stop here. Arrange this move in person with the organiser before directing guests.",
    done: "Done",
    pending: "Pending",
    acknowledge: "Acknowledge",
    acknowledged: "Acknowledged",
    release: "Release",
    saving: "Saving…",
    refresh: "This update could not be saved. Reload the latest directions before continuing.",
    revised: "Previous directions have changed. Discard old printouts and confirm guest locations with the organiser.",
    unchanged: "The chart is approved. No guests need to move.",
    stepDone: (step, from, to) => `Done, step ${step}, from ${from ?? "Entry"} to ${to}`,
  },
  hi: {
    skip: "निर्देशों पर जाएँ",
    language: "निर्देशों की भाषा",
    loading: "निर्देश लोड हो रहे हैं…",
    offline: "कनेक्शन टूट गया है। अभी नए निर्देश नहीं मिल रहे हैं।",
    retry: "फिर से कोशिश करें",
    changed: (r) => `आयोजक ने संस्करण ${r} सहेजा है।`,
    showRevision: (r) => `संस्करण ${r} देखें`,
    kicker: "केवल मंज़ूर किए गए निर्देश",
    revision: "संस्करण",
    title: "हर समूह को कहाँ ले जाना है",
    print: "सूची प्रिंट करें",
    paused: "कृपया रुकें। मेहमानों को ले जाने से पहले आयोजक से पूछ लें कि अब किसे कहाँ बैठाना है।",
    empty: "अभी कोई बदलाव मंज़ूर नहीं हुआ है। आयोजक की मंज़ूरी के बाद निर्देश यहाँ दिखेंगे।",
    progress: (d, t) => `पूरे हुए चरण ${d}/${t}`,
    allDone: "सभी चरण पूरे हो गए हैं",
    order: "सूची के क्रम में चलें ताकि हर समूह को जगह मिले",
    entry: "प्रवेश द्वार",
    guests: (n) => `${n} मेहमान`,
    coordinate: "यहाँ रुकें। मेहमानों को ले जाने से पहले आयोजक से मिलकर तय करें कि जगह कैसे बदलनी है।",
    done: "हो गया",
    pending: "बाकी है",
    acknowledge: "ज़िम्मेदारी लें",
    acknowledged: "ज़िम्मेदारी ली गई",
    release: "ज़िम्मेदारी छोड़ें",
    saving: "सहेज रहे हैं…",
    refresh: "बदलाव सहेजा नहीं गया। आगे बढ़ने से पहले नए निर्देश फिर से लोड करें।",
    revised: "पुराने निर्देश बदल गए हैं। पुरानी सूची हटाएँ और आयोजक से पूछें कि मेहमान अभी कहाँ हैं।",
    unchanged: "बैठने की योजना मंज़ूर है। किसी को जगह बदलने की ज़रूरत नहीं है।",
    stepDone: (step, from, to) => `हो गया, चरण ${step}, ${from ?? "प्रवेश द्वार"} से ${to} तक`,
  },
  te: {
    skip: "సూచనలకు వెళ్లండి",
    language: "సూచనల భాష",
    loading: "సూచనలు లోడ్ అవుతున్నాయి…",
    offline: "కనెక్షన్ పోయింది. తాజా సూచనలు అందడం లేదు.",
    retry: "మళ్లీ ప్రయత్నించండి",
    changed: (r) => `నిర్వాహకులు వెర్షన్ ${r}ను సేవ్ చేశారు.`,
    showRevision: (r) => `వెర్షన్ ${r} చూడండి`,
    kicker: "ఆమోదించిన సూచనలు మాత్రమే",
    revision: "వెర్షన్",
    title: "ప్రతి బృందాన్ని ఎక్కడికి తీసుకెళ్లాలి",
    print: "జాబితాను ప్రింట్ చేయండి",
    paused: "దయచేసి ఆగండి. అతిథులను తీసుకెళ్లే ముందు ఎవరిని ఎక్కడ కూర్చోబెట్టాలో నిర్వాహకులతో మరోసారి నిర్ధారించుకోండి.",
    empty: "ఇంకా ఏ మార్పుకూ ఆమోదం రాలేదు. నిర్వాహకులు ఆమోదించిన తర్వాత సూచనలు ఇక్కడ కనిపిస్తాయి.",
    progress: (d, t) => `పూర్తయిన దశలు ${d}/${t}`,
    allDone: "అన్ని దశలూ పూర్తయ్యాయి",
    order: "ప్రతి బృందానికీ చోటు ఉండేలా జాబితాలోని క్రమాన్ని పాటించండి",
    entry: "ప్రవేశ ద్వారం",
    guests: (n) => (n === 1 ? "1 అతిథి" : `${n} అతిథులు`),
    coordinate: "ఇక్కడ ఆగండి. అతిథులను తీసుకెళ్లే ముందు నిర్వాహకులను కలిసి సీట్లు ఎలా మార్చాలో నిర్ణయించండి.",
    done: "పూర్తయింది",
    pending: "మిగిలి ఉంది",
    acknowledge: "బాధ్యత తీసుకోండి",
    acknowledged: "బాధ్యత తీసుకున్నారు",
    release: "బాధ్యత వదలండి",
    saving: "సేవ్ చేస్తున్నాం…",
    refresh: "మార్పు సేవ్ కాలేదు. కొనసాగించే ముందు తాజా సూచనలను మళ్లీ లోడ్ చేయండి.",
    revised: "మునుపటి సూచనలు మారాయి. పాత జాబితాను పక్కన పెట్టి అతిథులు ఎక్కడ ఉన్నారో నిర్వాహకులతో నిర్ధారించుకోండి.",
    unchanged: "సీట్ల ప్రణాళిక ఆమోదించారు. ఎవరూ సీటు మారాల్సిన అవసరం లేదు.",
    stepDone: (step, from, to) => `పూర్తయింది, దశ ${step}, ${from ?? "ప్రవేశ ద్వారం"} నుంచి ${to} వరకు`,
  },
};
