# T4-Marken-Burst am Stapeldeckel

Stand: Dezember 2026. Diese Notiz begleitet die Regressionstests in
`src/game/tests/t4-balance.test.ts` und ändert die Schadensformel nicht.

## Gemessene Multiplikatoren

Die zentrale Formel in `systems/damage.ts` multipliziert die Faktoren
nacheinander. Mit Angriff 100, Verteidigung 0, Power 1 und Varianz 0 ergibt
sich auf dem Stapeldeckel:

| Faktor | Multiplikator | Schaden |
| --- | ---: | ---: |
| Basis | 1,00× | 100 |
| 3 Marken (1. Stapel +20 %, weitere +10 %) | 1,40× | 140 |
| `bonusVs: mark` (+40 %) | 1,40× | 196 |
| `detonate: mark` (3 × 10 %) | 1,30× | 255 |
| `execute` (+70 %) | 1,70× | 433 |

Gesamt: **4,33×** (433 statt 100). Die Reihenfolge ist multiplikativ; es gibt
keinen zusätzlichen Burst-Deckel außer den 3 Markenstapeln und dem einen
Detonate pro Cast.

Eine einzelne Team-Marke, wie sie `h4_judgment` setzt, ergibt im nächsten
Payoff **1,848×** (1,2× Marke × 1,4× `bonusVs` × 1,1× Detonate). Weitere
Stapel aus dem Grundangriff des Heilers erhöhen den Wert bis auf 2,548×.
Beim Magier kommt seit der Markenökonomie die Selbstmarke von
`m4_blackhole` hinzu; die Tabelle zeigt den reinen Team-Marken-Fall.

## Entscheidung

- **Multiplikativ bleiben.** Die vier Faktoren sind getrennte Designachsen
  (Markenaufbau, Zusatzschaden gegen Marken, Verbrauch, Execute) und werden
  weiterhin als solche kommuniziert.
- **Deckel bleibt bei 3 Marken.** `StatusDef.mark.maxStacks = 3`; der
  Markenanteil ist damit auf 1,40× begrenzt.
- **Ein Detonate pro Cast.** Detonate liest die Stapel vor dem ersten Treffer
  und verbraucht sie genau einmal nach der Trefferserie. Mehrfachtreffer
  erben den Bonus nicht.
- **Kein zusätzlicher globaler Burst-Cap.** Ein solcher Cap würde die
  Transparenz der Einzelfaktoren brechen, ohne dass die Kombination derzeit
  außerhalb der Teammarken-Koordination liegt.

## Offenes Balance-Risiko

Der 4,33×-Burst braucht drei Marken, `bonusVs`, Detonate und ein Ziel unter
der Execute-Schwelle. Seit der T4-Markenökonomie setzt `m4_blackhole` seine
erste Marke selbst; der Magier kommt damit ohne Teamquelle zuverlässig auf
den 1-Stapel-Payoff, aber nicht ohne Weiteres auf den 3-Stapel-Deckel. Der
Deckel bleibt ein koordinierter Team-Payoff. Wenn sich die Selbstmarke im
Spiel als zu stark zeigt, sind die ersten Stellschrauben:

1. `bonusVs` und Detonate additiv statt multiplikativ verrechnen,
2. den Detonate-Anteil pro Stapel senken,
3. die Execute-Schwelle anheben.

Die Tests pinnen bewusst die aktuelle multiplikative Semantik; eine dieser
Änderungen muss die Tabelle und die Erwartungen in `t4-balance.test.ts`
aktualisieren.
