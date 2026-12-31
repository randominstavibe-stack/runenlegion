/**
 * Inhaltlicher Vorschlag für den T3/T4-Neuaufbau.
 *
 * Jede Fähigkeit der Stufen 3 und 4 (inklusive Grundangriffe und Ultimaten)
 * bekommt hier einen Arbeitstitel, ein neues Bildrezept und eine neue Mechanik.
 * Die Seite `artifacts/ability-review/index.html` wird daraus generiert; der
 * Generator bricht ab, wenn ein Clip ohne Vorschlag bleibt.
 */

export interface AbilityProposal {
  /** Arbeitstitel – darf sich im Feinschliff noch ändern. */
  title: string;
  /** Neues Bild: Lagen, Bausteine, Farbwelt. */
  visual: string;
  /** Neue Mechanik innerhalb der Engine (Ziele, Effekte, Statuseffekte). */
  mechanic: string;
  /** Warum die alte Fassung ersetzt wird. */
  why: string;
}

export interface ClassArc {
  t3: { title: string; claim: string };
  t4: { title: string; claim: string };
  palette: { t3: string; t4: string; note: string };
}

export const CLASS_ARCS: Record<string, ClassArc> = {
  warrior: {
    t3: { title: 'Runenklinge', claim: 'Bresche und Bund: Der Waffenmeister kämpft mit Formation, Standarte und Bodenrissen.' },
    t4: { title: 'Himmlischer Champion', claim: 'Gericht von oben: fallende Lichtklingen, Kuppel, Flügel — der Champion richtet, statt zuzuschlagen.' },
    palette: { t3: 'Runenblau #6f9bff + Stahl #dfe8ff, Akzent Gold', t4: 'Sonnenweiß #fff4d0 + Himmelsblau #9cc2ff', note: 'T3 kalt und diszipliniert, T4 warm und überwältigend.' },
  },
  mage: {
    t3: { title: 'Erzmagier', claim: 'Prisma, Zeit und Gravitation: Der Erzmagier verändert das Feld, bevor der Schaden kommt.' },
    t4: { title: 'Arkaner Herrscher', claim: 'Kosmos: Supernova, Schwarzes Loch, Sternenkrone — jede Fähigkeit ist ein Himmelskörper.' },
    palette: { t3: 'Prisma-Cyan #7fd9ff + Magenta #ff7ad9', t4: 'Tiefviolett #8a6bff + Sternenweiß #ffffff', note: 'T3 bricht Licht, T4 beugt Raum.' },
  },
  assassin: {
    t3: { title: 'Meisterassassine', claim: 'Der Meister arbeitet mit Kopien: Spiegel, Nachbilder und der Draht, der erst nach dem Schnitt sichtbar wird.' },
    t4: { title: 'Schattenfürst', claim: 'Der Fürst herrscht: Krone, Riss und Parade — Nacht wird zur Waffe, nicht zur Tarnung.' },
    palette: { t3: 'Violett #c07bff + Türkis #6be8d8', t4: 'Blutrot #ff5c8a + Nachtblau #2a1a4a', note: 'T3 ist schnell und kalt, T4 langsam, schwer und königlich.' },
  },
  ranger: {
    t3: { title: 'Meisterjäger', claim: 'Der Jäger jagt: Falke, Dornenhagel und ein Instinkt, der Ziele setzt, bevor der Pfeil fliegt.' },
    t4: { title: 'Avatar der Natur', claim: 'Der Hain selbst greift ein: Weltbaum, Sonnenpfeil, Blattorkan und Geisterbestien.' },
    palette: { t3: 'Waldgrün #8fe06a + Bernstein #ffd27a', t4: 'Jade #6be8d8 + Weißgold #fff0b0', note: 'T3 riecht nach Harz, T4 leuchtet wie ein heiliger Hain.' },
  },
  berserker: {
    t3: { title: 'Runenberserker', claim: 'Der Kriegsherr bricht den Boden: Risse, Blutringe und ein Opfer, das er sich selbst schneidet.' },
    t4: { title: 'Dämonenberserker', claim: 'Die Hölle bricht durch: Pforte, Axtwurf, Amoklauf und ein Dämon, der hinter ihm aufsteht.' },
    palette: { t3: 'Glutorange #ff8a4c + Schwarzstahl #3a1a14', t4: 'Höllenrot #ff3d3d + Gelb #ffe36e', note: 'T3 glüht, T4 brennt.' },
  },
  paladin: {
    t3: { title: 'Himmelswächter', claim: 'Der Wächter hält die Linie: Lichtwand, Morgenurteil und eine Lanze, die Verbündete mitheilt.' },
    t4: { title: 'Seraph des Lichts', claim: 'Der Seraph richtet: Halo, Kettenklinge, Phalanx und ein Federsturm aus Klingen.' },
    palette: { t3: 'Gold #ffd76a + Elfenbein #fff3c4', t4: 'Weißglut #ffffff + Rosenlicht #ffc9b0', note: 'T3 ist Morgen, T4 ist Mittag.' },
  },
  healer: {
    t3: { title: 'Hohepriesterin', claim: 'Die Quelle fließt: Quellsegen, Sonnenstrafe und ein Lebensband, das heilt und zurückschlägt.' },
    t4: { title: 'Lichtavatarin', claim: 'Die Avatarin wird Licht: Morgenröte, Gnadenfeder, Halo und ein Sonnenurteil.' },
    palette: { t3: 'Warmgold #ffe08a + Quellgrün #bff8c0', t4: 'Morgenweiß #fff8e0 + Rosé #ffcfd0', note: 'T3 wärmt, T4 blendet.' },
  },
  summoner: {
    t3: { title: 'Seelenfürst', claim: 'Der Fürst bindet: Knochenketten, Seelenstrom und ein Ossarium aus Knochen.' },
    t4: { title: 'Lichkönig', claim: 'Der König erntet: Seelensense, Ritual, Seuchenlanze und ein Riss, aus dem Hände greifen.' },
    palette: { t3: 'Seelengrün #8de06a + Knochenweiß #d8d0b8', t4: 'Giftgrün #b6ff5c + Violett #9a6bff', note: 'T3 ist kaltes Licht, T4 ist faulige Pracht.' },
  },
};

/**
 * Neue Bildbausteine. Bewusst als Bibliothek statt als 88 Einzelfunktionen:
 * jede Fähigkeit kombiniert zwei bis drei Lagen, wodurch die Silhouette
 * entsteht, ohne dass jede Fähigkeit eigenen Renderercode braucht.
 */
