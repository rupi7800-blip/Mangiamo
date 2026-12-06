/**
 * Archivio interno degli alimenti per il motore senza IA: valori medi per 100 g (crudi, a parte legumi e gnocchi, già pronti),
 * prezzo medio al chilo in euro, porzioni sensate e caratteristiche utili alle diete.
 * Valori indicativi, ricavati dalle tabelle di composizione comuni: servono a calcolare piani realistici, non a sostituire il medico.
 */
export type Cibo = {
  nome: string; breve: string; cat: string;
  /** P proteina del piatto, C base di carboidrati, V verdura, F frutta, L latte o yogurt, B cereale da colazione, D crema o dolce da colazione, N frutta secca, O condimento grasso */
  ruoli: string;
  k: number; p: number; c: number; g: number; euro: number;
  min: number; max: number; por: number;
  /** R solo per insufficienza renale, G glutine, L lattosio, A di origine animale (miele), S molto salato, Z molto zuccherino, K ricco di potassio, H frutta o cibo molto ricco di carboidrati */
  flags: string;
  alias: string[];
};

// nome|breve|categoria|ruoli|kcal|prot|carb|grassi|€/kg|min|max|porzione|flag|alias
const TABELLA = `
petto di pollo|pollo|carne|P|110|23|0|1.5|9|90|220|150||pollo
petto di tacchino|tacchino|carne|P|105|23|0|1|10|90|220|150||tacchino
manzo magro|manzo|carne|P|130|21|0|5|16|80|200|130||manzo,bistecca,vitello,hamburger
lonza di maiale|maiale|carne|P|150|21|0|7|9|80|200|120||maiale,lonza
coniglio|coniglio|carne|P|130|21|0|5|11|90|200|140||coniglio
bresaola|bresaola|carne|P|150|32|0|2|30|40|90|60|S|bresaola
salmone|salmone|pesce|P|200|20|0|13|20|90|200|130||salmone
merluzzo|merluzzo|pesce|P|80|18|0|0.7|14|120|280|180||merluzzo,baccala
branzino|branzino|pesce|P|100|19|0|2.5|16|120|280|180||branzino,spigola
orata|orata|pesce|P|100|19|0|2.5|15|120|280|180||orata
nasello|nasello|pesce|P|75|17|0|0.8|12|120|300|180||nasello
platessa|platessa|pesce|P|80|17|0|1|11|120|300|180||platessa,sogliola
sgombro|sgombro|pesce|P|205|19|0|14|10|80|180|120||sgombro
trota|trota|pesce|P|120|20|0|4|12|120|250|160||trota
gamberi|gamberi|pesce|P|85|18|0|1|18|100|250|150||gamberi,gambero,gamberetti
calamari|calamari|pesce|P|90|16|2|1.5|12|100|250|150||calamari,calamaro,seppie,polpo
tonno al naturale|tonno|pesce|P|110|25|0|1|14|60|140|80|S|tonno
uova|uova|uova|P|140|12.5|1|10|4|60|180|120||uova,uovo
ricotta|ricotta|latticini|PD|150|8|3|12|7|60|200|100|L|ricotta
mozzarella|mozzarella|latticini|P|250|18|1|19|9|60|140|100|L|mozzarella
parmigiano reggiano|parmigiano|latticini|P|390|33|0|28|18|20|50|30|S|parmigiano,grana,pecorino
feta|feta|latticini|P|260|14|4|21|10|40|120|70|LS|feta
fiocchi di latte|fiocchi di latte|latticini|P|100|12|3|4|9|80|220|150|L|fiocchi
tofu|tofu|legumi|P|120|13|2|7|8|80|220|140||tofu
seitan|seitan|legumi|P|120|22|4|2|12|80|200|120|G|seitan
tempeh|tempeh|legumi|P|190|19|9|11|13|60|160|100||tempeh
ceci|ceci|legumi|P|120|7|18|2.6|3|100|300|180||ceci
lenticchie|lenticchie|legumi|P|115|9|17|0.4|3|100|300|180||lenticchie
fagioli borlotti|fagioli borlotti|legumi|P|115|8|17|0.5|3|100|300|180||borlotti,fagioli
fagioli cannellini|fagioli cannellini|legumi|P|110|8|16|0.5|3|100|300|180||cannellini
piselli|piselli|legumi|P|80|5|12|0.4|3|120|300|180||piselli
fave|fave|legumi|P|90|7|12|0.5|4|120|300|180||fave
lupini|lupini|legumi|P|110|14|8|3|4|80|200|120||lupini
pasta di semola|pasta|cereali|C|350|12|72|1.5|2|50|130|80|G|pasta,spaghetti,penne,fusilli,rigatoni,maccheroni,tagliatelle
pasta integrale|pasta integrale|cereali|C|340|13|66|2.5|2.4|50|130|80|G|integrale
riso|riso|cereali|C|350|7|78|0.6|2.5|50|120|80||riso,risotto
pasta aproteica|pasta aproteica|cereali|C|350|0.5|85|0.5|9|50|130|80|R|aproteica
riso integrale|riso integrale|cereali|C|350|7.5|74|2.2|3.2|50|120|80||riso
farro|farro|cereali|C|340|15|67|2.5|4|50|120|80|G|farro
orzo|orzo|cereali|C|340|10|70|1.5|3.5|50|120|80|G|orzo
couscous|couscous|cereali|C|360|12|73|1.5|3|50|120|80|G|couscous
quinoa|quinoa|cereali|C|370|14|64|6|7|50|110|70||quinoa
grano saraceno|grano saraceno|cereali|C|340|13|71|3|6|50|110|70||saraceno
polenta|polenta|cereali|C|350|8|75|1|2.5|50|130|80||polenta
gnocchi di patate|gnocchi|cereali|C|150|3.5|33|0.5|3|150|350|220|G|gnocchi
patate|patate|tuberi|C|77|2|17|0.1|1.2|150|400|250|K|patata,patate
patate dolci|patate dolci|tuberi|C|86|1.6|20|0.1|3|150|350|220|K|dolci
pane integrale|pane integrale|cereali|CB|250|9|45|3|4|30|120|60|G|pane
pane senza glutine|pane senza glutine|cereali|CB|250|4|50|3|7|30|120|60||pane
pane|pane|cereali|CB|270|8|57|0.5|3|30|120|60|G|pane
spinaci|spinaci|verdura|V|23|2.9|3.6|0.4|3|80|250|150|K|spinaci
broccoli|broccoli|verdura|V|34|2.8|7|0.4|2.5|80|250|150||broccoli
cavolfiore|cavolfiore|verdura|V|25|2|5|0.3|2|80|250|150||cavolfiore
zucchine|zucchine|verdura|V|17|1.2|3|0.3|2|80|250|150||zucchine,zucchina
melanzane|melanzane|verdura|V|25|1|6|0.2|2.5|80|250|150||melanzane,melanzana
peperoni|peperoni|verdura|V|26|1|6|0.3|3|80|250|150||peperoni,peperone
pomodori|pomodori|verdura|V|18|0.9|3.9|0.2|2.5|80|250|150|K|pomodori,pomodoro
cetrioli|cetrioli|verdura|V|15|0.7|3.6|0.1|2|80|250|120||cetrioli,cetriolo
carote|carote|verdura|V|41|0.9|10|0.2|1.2|60|200|100|H|carote,carota
fagiolini|fagiolini|verdura|V|31|1.8|7|0.2|3|80|250|150||fagiolini
asparagi|asparagi|verdura|V|20|2.2|3.9|0.1|6|80|250|150||asparagi
carciofi|carciofi|verdura|V|47|3.3|11|0.2|4|80|250|150||carciofi,carciofo
zucca|zucca|verdura|V|26|1|6.5|0.1|1.5|80|250|150|H|zucca
radicchio|radicchio|verdura|V|23|1.4|4.5|0.3|3|60|200|120||radicchio
porri|porri|verdura|V|31|1.8|7|0.3|3|60|200|120||porro,porri
finocchi|finocchi|verdura|V|31|1.2|7|0.2|2|80|250|150||finocchio,finocchi
cavolo cappuccio|cavolo cappuccio|verdura|V|25|1.3|6|0.1|1.6|80|250|150||cappuccio
cavolo nero|cavolo nero|verdura|V|49|4|9|0.9|4|60|200|120||cavolo nero
verza|verza|verdura|V|27|2|6|0.1|1.6|80|250|150||verza
cavolini di Bruxelles|cavolini di Bruxelles|verdura|V|43|3.4|9|0.3|4|80|200|120|H|cavolini
cicoria|cicoria|verdura|V|23|1.7|4.7|0.3|2.5|80|250|150||cicoria,cicorie
bietole|bietole|verdura|V|19|1.8|3.7|0.2|2.5|80|250|150|K|bietola,bietole
cime di rapa|cime di rapa|verdura|V|22|3|3|0.4|3|80|250|150||rapa
insalata mista|insalata mista|verdura|V|15|1.4|2.9|0.2|3|60|200|100||insalata,lattuga
rucola|rucola|verdura|V|25|2.6|3.7|0.7|8|30|120|60||rucola
sedano|sedano|verdura|V|16|0.7|3|0.2|2|50|150|100||sedano
funghi champignon|funghi|verdura|V|22|3|3|0.3|6|80|250|150||funghi,champignon
barbabietola|barbabietola|verdura|V|43|1.6|10|0.2|2|60|200|100|H|barbabietola,bietola rossa
mela|mela|frutta|F|52|0.3|14|0.2|2|100|250|150||mela,mele
pera|pera|frutta|F|57|0.4|15|0.1|2.2|100|250|150||pera,pere
arancia|arancia|frutta|F|47|0.9|12|0.1|1.5|100|300|180||arancia,arance
mandarini|mandarini|frutta|F|53|0.8|13|0.3|2.5|100|250|150||mandarini,mandarino,clementine
banana|banana|frutta|F|89|1.1|23|0.3|2|80|180|120|KH|banana,banane
kiwi|kiwi|frutta|F|61|1.1|15|0.5|3|80|200|120||kiwi
fragole|fragole|frutta|F|32|0.7|7.7|0.3|5|100|250|150||fragole,fragola
pesche|pesche|frutta|F|39|0.9|10|0.3|3|100|250|150||pesca,pesche,nettarine
albicocche|albicocche|frutta|F|48|1.4|11|0.4|3.5|100|250|150||albicocche
ciliegie|ciliegie|frutta|F|63|1.1|16|0.2|7|80|200|120||ciliegie
uva|uva|frutta|F|69|0.7|18|0.2|3|80|180|120|ZH|uva
melone|melone|frutta|F|34|0.8|8|0.2|1.5|150|350|250||melone
anguria|anguria|frutta|F|30|0.6|8|0.2|1|150|400|300||anguria,cocomero
susine|susine|frutta|F|46|0.7|11|0.3|3|100|250|150||susine,prugne
fichi|fichi|frutta|F|74|0.8|19|0.3|5|80|200|120|ZH|fichi
cachi|cachi|frutta|F|70|0.6|19|0.2|3.5|80|200|130|ZH|cachi
melagrana|melagrana|frutta|F|83|1.7|19|1.2|4|80|200|120|H|melagrana
pompelmo|pompelmo|frutta|F|42|0.8|11|0.1|2|120|300|200||pompelmo
ananas|ananas|frutta|F|50|0.5|13|0.1|2.5|100|250|150||ananas
avocado|avocado|frutta|FN|160|2|9|15|6|40|150|80|K|avocado
latte parzialmente scremato|latte|latticini|L|46|3.3|5|1.6|1.3|150|300|200|L|latte
yogurt bianco magro|yogurt|latticini|L|45|4.5|6|0.5|3|100|250|125|L|yogurt
yogurt greco 0%|yogurt greco|latticini|LD|55|10|4|0.2|5|100|250|150|L|yogurt,greco
bevanda di soia|bevanda di soia|altro|L|40|3.3|2.5|1.8|2|150|300|200||soia
yogurt di soia|yogurt di soia|altro|L|50|4|3|2.3|4|100|250|125||soia
fette biscottate|fette biscottate|cereali|B|400|11|76|6|4|20|60|30|G|biscottate
fiocchi d'avena|avena|cereali|B|370|13|60|7|3.5|30|80|40|G|avena
corn flakes|corn flakes|cereali|B|375|7|84|1|4|20|60|30|Z|cereali,corn
muesli senza zucchero|muesli|cereali|B|360|10|62|6|5|30|80|40|G|muesli
biscotti secchi|biscotti secchi|cereali|B|430|7|75|11|5|20|50|30|GZ|biscotti
gallette di mais|gallette di mais|cereali|BC|380|8|80|3|6|15|60|30||gallette
miele|miele|altro|D|304|0.3|82|0|9|10|30|15|AZH|miele
marmellata|marmellata|altro|D|250|0.4|60|0|5|10|40|20|ZH|marmellata
cioccolato fondente|cioccolato fondente|altro|D|540|8|46|35|14|10|30|20|Z|cioccolato
mandorle|mandorle|frutta secca|N|600|21|5|53|15|10|40|20||mandorle
noci|noci|frutta secca|N|650|15|7|65|14|10|40|20||noci
nocciole|nocciole|frutta secca|N|650|15|7|61|14|10|40|20||nocciole
pistacchi|pistacchi|frutta secca|N|600|20|8|50|20|10|40|20||pistacchi
anacardi|anacardi|frutta secca|N|600|18|30|46|20|10|40|20||anacardi
semi di zucca|semi di zucca|frutta secca|N|560|30|5|46|10|10|40|20||semi
semi di girasole|semi di girasole|frutta secca|N|580|21|18|48|7|10|40|20||girasole
olive verdi|olive|altro|N|115|1|4|11|8|20|80|40|S|olive
burro di arachidi|burro di arachidi|frutta secca|D|590|25|12|50|9|10|30|20||arachidi
olio extravergine d'oliva|olio|olio|O|900|0|0|100|9|5|45|10||olio
`;

