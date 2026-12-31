# Kampfregeln: Heilung, Lifesteal und Lebenskosten

Diese Regeln gelten in `src/game/systems/combat.ts`. Heilung und Lifesteal sind
bewusst getrennt, damit Support- und Schadensklassen unterschiedlich skalieren.

## Normale Heilung (`kind: 'heal'`)

- Formel: `effektiver Angriff × power × (1 + healPower) × 1,1 × Heilungsrelikt`.
  `healPower` kommt aus Gegenständen, Relikten, Synergien und Passiven;
  `healingScale` aus Relikten mit `healingMult`.
- Danach wendet `heal` die Heilungsannahme des Ziels an (Verhexung halbiert).
- Trifft Verbündete und skaliert mit dem Heilungsbuild.

## `healPerTarget` ist Lifesteal

`healPerTarget` auf einem Schadenseffekt ist **bewusst Lifesteal**, kein
Heilzauber:

- Skaliert mit dem **Angriff** des Wirkers (`effectiveAtk`, inklusive
  Angriffsbuffs), nicht mit `healPower`, dem 1,1-Heilungsfaktor oder dem
  Heilungsrelikt.
- Heilt den Wirker **einmal je Ziel der Fähigkeit** (auch wenn das Ziel den
  Treffer blockt), nicht je Schadenspunkt. Deshalb ist es ein eigener Effekt
  und nicht der allgemeine `lifesteal`-Wert, der einen Anteil des tatsächlich
  ausgeteilten Schadens heilt.
- Bleibt ein Heilereignis: Die Heilungsannahme des Ziels (z. B. Verhexung)
  gilt.
- Begründung: Die einzigen Nutzer (Assassine `a4_void`, Beschwörer
  `s4_soulharvest`) sind Schadensklassen ohne Heilungsbuild. Eine Skalierung
  mit `healPower` wäre für sie toter Wert und würde die Rollen verwischen; die
  Angriffsskalierung belohnt ihren Build und entspricht der
  Lebensraub-Fantasy.
- Abgesichert durch „lässt healPerTarget mit Angriff statt mit Heilung
  skalieren“ in `src/game/tests/t3t4-neuaufbau.test.ts`.

## Lebenskosten (`cost`)

- `cost` ist ein Anteil der maximalen HP (z. B. `b3_laststand`: 12 %).
- Die Zahlung erfolgt vor den Effekten und kann den Wirker nicht töten: Er
  behält mindestens 1 HP.
- Der Engine-Log (`CombatResult.log`) nennt nur den **tatsächlich** gezahlten
  Betrag. Reicht das aktuelle Leben nicht für die volle Kostenhöhe, wird
  entsprechend weniger gezahlt; steht der Wirker bereits bei 1 HP, wird
  nichts gezahlt und keine Zahlung geloggt.
- Der Arena-„Kampfverlauf“ wird separat aus Ereignissen aufgebaut
  (`logLinesUntil`) und enthält keine Kostenzeilen.