export const PRIMITIVES: { id: string; name: string; look: string }[] = [
  { id: 'fissure', name: 'Bodenriss', look: 'Ein Riss läuft vom Wirker nach vorn, Splitter und Staub steigen auf, die Naht glüht nach.' },
  { id: 'blade', name: 'Klingenbahn', look: 'Eine kurze, helle Bahn folgt der Waffe, bleibt als Naht in der Luft stehen und zersplittert.' },
  { id: 'pillar', name: 'Lichtsäule', look: 'Eine schmale Säule bricht aus dem Boden, flackert in der Mitte und verglüht von oben nach unten.' },
  { id: 'constellation', name: 'Sternbild', look: 'Punkte verbinden sich zu einer Figur, die kurz als Ganzes aufleuchtet und dann verblasst.' },
  { id: 'runes', name: 'Runenkreis', look: 'Ein Kreis aus Zeichen brennt in den Boden und pulsiert im Takt der Wirkung.' },
  { id: 'void', name: 'Leere', look: 'Ein dunkler Fleck saugt Licht und Partikel an, bleibt kurz stehen und schließt sich.' },
  { id: 'sun', name: 'Sonne', look: 'Eine gleißende Scheibe steigt auf und wirft Strahlen über das Feld.' },
  { id: 'meteor', name: 'Meteor', look: 'Ein glühender Brocken stürzt herab und hinterlässt eine brennende Mulde.' },
  { id: 'roots', name: 'Wurzeln', look: 'Wurzeln brechen aus dem Boden, greifen nach den Zielen und ziehen sie fest.' },
  { id: 'gate', name: 'Tor', look: 'Ein Rahmen aus Licht oder Knochen öffnet sich, dahinter wartet Schwärze.' },
  { id: 'banner', name: 'Standarte', look: 'Eine Standarte schlägt in den Boden, danach pulsieren Ringe über die Gruppe.' },
  { id: 'fallblade', name: 'Fallklinge', look: 'Eine Klinge stürzt aus dem oberen Bildrand, bleibt stecken und detoniert.' },
  { id: 'dome', name: 'Kuppel', look: 'Eine Halbkugel aus Facetten legt sich über die Gruppe und bricht das Licht.' },
  { id: 'well', name: 'Gravitationsbrunnen', look: 'Ringe kippen nach innen, Trümmer kreisen, dann klappt der Brunnen zu.' },
  { id: 'prismfan', name: 'Prismafächer', look: 'Ein Strahl trifft ein Prisma und teilt sich in einen Fächer farbiger Strahlen.' },
  { id: 'hourglass', name: 'Zeitblase', look: 'Eine Blase mit rotierenden Zeigern; im Inneren erstarren Splitter.' },
  { id: 'rift', name: 'Riss', look: 'Ein vertikaler Schnitt in der Luft, der Materie einsaugt und am Rand flimmert.' },
  { id: 'afterimage', name: 'Nachbild', look: 'Eine Kette halbtransparenter Kopien entlang eines Sprungs.' },
  { id: 'volley', name: 'Salve', look: 'Ein Bogen aus Geschossen fällt von oben in die Reihen, Einschläge bleiben stehen.' },
  { id: 'grove', name: 'Hain', look: 'Wurzeln und ein Stamm wachsen aus dem Boden, die Krone schließt sich über der Gruppe.' },
  { id: 'crown', name: 'Krone', look: 'Eine Krone sinkt herab oder kreist über dem Wirker und zieht Strahlen nach.' },
  { id: 'bonechain', name: 'Knochenkette', look: 'Gliedmaßenketten schießen aus dem Boden und ziehen sich straff.' },
  { id: 'warcry', name: 'Schallstoß', look: 'Ringe und Splitter fliegen vom Wirker nach vorn, der Boden bebt.' },
  { id: 'wire', name: 'Spannfaden', look: 'Ein dünner Faden spannt sich, zuckt, und der Treffer erscheint erst danach.' },
  { id: 'lightwall', name: 'Lichtwand', look: 'Eine Wand aus Lichtsäulen schiebt sich nach vorn und bricht an der Front.' },
  { id: 'dawn', name: 'Morgenhorizont', look: 'Über dem Feld öffnet sich ein Horizont; Strahlen laufen von dort nach unten.' },
  { id: 'sundisc', name: 'Sonnenscheibe', look: 'Eine Scheibe kondensiert, zieht Lichtfäden an und feuert einen gebündelten Strahl.' },
  { id: 'mercy', name: 'Gnadenfeder', look: 'Eine einzelne Feder sinkt langsam, kreist und legt sich auf den Verbündeten.' },
  { id: 'halo', name: 'Halo', look: 'Ein Ring kreist um die Gruppe und schlägt Funkenbögen zu den Gegnern.' },
  { id: 'hawk', name: 'Geisterfalke', look: 'Ein Vogelgeist stürzt aus dem Himmel, trifft und zerbirst in Federn.' },
  { id: 'bloodring', name: 'Blutring', look: 'Ein geschlossener Ring aus Blutbögen, Tropfen bleiben kurz in der Luft stehen.' },
  { id: 'soulscythe', name: 'Seelensense', look: 'Eine breite Sense aus Seelenlicht fegt über die Reihen, Seelen lösen sich heraus.' },
  { id: 'soulstream', name: 'Seelenstrom', look: 'Ein Fluss aus Seelen fließt vom Ziel zum Wirker und kreist dort.' },
  { id: 'plaguelance', name: 'Seuchenlanze', look: 'Ein Speer aus fauligem Licht mit einem Fliegenschwarm im Kielwasser.' },
  { id: 'bonewall', name: 'Knochenwall', look: 'Eine Wand aus Rippen und Schädeln baut sich auf und schließt sich zur Kuppel.' },
  { id: 'ritual', name: 'Ritualkreis', look: 'Ein Kreis brennt sich in den Boden, Kugeln kreisen, der Wirker wächst sichtbar.' },
  { id: 'spring', name: 'Lichtquelle', look: 'Eine Quelle bricht auf, Lichtwasser läuft nach außen und heilt die Ränder.' },
  { id: 'dawnsweep', name: 'Morgenfeger', look: 'Ein breiter Lichtfeger läuft von hinten nach vorn über das Feld und lässt eine glühende Schneise zurück.' },
];