const normale = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
export const parole = (t: string): string[] => normale(t).split(" ").filter(Boolean).map((w) => (w.length > 4 ? w.slice(0, -1) : w));

export const CIBI: Cibo[] = TABELLA.trim().split("\n").map((riga) => {
  const [nome, breve, cat, ruoli, k, p, c, g, euro, min, max, por, flags, alias] = riga.split("|");
  return { nome, breve, cat, ruoli, k: +k, p: +p, c: +c, g: +g, euro: +euro, min: +min, max: +max, por: +por, flags, alias: alias ? alias.split(",") : [] };
});

export const haRuolo = (c: Cibo, r: string) => c.ruoli.includes(r);
export const haFlag = (c: Cibo, f: string) => c.flags.includes(f);

/** Quanto il testo scritto dall'utente corrisponde a un alimento dell'archivio (0 = per niente; più è alto, più è preciso). */
function affinita(testo: string, c: Cibo): number {
  const t = parole(testo);
  if (!t.length) return 0;
  const nomi = [c.nome, c.breve, ...c.alias];
  let meglio = 0;
  for (const n of nomi) {
    const w = parole(n);
    if (!w.length) continue;
    if (w.every((x) => t.includes(x))) meglio = Math.max(meglio, w.length * 10 + (normale(n) === normale(testo) ? 5 : 0));
    else if (t.every((x) => w.includes(x))) meglio = Math.max(meglio, t.length * 8);
  }
  return meglio;
}

/** L'alimento dell'archivio che meglio corrisponde al testo (per esempio «radicchio di Treviso» → radicchio), oppure null. */
export function trovaCibo(testo: string): Cibo | null {
  let migliore: Cibo | null = null, punti = 0;
  for (const c of CIBI) {
    const a = affinita(testo, c);
    if (a > punti) { migliore = c; punti = a; }
  }
  return migliore;
}
