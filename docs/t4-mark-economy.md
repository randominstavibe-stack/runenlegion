# T4-Markenökonomie: Rollen- und Timing-Matrix

Stand: Dezember 2026. Die Matrix wird aus den echten Kit-Daten abgeleitet
(`CLASSES` + `ABILITIES`); die Rollenanzeige im Team-Builder nutzt dieselbe
Quelle (`src/game/data/markRoles.ts`).

## Entscheidung in einem Satz

Marken bleiben ein **Setup→Payoff-Fenster**, aber kein Kit muss auf eine
fremde Teamquelle warten: Magier und Paladin markieren ihr eigenes Payoff-Ziel
vor dem Treffer; alle anderen T4-Kits behalten ihre sichtbare Quelle
(Grundangriff oder Fähigkeit). Der Team-Builder zeigt die Rolle jedes Kits.

## Matrix

Legende: **Setup** = legt Marken; **Payoff** = liest oder verbraucht Marken;
**Reihenfolge** = innerhalb der Fähigkeit; Dauer = Markendauer.

| Klasse (T4) | Setup | Payoff | Defense | Utility | Reihenfolge | Dauer / CD | Rolle |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Krieger | Grundangriff 22 % / 5 s; `w4_sunfall` alle Gegner 4 s; `w4_judgment` Hinterlinie 5 s | `w4_judgment` +50 % gegen Marke | `w4_aegis` Schild + Reinigung; `w4_champion` Schild | Stun 1,2 s, Haste, Reinigung | `w4_judgment`: Schaden → Stun → Marke; `w4_sunfall`: Schaden → Brand → Marke | 4–5 s / 12–13 s | Setup + Payoff |
| Magier | Grundangriff 20 % / 5 s; **`m4_blackhole` markiert das Ziel zusätzlich vor dem Treffer, 6 s** | `m4_blackhole` +40 % gegen Marke, Detonate 10 %/Stapel, Execute +70 % unter 42 % | `m4_astral` Schild; `m4_supernova` Stun | Stun 0,9 s, Atk-Buff, Haste, Reinigung, Brand | `m4_blackhole`: **Marke → Schaden** → Slow | 5–6 s / 14 s | Setup + Payoff |
| Assassine | `a4_execution` 6 s; `a4_crown` alle Gegner 6 s; Grundangriff Blutung | `a4_execution` +45 % gegen Marke, Execute +70 % unter 40 % | `a4_void` Lifesteal 35 % je Ziel | Blutung, Hinterlinien-Schaden, Atk-/Tempo-Buff | `a4_execution`/`a4_crown`: Schaden → Marke | 6 s / 8–15 s | Setup + Payoff |
| Waldläufer | Grundangriff 20 % / 5 s; `r4_sunarrow` 6 s | `r4_sunarrow` +45 % gegen Marke, Execute +60 % unter 35 % | `r4_worldtree` Heilung/Regen/Fortify; `r4_primal` Slow | Reinigung, Blutung, Tempo-Buff | `r4_sunarrow`: Schaden → Marke | 5–6 s / 11–15 s | Setup + Payoff |
| Berserker | keine Markenquelle (Blutung ist die eigene Achse) | `b4_annihilate` +40 % gegen Blutung, Execute +70 % unter 35 % | `b4_annihilate`/`b4_rampage` Selbstheilung; `b4_demonform` Buffs | Brand, Sunder, Tempo | `b4_annihilate`: Schaden → Blutung | Blutung 8 s / 12 s | keine Markenrolle |
| Paladin | Grundangriff 30 % / 6 s; **`p4_condemn` markiert das Ziel zusätzlich vor dem Treffer, 6 s** | `p4_condemn` Detonate 12 %/Stapel, Execute +65 % unter 35 % | `p4_aegis` Heilung/Fortify/Schild; `p4_seraph` Schild | Stun 1,2 s / 0,7 s, Sunder, Heilung | `p4_condemn`: **Marke → Schaden** → Stun → Sunder | 6 s / 12 s | Setup + Payoff |
| Heilerin | Grundangriff 20 % / 5 s; `h4_judgment` alle Gegner 6 s | keiner | `h4_mercy` Heilung/Schild/Reinigung; `h4_halo` Heilung/Schild/Regen | Haste, Reinigung, Brand | `h4_judgment`: Schaden → Marke | 6 s / 14 s | Setup |
| Beschwörer | `s4_legiongate` alle Gegner 6 s | keiner | `s4_darkritual` Schild/Reinigung; `s4_legiongate` Schild | Hex, Gift, Kette | `s4_legiongate`: Schaden → Marke | 6 s / 16 s | Setup |

## Was die Matrix entscheidet

- **Eigene Payoffs zünden zuverlässig.** `m4_blackhole` und `p4_condemn`
  setzen ihre Marke jetzt als ersten Effekt. Damit liest der eigene Treffer
  mindestens einen Stapel, statt auf eine 14-s-Teamquelle zu warten. Der
  Magier hat zusätzlich die 20-%-Marke seines Grundangriffs, der Paladin
  eine auf 30 % / 6 s erhöhte. Die Teamquelle bleibt für zusätzliche Stapel
  und für die Payoffs anderer Klassen wertvoll.
- **Setup nach dem Schaden ist eine bewusste Team-Rolle.** `w4_judgment`,
  `a4_execution`, `r4_sunarrow` und `h4_judgment` markieren erst nach ihrem
  eigenen Schaden. Sie bereiten den nächsten Cast oder einen Verbündeten vor;
  das ist jetzt in der Matrix sichtbar und kein undefinierter Sonderfall.
- **Bleed folgt derselben Regel.** `b4_annihilate` liest Blutung vor dem
  Treffer und legt sie danach; der eigene Bonus gilt erst im nächsten Cast
  oder für die zweite Axt.
- **Grundangriffe sind die Aufrechterhaltung.** Die 5–6-s-Marke bei 20–30 %
  Chance ist die einzige Quelle, die häufiger als die 8–16-s-Fähigkeiten
  feuert. Sie ist im Grundangriffstooltip sichtbar; die Fähigkeitsmatrix zeigt
  sie als Setup. Magier und Paladin haben damit eine persistente eigene
  Quelle, die auch einen Verbündeten-Payoff vorbereiten kann.
- **Teamquellen sind Fenster, keine Dauerlösung.** `h4_judgment` (6 s / 14 s)
  und `s4_legiongate` (6 s / 16 s) können eine 14-s-Abklingzeit nicht allein
  überbrücken. Sie sind für geplante Burst-Fenster gedacht; die
  Aufrechterhaltung kommt aus dem eigenen Grundangriff oder der neuen
  Selbstmarke.

## Anzeige im Team-Builder

`markRoleFor(classId, tier)` liest Grundangriff und T4-Kit und liefert
`Setup`, `Payoff` oder `Setup + Payoff`. Der Team-Builder zeigt die Rolle unter
der Klassenrolle; die Ability-Tooltips nennen Marken-Payoff, Detonate,
Bonus-gegen-Marke und Markendauer. Damit ist dieselbe Information an drei
Stellen sichtbar, ohne eine zweite gepflegte Tabelle.

## Tests

- `src/game/tests/mark-economy.test.ts`: Reihenfolge in Magier/Paladin,
  Rollenableitung für alle acht T4-Kits, echte Blackhole-Marke vor dem
  Detonate-Treffer.
- `src/game/tests/t4-balance.test.ts`: 8-Klassen-T3/T4-Bossmatrix und
  Marken-Burst am Deckel.
- `src/game/tests/combat-invariants.test.ts`: Markendeckel, Verbrauch und
  Multi-Hit-Kanten.
