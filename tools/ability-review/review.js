/* Review-Sheet: Filter für das Inventar. Keine Abhängigkeiten. */
(() => {
  const rows = Array.from(document.querySelectorAll('#inventory tbody tr'));
  const verdictChips = Array.from(document.querySelectorAll('#verdictFilter .chip'));
  const classChips = Array.from(document.querySelectorAll('#classFilter .chip'));
  let verdict = 'all';
  let cls = 'all';

  const setActive = (chips, chip) => {
    for (const c of chips) {
      const on = c === chip;
      c.classList.toggle('active', on);
      c.setAttribute('aria-pressed', String(on));
    }
  };
  for (const chip of [...verdictChips, ...classChips]) {
    chip.setAttribute('aria-pressed', String(chip.classList.contains('active')));
  }

  const apply = () => {
    for (const row of rows) {
      const showVerdict = verdict === 'all' || row.dataset.verdict === verdict;
      const showClass = cls === 'all' || row.dataset.cls === cls;
      row.hidden = !(showVerdict && showClass);
    }
  };

  for (const chip of verdictChips) {
    chip.addEventListener('click', () => {
      verdict = chip.dataset.verdict;
      setActive(verdictChips, chip);
      apply();
    });
  }
  for (const chip of classChips) {
    chip.addEventListener('click', () => {
      cls = chip.dataset.cls;
      setActive(classChips, chip);
      apply();
    });
  }
})();