export const PROPOSALS: Record<string, AbilityProposal> = {
  /* ------------------------------------------------------------ Krieger */
  basic_warrior_3: {
    title: 'Runenschnitt',
    visual: 'Eine kurze Klingenbahn (`blade`) bleibt als glühende Naht in der Luft stehen und reißt erst danach den Boden auf (`fissure`, klein). Kein Ring — der Grundangriff bleibt schnell und lesbar.',
    mechanic: 'Zwei Treffer auf die Front, 18 % Chance auf Markierung. Unverändert im Tempo, aber die Marke wird zur Vorbereitung für Bresche.',
    why: 'Form `blade` ist neu; die alte `runes`-Aura teilte sich mit Eiserner Bund und Aegis — ein Grundangriff darf keine Aura zeichnen.',
  },
  w3_runebreaker: {
    title: 'Bresche',
    visual: 'Eine Klingenbahn am Wirker (`blade`), ein Fall von oben (`fallblade`, klein) und ein Riss, der nach hinten läuft (`fissure`). Zum Schluss bricht die Kante auf.',
    mechanic: 'Zwei Treffer auf die Front, Rüstungsbruch (`sunder`), Marke — der erste echte Flächenbruch des Kriegers.',
    why: 'Form `blade` ist neu; die alte `slash`-Form war identisch mit Hieb (T1), nur Farbe und ein zweiter Bogen kamen dazu.',
  },
  w3_ironvow: {
    title: 'Eiserner Bund',
    visual: 'Eine Standarte schlägt ein (`banner`), Ketten aus Licht legen sich um die Gruppe (`dome`, halb). Ringe pulsieren im Takt der Standarte.',
    mechanic: 'Schild und Haltung für die Gruppe, Reinigung, kleiner Selbstschild. Die Standarte steht für die Dauer des Effekts.',
    why: 'Form `banner` ist neu; die alte `runes`-Kreisoptik teilte sich mit Runenhieb und Aegis der Legion.',
  },
  w3_bladerift: {
    title: 'Klingenriss',
    visual: 'Der Boden reißt (`fissure`), aus dem Riss schießen Klingen nach oben (`blades`). Die Klingen bleiben kurz stehen, dann sinken sie.',
    mechanic: 'Alle Gegner, Blutung, eigener Tempo-Buff. Der Riss trifft die Hinterlinie mit halber Kraft.',
    why: 'Form `fissure` ist neu; die alte `blades`-Form war identisch mit Klingenwall (T2) — dieselben Klingen, dieselbe Richtung, nur blauer.',
  },
  ult_warrior_3: {
    title: 'Breschensturm',
    visual: 'Eigene Bühne: Die Klinge wird gepflanzt, ein Riss rennt über das ganze Feld, an seinen Kanten fahren Schildwände hoch, Runensplitter fallen von oben. Drei Phasen (Aufziehen, Bruch, Nachbeben).',
    mechanic: 'Hinrichtung an der Front (unter 40 % Leben), Rüstungsbruch auf alle, Schild und Haltung für die Gruppe. Der Bruch bleibt bis zum Ende der Bühne sichtbar.',
    why: 'Eigene Bühne `warrior_runebreach` mit der Grammatik `rise`; T3 und T4 teilen sich keine Bühne mehr.',
  },
  basic_warrior_4: {
    title: 'Sonnenklinge',
    visual: 'Zwei Bahnen aus Sonnenfeuer (`blade`, golden), über denen eine kleine Krone (`crown`, sehr klein) aufglüht; die Naht reißt als Riss nach (`fissure`, sehr klein).',
    mechanic: 'Zwei Treffer, Chance auf Brandmal. Markiert für das Himmelsurteil.',
    why: 'Form `blade` ist neu; die alte `holy`-Form ist die Paladin-Grundform, der Champion soll nicht wie ein Paladin aussehen.',
  },
  w4_sunfall: {
    title: 'Sonnenfall',
    visual: 'Vier Lichtklingen fallen versetzt vom Himmel (`fallblade`), bleiben im Boden stecken und detonieren nacheinander (`pillar`, kurz).',
    mechanic: 'Alle Gegner, Brand, Marke. Die letzte Klinge trifft die Hinterlinie zusätzlich.',
    why: 'Form `fallblade` ist neu; die alte `pillar`-Lichtsäule war die Standardform und erzählte dieselbe Idee nur als Säule.',
  },
  w4_aegis: {
    title: 'Legionskuppel',
    visual: 'Eine Kuppel schließt sich über der Gruppe (`dome`), ein Lichtspeer verlässt sie nach hinten (`lightwall`-Splitter). Die Kuppel bleibt als Schild sichtbar.',
    mechanic: 'Schild, Reinigung und Eile für alle, Schaden auf die Hinterlinie. Der Schild wird beim Treffer sichtbar verbraucht.',
    why: 'Form `dome` ist neu; die alte `runes`-Ringoptik teilte sich mit Runenhieb und Eisernem Bund — die vierte Fähigkeit desselben Kits darf nicht wieder Ringe zeichnen.',
  },
  w4_judgment: {
    title: 'Himmelsurteil',
    visual: 'Eine einzelne, übergroße Klinge stürzt auf die Hinterlinie (`fallblade`, groß), der Einschlag wirft eine Druckwelle (`shockwave`) und reißt den Boden auf (`fissure`).',
    mechanic: 'Hinterlinie, Betäubung, Marke; gegen markierte Ziele zusätzlicher Schaden (neue Regel `bonusVs`).',
    why: 'Form `fallblade` ist neu; die alte `beam`-Form ist die Bogenschützen-Grundform, das Urteil soll ein Fall sein, kein Schuss.',
  },
  w4_champion: {
    title: 'Champion-Eid',
    visual: 'Eine Krone steigt (`crown`), eine Kuppel legt sich um die Gruppe (`dome`), eine Klinge zieht eine Bahn (`blade`). Ruhiger, großer Auftritt statt Partikelregen.',
    mechanic: 'Angriff und Tempo für sich, Heilung und Schild für alle. Kein Schaden — der Eid ist der Übergang in die nächste Phase.',
    why: 'Form `crown` ist neu; die alte `nova`-Ringoptik war ein Ring um den Wirker, der Champion braucht ein Bild, das nach Aufstieg aussieht.',
  },
  ult_warrior_4: {
    title: 'Klingenhimmel',
    visual: 'Eigene Bühne: Der Champion steigt, Flügel aus Licht, sieben Klingen fallen in einer Reihe, die letzte bricht die Hinterlinie, eine Kuppel schließt das Feld. Vier Phasen.',
    mechanic: 'Zweifacher Flächensturm, Hinrichtung auf die Hinterlinie, Gruppenheilung, Angriffsbuff. Deutlich längere Inszenierung (1,8 s).',
    why: 'Eigene Bühne `warrior_skyblades` mit der Grammatik `descend`; sieben Klingen und eine Kuppel statt Ringen auf derselben Bühne.',
  },

  /* -------------------------------------------------------------- Magier */
  basic_mage_3: {
    title: 'Splitterstrahl',
    visual: 'Ein Prismafächer (`prismfan`) öffnet sich an der Hand, aus dem ein dünner Strahl bündelt (`beam`, schmal). Kurz, spitz, ohne Fläche.',
    mechanic: 'Ein Treffer auf den schwächsten Gegner, Chance auf Marke. Der Splitter trifft ein zweites Ziel mit 30 %.',
    why: 'Der Grundangriff bleibt schmal und spitz; die große Sternbild-Optik gehört den Ultimaten.',
  },
  m3_prismcage: {
    title: 'Prismenkerker',
    visual: 'Am Stab lädt sich ein Prisma auf; beim Ziel schnappt ein hexagonaler Prismenkäfig zu, zwei Lichtklingen schlagen hinein, dann birst der Käfig in Splitter.',
    mechanic: 'Stärkster Angreifer, zwei Treffer, Rüstungsbruch und kurze Betäubung. Der Käfig hält das Ziel sichtbar fest.',
    why: 'Eigene Form `prismcage`: Nahaufnahme am Einzelziel statt Flächenwirkung; der Kontrollzauber des Erzmagiers.',
  },
  m3_conjunction: {
    title: 'Konjunktion',
    visual: 'Über dem Wirker entzündet sich ein Sternbild aus vier Sternen, Sternfäden schießen zu den Gegnern und zwei Säulen aus Sternenlicht schlagen mit goldenen Schockringen ein.',
    mechanic: 'Zwei Wellen auf alle Gegner, danach Verwundbarkeit. Erst Schaden, dann die Marke, damit der Zauber sich nicht selbst verstärkt.',
    why: 'Eigene Form `conjunction`: ein Himmelsereignis über dem ganzen Feld, das Folgezauber vorbereitet.',
  },
  m3_cometlance: {
    title: 'Kometenlanze',
    visual: 'Ein Komet sammelt sich am Stab und schießt als Lanze schräg durch die Hinterlinie; beim Einschlag blaue Splitter, ein Ring quer zur Flugbahn und verwehende Glut.',
    mechanic: 'Hinterlinie, Bonus gegen betäubte Ziele, Kettensprung auf ein weiteres Ziel. Passt mit dem Käfig zusammen.',
    why: 'Eigene Form `cometlance`: gerichteter Durchschlag mit klarer Flugbahn statt Fläche oder Brunnen.',
  },
  ult_mage_3: {
    title: 'Ereignishorizont',
    visual: 'Eigene Bühne am Ziel: Ein schwarzes Loch öffnet sich, die Akkretionsscheibe dreht sich mit gebeugtem Licht, Trümmer stürzen hinein, dann Kollaps, Schockwelle und Verdampfen.',
    mechanic: 'Flächenschaden, Rüstungsbruch und kurze Betäubung für alle Gegner. Die Bühne bleibt bis zum Verdampfen am Einschlagsort.',
    why: 'Die Bühne zeigt die Fantasy des Ultimats direkt: ein Schwarzes Loch beim Gegner, das das Feld mitreißt.',
  },
  basic_mage_4: {
    title: 'Sternensplitter',
    visual: 'Eine kleine Krone aus Sternen (`crown`, klein) sammelt sich über der Hand und zieht eine blasse Sternbildspur (`constellation`, dünn) hinter dem Splitter her.',
    mechanic: 'Ein Treffer, Chance auf Brand. Markiert das Ziel für das Sonnenurteil.',
    why: 'Form `sun` ist die Heiligenschein-Optik und gehört zur Heilerin; der Herrscher braucht eine eigene Grundform.',
  },
  m4_supernova: {
    title: 'Supernova',
    visual: 'Ein Stern implodiert über dem Wirker (`well`, klein), wird zu einem weißen Punkt, dann detoniert ein ringförmiger Schock nach außen (`nova`, weiß). Zwei klar getrennte Phasen.',
    mechanic: 'Alle Gegner, Betäubung, eigener Angriffsbuff. Der Schaden ist deutlich höher als bei T3, die Betäubung ähnlich lang.',
    why: 'Form `sun` ist nur eine große Scheibe; eine Supernova braucht Implosion und Schock, nicht mehr Ringe.',
  },
  m4_blackhole: {
    title: 'Singularität',
    visual: 'Ein schwarzer Kern öffnet sich am schwächsten Ziel (`rift`), Licht und Splitter biegen sich nach innen, dann schießt ein dünner Jet heraus (`well`, invertiert).',
    mechanic: 'Hinrichtung am schwächsten Ziel, Verlangsamung auf alle. Gegen markierte Ziele zusätzlicher Schaden.',
    why: 'Form `void` ist die weiche Leere der T3-Fähigkeiten; die Singularität braucht einen harten, schwarzen Kern.',
  },
  m4_astral: {
    title: 'Astralkrone',
    visual: 'Eine Krone aus Sternbildern kreist über dem Wirker (`crown`), ein Halo aus Sternlinien legt sich um die Gruppe (`halo`, dünn). Ruhig, fast zeremoniell.',
    mechanic: 'Angriff für sich, Schild, Eile und Reinigung für alle. Kein Schaden — die Krone ist der Übergang in die nächste Phase.',
    why: 'Form `constellation` teilen sich Prismasplitter und Astralkrone; die Krone ist die eigentliche Fantasy.',
  },
  m4_meteorfall: {
    title: 'Meteorschwarm',
    visual: 'Fünf Meteore fallen versetzt (`fallblade`, brennend), jeder hinterlässt einen Krater mit Rauch. Die Einschläge überlappen sich nicht.',
    mechanic: 'Drei Ziele, drei Treffer, Brand. Der letzte Einschlag trifft ein weiteres Ziel.',
    why: 'Form `meteor` ist bereits ein Einzelmeteor; der Schwarm braucht eine Kaskade, keine größere Flamme.',
  },
  ult_mage_4: {
    title: 'Galaxienkrone',
    visual: 'Eigene Bühne: Eine Galaxienspirale öffnet sich, die Krone entzündet sich, drei Sternschnuppen schlagen ein, ein Sternenschild legt sich um die Gruppe. Vier Phasen, 1,9 s.',
    mechanic: 'Zweifacher Flächensturm, drei zusätzliche Sternschnuppen, Gruppenschild, Angriffsbuff. Der stärkste Einzelmoment des Magiers.',
    why: 'Gleiche Bühne wie Sternenfall (T1) — der Nutzer hat genau diesen Fall benannt.',
  },

  /* ---------------------------------------------------------- Assassine */
  basic_assassin_3: {
    title: 'Schattenfächer',
    visual: 'Drei kurze Schnitte fächern aus dem Sprung; die Nachbildspur (`afterimage`) führt die Klingen (`blades`, klein) erst nach.',
    mechanic: 'Zwei Treffer, Chance auf Blutung. Der dritte Schnitt trifft nur, wenn das Ziel blutet.',
    why: 'Form `clones` ist die große Spiegelbild-Optik; ein Grundangriff soll schnell sein, keine Ansammlung von Kopien.',
  },
  a3_garrote: {
    title: 'Kehlgriff',
    visual: 'Ein dünner Draht spannt sich hinter der Hinterlinie (`wire`), zieht sich zusammen, der Assassine erscheint erst beim Treffer (`afterimage`).',
    mechanic: 'Hinterlinie, Betäubung, Blutung. Der Draht trifft das Ziel mit den wenigsten Lebenspunkten in der Reihe.',
    why: 'Form `thrust` ist identisch mit Schattenstoß (T1) — derselbe Stich, nur mit Blutspritzern.',
  },
  a3_mirror: {
    title: 'Spiegelklingen',
    visual: 'Drei Spiegelbilder stellen sich im Dreieck auf (`afterimage`), ein Spannfaden zieht sich zwischen ihnen straff (`wire`), dann schlagen alle gleichzeitig zu und zerfallen.',
    mechanic: 'Drei Ziele, zwei Treffer, Marke. Die Kopien treffen nacheinander, nicht gleichzeitig.',
    why: 'Form `clones` ist identisch mit dem T3-Grundangriff — dieselben Silhouetten, nur mehr davon.',
  },
  a3_umbra: {
    title: 'Schattenschritt',
    visual: 'Der Assassine löst sich in eine Kette von Nachbildern auf (`afterimage`), verschwindet in einem kleinen Riss (`rift`, klein) und erscheint hinter der Hinterlinie.',
    mechanic: 'Hinterlinie, Blutung, Reinigung, Tempo. Der Schritt macht ihn kurz unverwundbar (rein darstellerisch).',
    why: 'Form `void` ist die weiche Leere; der Schattenschritt braucht Bewegung, keinen Nebel.',
  },
  ult_assassin_3: {
    title: 'Klingenkreis',
    visual: 'Eigene Bühne: Der Assassine verschwindet, sechs Klingen fallen im Kreis um das Ziel (`fallblade`, Kreis), er erscheint in der Mitte, dann bricht der Kreis nach innen. Drei Phasen.',
    mechanic: 'Sechs Treffer auf das schwächste Ziel, Blutung. Jeder Treffer verlängert die Blutung.',
    why: 'Ultimaten nutzen die Klassenbühne; Schattentanz und Klingenregen sind dieselbe Figur mit mehr Klingen.',
  },
  basic_assassin_4: {
    title: 'Nachtklinge',
    visual: 'Zwei Schnitte, die eine schwarze Naht in der Luft hinterlassen (`rift`, sehr klein), die kurz nachflimmert.',
    mechanic: 'Zwei Treffer, Chance auf Blutung. Die Naht markiert das Ziel für die Krone.',
    why: 'Form `void` teilt sich mit Schattenschritt und Leerenriss — der Grundangriff braucht eine eigene Note.',
  },
  a4_execution: {
    title: 'Seelenexekution',
    visual: 'Ein einzelner, sehr dünner Strich (`wire`), dann verlässt eine Seelenflamme den Körper (`souls`, klein). Kein Effektfeuerwerk — die Leere danach ist der Effekt.',
    mechanic: 'Hinrichtung am schwächsten Ziel, Marke. Gegen markierte Ziele deutlich stärker.',
    why: 'Form `thrust` ist bereits der T1-Stoß; die Exekution braucht Stille statt eines weiteren Stichs.',
  },
  a4_phantom: {
    title: 'Phantomparade',
    visual: 'Fünf Schattensilhouetten marschieren in einer Reihe über das Feld (`afterimage`, groß), jede schlägt einmal zu, dann lösen sie sich auf.',
    mechanic: 'Alle Gegner, zwei Treffer, Blutung. Die Parade trifft die Hinterlinie zuerst.',
    why: 'Form `clones` teilt sich mit Schattenfächer und Spiegelklingen; eine Parade ist eine Bewegung, keine Ansammlung von Kopien.',
  },
  a4_void: {
    title: 'Leerenriss',
    visual: 'Ein vertikaler Riss öffnet sich (`rift`), die Hinterlinie wird sichtbar hineingezogen, am Rand hängen Seelenfetzen (`souls`, klein).',
    mechanic: 'Hinterlinie, Hinrichtung, Selbstheilung. Der Riss heilt ihn um die Zahl der getroffenen Ziele.',
    why: 'Form `void` teilt sich mit Schattenschritt und Nachtklinge und wirkt wie ein Nebel, nicht wie ein Schnitt.',
  },
  a4_crown: {
    title: 'Krone der Nacht',
    visual: 'Eine schwarze Krone sinkt über dem schwächsten Ziel herab (`crown`), die Umgebung wird dunkel, dann klappt die Krone zu.',
    mechanic: 'Hinrichtung am schwächsten Ziel, Marke auf alle, Angriff und Tempo für sich.',
    why: 'Form `runes` ist die Krieger-Optik; die Krone ist die eigentliche Fantasy des Schattenfürsten.',
  },
  ult_assassin_4: {
    title: 'Nachtthron',
    visual: 'Eigene Bühne: Ein Thron aus Schatten steigt aus dem Boden, der Mantel wird zu Flügeln, die Nacht fällt über das Feld, zwei Klingen kreuzen sich vor dem Thron. Vier Phasen.',
    mechanic: 'Flächenschaden, zweifache Hinrichtung am schwächsten Ziel, Marke auf alle, Selbstheilung.',
    why: 'Gleiche Bühne wie Schattentanz (T1) mit mehr Partikeln — der Fürst braucht einen Thron, keinen Kreis.',
  },

  /* ---------------------------------------------------------- Waldläufer */
  basic_ranger_3: {
    title: 'Falkenfeder',
    visual: 'Zwei Pfeile mit Federfahne (`volley`, klein), die im Flug eine kurze Spur ziehen. Kein Bogen, keine Fläche.',
    mechanic: 'Zwei Treffer, Chance auf Blutung. Der zweite Pfeil sucht ein Ziel in derselben Reihe.',
    why: 'Form `roots` ist die große Dornenoptik; ein Grundangriff darf keine Wurzeln ziehen.',
  },
  r3_raptor: {
    title: 'Falkensturz',
    visual: 'Ein Geisterfalke stürzt aus dem oberen Bildrand (`hawk`), trifft die Hinterlinie und zerbirst in Federn, die kurz nachflirren.',
    mechanic: 'Hinterlinie, Marke, Blutung. Der Falke trifft das Ziel mit der niedrigsten Verteidigung.',
    why: 'Form `beam` ist identisch mit dem Präzisionsschuss (T1) — derselbe Strahl, nur grün.',
  },
  r3_thornfall: {
    title: 'Dornenhagel',
    visual: 'Eine Salve aus Dornenpfeilen fällt im Bogen (`volley`), wo sie landet, brechen Wurzeln auf (`roots`, klein).',
    mechanic: 'Alle Gegner, Blutung, Rüstungsbruch. Die Wurzeln halten das Ziel kurz fest.',
    why: 'Form `roots` teilt sich mit Falkenpfeil und Weltbaumsegen — dieselben Wurzeln in drei Fähigkeiten.',
  },
  r3_hunt: {
    title: 'Jagdinstinkt',
    visual: 'Ein Raubtiergeist kreist einmal um den Jäger (`hawk`, klein), die Augen leuchten (`sigil`, kurz), dann schnellt ein Pfeil nach vorn.',
    mechanic: 'Angriff und Eile für sich, Schaden und Marke am schwächsten Ziel. Der Buff gilt für den nächsten Schuss.',
    why: 'Form `sigil` ist ein reines Bodenzeichen; der Instinkt braucht Bewegung und ein Ziel.',
  },
  ult_ranger_3: {
    title: 'Dornenkäfig',
    visual: 'Eigene Bühne: Wurzeln schießen um die Front hoch und schließen sich zu einem Käfig, der Jäger erscheint auf der Krone, ein Pfeil markiert das Feld, Regeneration läuft über die Gruppe. Drei Phasen.',
    mechanic: 'Front betäubt, Käfig hält kurz, Regeneration und Eile für alle. Der Käfig bleibt als Feldobjekt stehen.',
    why: 'Ultimaten nutzen die Klassenbühne; Wurzelkäfig und Naturzorn sind dieselbe Wurzelgrafik.',
  },
  basic_ranger_4: {
    title: 'Lebenslanze',
    visual: 'Ein Hain (`grove`, sehr klein) öffnet sich an der Hand, aus dem der Pfeil als Lebenslicht (`beam`, schmal) nach vorn fährt und beim Einschlag aufblüht.',
    mechanic: 'Ein Treffer, Marke. Jeder dritte Schuss heilt die Gruppe (Passive bleibt).',
    why: 'Form `sun` ist die Heiler-Optik; der Avatar der Natur braucht eine eigene Grundform.',
  },
  r4_worldtree: {
    title: 'Weltbaumsegen',
    visual: 'Ein Weltbaum wächst hinter der Gruppe (`grove`, groß), die Krone schließt sich über ihnen, Licht fällt durch die Blätter.',
    mechanic: 'Heilung, Regeneration, Haltung und Reinigung für alle. Der Baum bleibt als Schauplatz stehen.',
    why: 'Form `roots` teilen sich Falkenpfeil und Dornenhagel; ein Baum ist mehr als Wurzeln.',
  },
  r4_sunarrow: {
    title: 'Sonnenpfeil',
    visual: 'Über dem Feld öffnet sich ein Morgenhorizont (`dawn`, klein); aus ihm fährt der Pfeil als schmaler Lichtstrahl (`beam`) nieder, die Spur bleibt als Naht.',
    mechanic: 'Hinrichtung am schwächsten Ziel, Marke. Gegen markierte Ziele zusätzlicher Schaden.',
    why: 'Form `beam` ist bereits an Falkensturz vergeben — der Sonnenpfeil ist ein Ereignis, kein weiterer Strahl.',
  },
  r4_leafstorm: {
    title: 'Blattorkan',
    visual: 'Ein Hain schießt in die Höhe (`grove`, klein), dann reißt der Wirbel die Blätter mit (`vortex`) über drei Gegner; die Blätter bleiben am Boden liegen.',
    mechanic: 'Drei Ziele, drei Treffer, Blutung. Der Orkan wandert von vorn nach hinten.',
    why: 'Form `vortex` ist ein Dreh; der Blattorkan braucht Schnittspuren, keinen Sog.',
  },
  r4_primal: {
    title: 'Urkraft',
    visual: 'Der Avatar verschmilzt mit dem Hain (`grove`), Geisterbestien (Wolf, Falke) lösen sich aus dem Stamm und rennen nach vorn (`hawk`).',
    mechanic: 'Hinterlinie, Verlangsamung auf alle, Angriff und Tempo für sich. Die Bestien treffen nacheinander.',
    why: 'Form `rain` ist ein Pfeilhagel; die Urkraft ist ein Ruf des Hains, kein Regen.',
  },
  ult_ranger_4: {
    title: 'Weltbaumgericht',
    visual: 'Eigene Bühne: Der Weltbaum bricht aus dem Boden, seine Äste fegen über alle Reihen, Blätter regnen, Wurzeln halten die Front, die Gruppe regeneriert. Vier Phasen, 1,8 s.',
    mechanic: 'Flächenschaden, zwei Geisterpfeile auf drei Ziele, Regeneration und Heilung für alle.',
    why: 'Gleiche Bühne wie Naturzorn (T1) — der Weltbaumzorn zeigt keinen Baum.',
  },

  /* ---------------------------------------------------------- Berserker */
  basic_berserker_3: {
    title: 'Runenspalter',
    visual: 'Eine breite Klingenbahn (`blade`) fährt in den Boden; der Aufprall wirft Ringe (`warcry`, schwach) und lässt einen Riss (`fissure`, klein).',
    mechanic: 'Zwei Treffer, Chance auf Brand. Unverändert schnell.',
    why: 'Form `runes` ist die Aura-Optik von Eiserner Bund und Aegis; der Grundangriff braucht eine Schneide.',
  },
  b3_skullsplitter: {
    title: 'Schädelsplitter',
    visual: 'Ein Hieb von oben (`fallblade`, Axt) und der Boden bricht sternförmig auf (`fissure`, kurz und breit).',
    mechanic: 'Front, Betäubung, Rüstungsbruch. Der Bruch trifft das zweite Ziel mit halber Kraft.',
    why: 'Form `quake` ist identisch mit Hinrichtung (T2) — derselbe Bebenkreis, nur orange.',
  },
  b3_bloodwhirl: {
    title: 'Blutwirbel',
    visual: 'Der Berserker dreht sich, Blutbögen ziehen einen Ring (`bloodring`), Tropfen bleiben in der Luft hängen und fallen dann.',
    mechanic: 'Alle Gegner, Blutung, eigener Angriffsbuff. Die Blutung stapelt auf dem ersten Ziel.',
    why: 'Form `blood` ist ein einzelner Spritzer; der Wirbel braucht einen ganzen Kreis.',
  },
  b3_laststand: {
    title: 'Blutopfer',
    visual: 'Er schneidet sich den Arm (`wire`, rot), das Blut entzündet sich (`warcry`), die Wunde schließt sich sichtbar.',
    mechanic: 'Selbstheilung, Frontschaden, Blutung, Reinigung. Kostet ihn kurz Leben, heilt ihn dann stärker.',
    why: 'Form `nova` ist ein Ring um den Wirker; das Opfer braucht eine Wunde, keinen Ring.',
  },
  ult_berserker_3: {
    title: 'Blutring',
    visual: 'Eigene Bühne: Ein Blutring schließt sich um ihn und die Front, alles andere wird dunkel, ein einziger Hieb, dann bricht der Ring und Blut fontänenartig nach oben. Drei Phasen.',
    mechanic: 'Hinrichtung an der Front, Selbstheilung, Angriffsbuff. Der Ring bleibt als Duellmarkierung.',
    why: 'Ultimaten nutzen die Klassenbühne; Blutorkan und Blutduell sind dieselbe Figur.',
  },
  basic_berserker_4: {
    title: 'Höllenaxt',
    visual: 'Zwei Axthiebe, die Feuernähte in der Luft hinterlassen (`fissure`, brennend), die kurz nachglühen.',
    mechanic: 'Zwei Treffer, Chance auf Brand. Die Naht markiert das Ziel für die Pforte.',
    why: 'Form `quake` teilt sich mit Schädelsplitter und Auslöschung — der Grundangriff darf nicht beben.',
  },
  b4_hellgate: {
    title: 'Höllenpforte',
    visual: 'Eine Pforte öffnet sich im Boden (`rift` + `fissure`), Ketten fahren heraus (`bonechain`, glühend), Flammen schlagen in einer Reihe hoch.',
    mechanic: 'Alle Gegner, Brand, Rüstungsbruch. Die Pforte zieht die Front ein Stück nach vorn (nur Darstellung).',
    why: 'Form `gate` ist ein Portal ohne Herkunft; die Pforte braucht Ketten und Boden.',
  },
  b4_annihilate: {
    title: 'Auslöschung',
    visual: 'Eine einzelne Axt verlässt seine Hand (`fallblade`, drehend), zerspringt in drei Schattenäxte, jede schlägt in eine andere Reihe.',
    mechanic: 'Hinrichtung an der Front, Blutung, Selbstheilung. Die zweite und dritte Axt treffen zufällige Ziele.',
    why: 'Form `quake` ist bereits der T4-Grundangriff; die Auslöschung braucht einen Wurf, kein Beben.',
  },
  b4_rampage: {
    title: 'Amoklauf',
    visual: 'Neun Hiebe in einem Blur, dazwischen Nachbilder (`afterimage`), die sich erst am Ende auflösen. Die Kamera zittert leicht.',
    mechanic: 'Drei Ziele, drei Treffer, Selbstheilung. Jeder dritte Treffer trifft ein weiteres Ziel.',
    why: 'Form `blades` ist die Klingenwand des Kriegers; der Amoklauf braucht Geschwindigkeit, keine Klingen.',
  },
  b4_demonform: {
    title: 'Dämonenpakt',
    visual: 'Die Hörner entzünden sich, hinter ihm steht eine Dämonensilhouette auf (`crown`, dunkel), der Boden unter ihm glüht (`warcry`).',
    mechanic: 'Angriff und Tempo für sich, Brand auf alle, Selbstheilung. Die Silhouette bleibt für die Dauer sichtbar.',
    why: 'Form `void` ist die weiche Leere; der Pakt muss man ihn sehen, nicht nur fühlen.',
  },
  ult_berserker_4: {
    title: 'Dämonensturz',
    visual: 'Eigene Bühne: Der Boden bricht auf, eine Höllenpforte reißt, ein Dämonenarm greift heraus, Feuer fällt in Strömen, eine Dämonenhaut legt sich um ihn. Vier Phasen, 1,9 s.',
    mechanic: 'Zweifacher Flächenbrand, Frontbetäubung, Selbstschild, Angriffsbuff. Der stärkste Einzelmoment des Berserkers.',
    why: 'Gleiche Bühne wie Kriegsbrüllen (T2) — der Höllensturz zeigt keine Hölle.',
  },

  /* ------------------------------------------------------------ Paladin */
  basic_paladin_3: {
    title: 'Morgenhammer',
    visual: 'Ein Hammerschlag mit kurzem Sonnenblitz (`warcry`, klein), der Boden unter dem Ziel helle aufleuchtet.',
    mechanic: 'Ein Treffer, Chance auf Marke. Unverändert langsam und schwer.',
    why: 'Form `holy` ist die Grundform des Paladins und der Heilerin; der Wächter braucht eine eigene Note.',
  },
  p3_sunwall: {
    title: 'Sonnenbann',
    visual: 'Eine Wand aus Lichtsäulen schiebt sich nach vorn (`lightwall`), bricht an der Front und blendet nach oben aus.',
    mechanic: 'Front, Betäubung, Gruppenschild, Reinigung. Die Wand bleibt kurz als Barriere stehen.',
    why: 'Form `sun` teilen sich Morgengarde und Seraphs Zorn — dieselbe Scheibe in drei Fähigkeiten.',
  },
  p3_verdict: {
    title: 'Morgenurteil',
    visual: 'Über dem Feld öffnet sich ein Morgenhorizont (`dawn`), ein breiter Strahl fegt über alle Reihen und lässt Marken zurück.',
    mechanic: 'Alle Gegner, Marke, Frontbetäubung. Der Strahl trifft die Front zuerst und läuft nach hinten durch.',
    why: 'Form `pillar` ist die Lichtsäule; das Urteil ist ein Feger, keine Säule.',
  },
  p3_lance: {
    title: 'Morgenlanze',
    visual: 'Ein Morgenhorizont (`dawn`) öffnet sich über der Hand; die Lanze fährt als dünner Strahl (`beam`) daraus hervor, zieht Lichtbänder nach und heilt im Vorbeiflug den schwächsten Verbündeten.',
    mechanic: 'Hinterlinie, Betäubung, Heilung am schwächsten Verbündeten, Reinigung. Die Lanze heilt nur, wenn sie trifft.',
    why: 'Form `beam` ist bereits der T4-Grundangriff — der Wurf braucht einen eigenen Flug.',
  },
  ult_paladin_3: {
    title: 'Morgenbollwerk',
    visual: 'Eigene Bühne: Ein riesiger Sonnenschild fährt aus dem Boden, Morgenlicht bricht darüber, die Front wird geblendet, die Gruppe steht in einer Kuppel. Drei Phasen.',
    mechanic: 'Gruppenschild, Reinigung, Frontbetäubung. Der Schild bleibt als Kuppel stehen.',
    why: 'Ultimaten nutzen die Klassenbühne; Heilige Aura und Morgenschild sind dieselbe Figur.',
  },
  basic_paladin_4: {
    title: 'Seraphlanze',
    visual: 'Eine Krone (`crown`, klein) sinkt über die Hand und schleudert den Speer als Strahl (`beam`, schmal), der beim Einschlag nachleuchtet.',
    mechanic: 'Ein Treffer, Marke. Unverändert schwer.',
    why: 'Form `beam` teilt sich mit Morgenlanze — der Seraph braucht eine eigene Grundform.',
  },
  p4_radiant: {
    title: 'Strahlendes Gericht',
    visual: 'Ein Halo öffnet sich über dem Feld (`crown`), aus ihm brechen Strahlen (`dawnsweep`), die alle Reihen treffen und den Boden aufglühen lassen.',
    mechanic: 'Alle Gegner, Brand, Gruppenheilung. Die Strahlen treffen versetzt, nicht gleichzeitig.',
    why: 'Form `holy` ist die Grundform; das Gericht braucht einen Himmel, keine Aura.',
  },
  p4_condemn: {
    title: 'Verdammnis',
    visual: 'Ein Richtschwert fällt vom Himmel (`fallblade`, groß), Ketten folgen ihm (`bonechain`, golden), der Einschlag nagelt das Ziel fest.',
    mechanic: 'Hinrichtung am schwächsten Ziel, Betäubung, Rüstungsbruch. Die Ketten halten das Ziel kurz.',
    why: 'Form `pillar` teilt sich mit Verdammnis — dieselbe Säule.',
  },
  p4_aegis: {
    title: 'Morgengarde',
    visual: 'Schilde fahren zu einer Phalanx zusammen (`dome` + `banner`), dahinter öffnet sich eine Lanze die Hinterlinie.',
    mechanic: 'Gruppenheilung, Haltung, Hinterlinienschaden, Selbstschild. Die Phalanx bleibt als Wand stehen.',
    why: 'Form `sun` teilen sich Sonnenbann und Seraphs Zorn — die Garde ist eine Formation, keine Scheibe.',
  },
  p4_seraph: {
    title: 'Seraphs Zorn',
    visual: 'Sechs Flügel entfalten sich (`crown`), die Federn werden zu Klingen (`blades`), die nach vorn stieben.',
    mechanic: 'Alle Gegner, Betäubung, Angriff für sich, Gruppenschild. Die Federn treffen in zwei Wellen.',
    why: 'Form `sun` teilen sich Sonnenbann und Morgengarde; der Zorn des Seraphs braucht Flügel, keine Sonne.',
  },
  ult_paladin_4: {
    title: 'Siebenurteil',
    visual: 'Eigene Bühne: Der Seraph steigt auf, sechs Flügel, ein Halo, sieben Schwerter fallen in einer Reihe, das letzte bleibt im Boden stehen. Vier Phasen, 1,9 s.',
    mechanic: 'Zwei Treffer auf drei Ziele, Hinrichtung am schwächsten, Brand auf alle, Gruppenheilung.',
    why: 'Gleiche Bühne wie Sternenfall (T1) — der Seraph sieht aus wie ein Magier.',
  },

  /* ------------------------------------------------------------- Heiler */
  basic_healer_3: {
    title: 'Sonnenstrahl',
    visual: 'Eine kleine Sonnenscheibe kondensiert (`sundisc`, klein) und feuert einen gebündelten Strahl, dem eine Lichtfeder nachsinkt (`mercy`, sehr klein).',
    mechanic: 'Ein Treffer, Chance auf Marke. Unverändert sanft.',
    why: 'Form `sun` teilen sich Quellsegen, Morgenröte und Halo des Lichts — der Grundangriff darf nicht dieselbe Scheibe zeigen.',
  },
  h3_wellspring: {
    title: 'Quellsegen',
    visual: 'Eine Quelle bricht unter der Gruppe auf (`spring`), Lichtwasser läuft nach außen (`dawn`, klein), die Ränder heilen sichtbar.',
    mechanic: 'Gruppenheilung, Reinigung, Schwächung auf alle Gegner, kleiner Flächenschaden. Die Quelle bleibt als Fläche stehen.',
    why: 'Form `sun` teilen sich Sonnenstrahl, Quellsegen, Morgenröte und Halo des Lichts — dieselbe Sonne in fünf Fähigkeiten.',
  },
  h3_sunburst: {
    title: 'Sonnenstrafe',
    visual: 'Eine Sonnenscheibe (`sundisc`) zieht einen Strahl über das Feld, der Boden darunter reißt auf und glüht nach (`fissure`, klein).',
    mechanic: 'Alle Gegner, Schwächung, Gruppenheilung. Der Strahl wandert von hinten nach vorn.',
    why: 'Form `pillar` ist die stehende Lichtsäule; die Strafe ist ein Feger.',
  },
  h3_lifeline: {
    title: 'Lebensband',
    visual: 'Ein goldenes Band (`wire`) verbindet Heilerin und Verbündeten, heilt ihn, dann schnellt es als Peitsche zum Gegner.',
    mechanic: 'Heilung am schwächsten Verbündeten, Schild, Reinigung, Schaden und Schwächung am schwächsten Gegner.',
    why: 'Form `beam` ist bereits die Morgenlanze des Paladins und der eigene Grundangriff — das Band ist eine Verbindung, kein Strahl.',
  },
  ult_healer_3: {
    title: 'Lebensquell',
    visual: 'Eigene Bühne: Ein Fluss aus Licht fließt durch die Gruppe, Wunden schließen sich, der Fluss läuft weiter zu den Gegnern und lässt sie verdorren. Drei Phasen.',
    mechanic: 'Gruppenheilung, Reinigung, Flächenschaden, Schwächung. Der Fluss bleibt als Linie auf dem Feld.',
    why: 'Ultimaten nutzen die Klassenbühne; Morgenlicht und Lebensstrom sind dieselbe Figur.',
  },
  basic_healer_4: {
    title: 'Lichtlanze',
    visual: 'Eine Krone (`crown`, sehr klein) sammelt Licht über der Hand und schießt es als Lanze (`beam`, schmal); beim Treffer blüht ein Halo auf.',
    mechanic: 'Ein Treffer, Marke. Jede Fähigkeit heilt die Gruppe zusätzlich (Passive bleibt).',
    why: 'Form `sun` teilen sich Sonnenstrahl, Quellsegen, Morgenröte und Halo des Lichts — die Avatarin braucht eine eigene Grundform.',
  },
  h4_dawnbreak: {
    title: 'Morgenröte',
    visual: 'Hinter der Gruppe geht ein Morgenhorizont auf (`dawn`), Strahlen laufen über das Feld und treffen die Hinterlinie, während die Gruppe aufblüht.',
    mechanic: 'Hinterlinienschaden, Brand, Gruppenheilung. Die Strahlen treffen die Hinterlinie zuerst.',
    why: 'Form `sun` teilen sich Sonnenstrahl, Quellsegen, Lichtlanze und Halo des Lichts — die Morgenröte zeigt keinen Sonnenball.',
  },
  h4_mercy: {
    title: 'Gnadenwunder',
    visual: 'Eine einzelne Feder sinkt langsam (`mercy`), kreist über dem schwächsten Verbündeten und legt sich auf ihn; der Rest der Gruppe bekommt einen Schimmer.',
    mechanic: 'Starke Heilung am schwächsten Verbündeten, Gruppenschild, Reinigung, Eile. Kein Schaden.',
    why: 'Form `bloom` ist die Heilblüte der T1/T2-Fähigkeiten — das Wunder ist eine Feder, keine Blüte.',
  },
  h4_halo: {
    title: 'Halo des Lichts',
    visual: 'Ein Halo kreist um die Gruppe (`halo`), schlägt Funkenbögen zu den Gegnern und legt sich als Ring auf den Boden.',
    mechanic: 'Gruppenheilung, Schild, Regeneration, Flächenschaden. Der Halo bleibt für die Dauer sichtbar.',
    why: 'Form `sun` teilen sich Sonnenstrahl, Quellsegen, Lichtlanze und Morgenröte; der Halo ist ein Ring, keine Scheibe.',
  },
  h4_judgment: {
    title: 'Sonnenurteil',
    visual: 'Über dem Feld öffnet sich ein Morgenhorizont (`dawn`, klein), aus dem Lichtfäden in eine Sonnenscheibe (`sundisc`) laufen; die Scheibe feuert einen gebündelten Strahl auf alle Reihen.',
    mechanic: 'Alle Gegner, Marke, Reinigung. Der Strahl markiert zuerst, heilt dann.',
    why: 'Form `pillar` teilt sich mit Sonnenstrafe — dieselbe Säule.',
  },
  ult_healer_4: {
    title: 'Lichtkrone',
    visual: 'Eigene Bühne: Die Avatarin steigt in einer Lichtsäule auf, Flügel aus Licht, die Krone öffnet sich, das Feld wird golden, Gegner verbrennen, die Gruppe wird vollständig geheilt. Vier Phasen, 2,0 s.',
    mechanic: 'Starke Gruppenheilung, Schild, Flächenschaden, Betäubung. Der stärkste Einzelmoment der Heilerin.',
    why: 'Gleiche Bühne wie Morgenlicht (T1) — das Ewige Licht sieht aus wie eine T1-Fähigkeit.',
  },

  /* ---------------------------------------------------------- Beschwörer */
  basic_summoner_3: {
    title: 'Seelenfessel',
    visual: 'Eine kleine Knochenkette (`bonechain`, kurz) schnellt aus dem Stab; ein Spannfaden zieht sich um das Ziel (`wire`, dünn).',
    mechanic: 'Ein Treffer, Chance auf Gift. Unverändert langsam.',
    why: 'Form `clones` ist die große Spiegelbild-Optik; der Grundangriff braucht eine Kette.',
  },
  s3_gravebind: {
    title: 'Grabesband',
    visual: 'Drei Knochenketten schießen aus dem Boden (`bonechain`), Seelenlicht läuft an ihnen entlang (`souls`, dünn), dann ziehen sie sich straff und halten die Ziele fest.',
    mechanic: 'Drei Ziele, Gift, Verlangsamung. Die Ketten halten das erste Ziel kurz fest.',
    why: 'Form `clones` ist identisch mit dem T3-Grundangriff — dieselben Silhouetten.',
  },
  s3_soulconduit: {
    title: 'Seelenkanal',
    visual: 'Ein Strom aus Seelenlicht (`soulstream`) fließt vom Ziel zum Beschwörer, die Seelen bleiben kurz um ihn kreisen.',
    mechanic: 'Schwächstes Ziel, Verhexung, Selbstheilung. Der Kanal heilt ihn um den verursachten Schaden.',
    why: 'Form `beam` ist bereits an die Seuchenlanze vergeben — der Kanal ist ein Fluss, kein Strahl.',
  },
  s3_ossuary: {
    title: 'Ossarium',
    visual: 'Eine Wand aus Knochen baut sich vor der Gruppe auf (`bonewall`), Schädel leuchten auf, die Wand schließt sich zu einer Kuppel.',
    mechanic: 'Gruppenschild, Haltung, Reinigung. Die Wand bleibt als Schauplatz stehen.',
    why: 'Form `gate` ist das Portal der T4-Fähigkeit; das Ossarium ist eine Wand, kein Tor.',
  },
  ult_summoner_3: {
    title: 'Doppelgruft',
    visual: 'Eigene Bühne: Zwei Grabtore öffnen sich, Knochenhände greifen heraus, der Koloss und der Seelenfresser steigen auf, Seelenlichter kreisen. Drei Phasen.',
    mechanic: 'Flächenschaden, Gift, zwei Beschwörungen. Die beiden Kreaturen erscheinen nacheinander.',
    why: 'Ultimaten nutzen die Klassenbühne; Seelenheer und Doppelruf sind dieselbe Figur.',
  },
  basic_summoner_4: {
    title: 'Todesflamme',
    visual: 'Eine grüne Seelenflamme (`rift`, klein) mit einem Schädel im Kern, die eine kurze Spur hinterlässt.',
    mechanic: 'Ein Treffer, Chance auf Verhexung. Unverändert.',
    why: 'Form `void` ist die weiche Leere der T3-Zauber — der König braucht eine eigene, härtere Grundform.',
  },
  s4_soulharvest: {
    title: 'Seelenernte',
    visual: 'Eine Sense aus Seelenlicht (`soulscythe`) fegt über alle Reihen, Seelen lösen sich aus den Körpern und fliegen zum Lich.',
    mechanic: 'Alle Gegner, Gift, Selbstheilung. Die Ernte heilt ihn pro getroffenem Ziel.',
    why: 'Form `souls` ist die ruhige Seelenwolke; die Ernte braucht eine Schneide.',
  },
  s4_darkritual: {
    title: 'Seelenpakt',
    visual: 'Ein Ritualkreis brennt sich in den Boden (`ritual`), drei Seelenkugeln kreisen, der Lich wächst sichtbar.',
    mechanic: 'Angriff für sich, Selbstschild, Reinigung, Verhexung auf alle. Der Kreis bleibt stehen.',
    why: 'Form `runes` ist die Krieger-Optik; der Pakt braucht einen eigenen Kreis.',
  },
  s4_plaguelance: {
    title: 'Seuchenlanze',
    visual: 'Eine Lanze aus Seuchenfeuer (`plaguelance`) durchbohrt die Hinterlinie, ein Schwarm Fliegen folgt ihr.',
    mechanic: 'Hinterlinie, Verhexung, Gift. Die Seuche springt auf ein zweites Ziel über.',
    why: 'Form `beam` ist bereits der Seelenkanal — die Lanze braucht einen eigenen Flug mit eigenem Kielwasser.',
  },
  s4_legiongate: {
    title: 'Seelenriss',
    visual: 'Ein vertikaler Riss (`rift`) öffnet sich, Hände greifen heraus (`bonechain`), Seelenlichter strömen nach innen.',
    mechanic: 'Hinterlinie, Marke auf alle, Selbstschild. Der Riss zieht die Hinterlinie zusammen.',
    why: 'Form `gate` ist bereits das Ossarium; der Riss ist ein Schnitt, kein Tor.',
  },
  ult_summoner_4: {
    title: 'Höllenthron',
    visual: 'Eigene Bühne: Ein Thron aus Schädeln steigt, eine Höllenpforte reißt auf, der Höllentyrann tritt heraus, Seelenfeuer läuft über das Feld. Vier Phasen, 2,0 s.',
    mechanic: 'Flächenschaden, Gift, Gruppenschild, Beschwörung des Tyrannen. Der Thron bleibt als Bühne.',
    why: 'Gleiche Bühne wie Knochenhorde (T2) — der Thron zeigt keinen Thron.',
  },
};

