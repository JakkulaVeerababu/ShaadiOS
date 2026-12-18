/** Usher sheet wording. Guest names and table numbers are never translated. */
export type Lang = "en" | "hi" | "te";

export const LANGS: { id: Lang; label: string }[] = [
  { id: "en", label: "English" },
  { id: "hi", label: "हिन्दी" },
  { id: "te", label: "తెలుగు" },
];

interface Text {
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
}

export const USHER_TEXT: Record<Lang, Text> = {
  en: {
    kicker: "Approved instructions only",
    revision: "revision",
    title: "Where to take each party",
    print: "Print sheet",
    paused: "Please wait. Ask the organiser to confirm the latest seating plan before directing guests.",
    empty: "No approved changes yet. Proposals never appear here until an organiser approves them.",
    progress: (d, t) => `${d} of ${t} done`,
    allDone: "everyone is in place",
    order: "work top to bottom so each table has room",
    entry: "Entry",
    guests: (n) => `${n} ${n === 1 ? "guest" : "guests"}`,
    coordinate: "Coordinate this swap in person.",
    done: "Done",
  },
  hi: {
    kicker: "केवल स्वीकृत निर्देश",
    revision: "संशोधन",
    title: "हर दल को कहाँ ले जाना है",
    print: "शीट प्रिंट करें",
    paused: "कृपया रुकें। मेहमानों को बैठाने से पहले आयोजक से नई व्यवस्था की पुष्टि करें।",
    empty: "अभी कोई स्वीकृत बदलाव नहीं है। आयोजक की स्वीकृति के बिना कोई प्रस्ताव यहाँ नहीं दिखता।",
    progress: (d, t) => `${t} में से ${d} पूरे`,
    allDone: "सब अपनी जगह पर हैं",
    order: "ऊपर से नीचे के क्रम में करें ताकि हर मेज़ पर जगह रहे",
    entry: "प्रवेश",
    guests: (n) => `${n} मेहमान`,
    coordinate: "यह अदला-बदली आमने-सामने तालमेल से करें।",
    done: "हो गया",
  },
  te: {
    kicker: "ఆమోదించిన సూచనలు మాత్రమే",
    revision: "సవరణ",
    title: "ప్రతి బృందాన్ని ఎక్కడికి తీసుకెళ్లాలి",
    print: "షీట్ ప్రింట్ చేయండి",
    paused: "దయచేసి వేచి ఉండండి. అతిథులను కూర్చోబెట్టే ముందు నిర్వాహకులతో కొత్త ఏర్పాట్లను నిర్ధారించుకోండి.",
    empty: "ఇంకా ఆమోదించిన మార్పులు లేవు. నిర్వాహకులు ఆమోదించే వరకు ఏ ప్రతిపాదనా ఇక్కడ కనిపించదు.",
    progress: (d, t) => `${t} లో ${d} పూర్తయ్యాయి`,
    allDone: "అందరూ తమ స్థానాల్లో ఉన్నారు",
    order: "ప్రతి టేబుల్‌కు చోటు ఉండేలా పై నుండి కిందికి క్రమంలో చేయండి",
    entry: "ప్రవేశం",
    guests: (n) => (n === 1 ? "1 అతిథి" : `${n} అతిథులు`),
    coordinate: "ఈ మార్పిడిని స్వయంగా సమన్వయం చేయండి.",
    done: "పూర్తయింది",
  },
};