/** Abnahmekriterien für den Neuaufbau. */
export const CRITERIA: { title: string; text: string }[] = [
  {
    title: 'Keine Form aus T1/T2 als Hauptform',
    text: 'Jede Fähigkeit der Stufen 3 und 4 nutzt eine Hauptform, die in derselben Klasse in T1/T2 nicht vorkommt. Prüfbar über einen Test auf `VFX_SPECS`.',
  },
  {
    title: 'Keine Signatur doppelt im hohen Kit',
    text: 'Innerhalb einer Klasse teilen sich T3 und T4 keine Kombination aus Hauptform und zweiter Lage. Jede Fähigkeit hat eine eigene Signatur aus Hauptform, Lagen und Farbpaar.',
  },
  {
    title: 'Jede Ultimate hat eine eigene Bühne',
    text: '16 eigene Bühnenfunktionen statt einer Klassenbühne. Der Renderer schaltet über die Fähigkeits-ID, nicht über die Klasse; jede Bühne hat drei bis vier Phasen.',
  },
  {
    title: 'Bildähnlichkeit unter der T1/T2-Baseline',
    text: 'Der Vergleich der gerenderten Clips (Effektmaske, Farbhistogramm, Zeitverlauf) muss für jedes T3/T4-Paar unter dem 95. Perzentil der T1/T2-Paare derselben Klasse bleiben.',
  },
  {
    title: 'Mechanik ohne Rollenkopie',
    text: 'Keine zwei Fähigkeiten einer Klasse teilen Reichweite und Zweck. Neue Regeln `detonate` (Marken verbrauchen) und `bonusVs` (Bonus gegen markierte Ziele) schaffen Aufbau-und-Auslöser-Ketten.',
  },
  {
    title: 'Kampf-Engine nur additiv erweitert',
    text: 'Alle Effekte laufen über die bestehende Engine. `bonusVs` ist ein zusätzlicher Multiplikator, der nur bei gesetztem Feld greift; bestehende Effekte und T1/T2 bleiben unverändert. Dafür gibt es einen eigenen Combat-Test.',
  },
];

/** Ablauf in Etappen. */
export const PHASES: { step: string; title: string; text: string; risk: string }[] = [
  {
    step: '01',
    title: 'Fundament',
    text: 'Typen erweitern (`layers`, `at`, `delay`, `stage`, `detonate`, `bonusVs`), die neue Bildbibliothek im Renderer, Test für eindeutige Signaturen.',
    risk: 'Niedrig. Bestehende Fähigkeiten bleiben unverändert, neue Felder sind optional.',
  },
  {
    step: '02',
    title: 'Eine Klasse als Probe',
    text: 'Krieger komplett neu (T3/T4, Grundangriffe, zwei Ultimaten), inklusive Sheet und Vergleich. Damit ist die Qualitätslatte sichtbar, bevor 88 Clips entstehen.',
    risk: 'Mittel. Hier entscheidet sich, ob die Bildsprache trägt.',
  },
  {
    step: '03',
    title: 'Die übrigen sieben Klassen',
    text: 'Je Klasse Daten, Bilder, Bühnen und Tests; nach jeder Klasse ein Sheet-Lauf und ein Ähnlichkeitscheck.',
    risk: 'Mittel. Hauptaufwand liegt im Renderer und in der Abstimmung der Paletten.',
  },
  {
    step: '04',
    title: 'Abnahme',
    text: 'Alle 144 Clips neu rendern, Ähnlichkeitsbudget prüfen, Ultimaten im Spiel ansehen, Balance-Smoke-Test, Sheet und ZIP neu bauen.',
    risk: 'Niedrig, aber zeitintensiv (Rendern ca. 1 Minute pro vollem Lauf).',
  },
];

export const OPEN_QUESTIONS: string[] = [
  'Sollen die Arbeitstitel so bleiben oder stärker an die bestehende Namenssprache angelehnt werden?',
  'Soll T3 weiterhin drei und T4 vier Fähigkeiten haben, oder dürfen es je vier sein?',
  'Ist die längere Ultimate-Inszenierung (1,8–2,0 s statt 1,3 s) im Kampftempo okay, oder soll sie übersprungen werden können?',
];
