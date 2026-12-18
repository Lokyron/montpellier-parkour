/**
 * Compute age in full years from a YYYY-MM-DD birth date string.
 * Returns null if the input is missing or invalid.
 */
export function computeAgeFromBirthDate(birthDateStr) {
  if (!birthDateStr) return null;
  const raw = String(birthDateStr).trim();
  if (!raw) return null;

  let year;
  let month;
  let day;

  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (isoMatch) {
    year = Number(isoMatch[1]);
    month = Number(isoMatch[2]);
    day = Number(isoMatch[3]);
    const check = new Date(year, month - 1, day);
    if (
      check.getFullYear() !== year ||
      check.getMonth() !== month - 1 ||
      check.getDate() !== day
    ) {
      return null;
    }
  } else {
    const parsed = new Date(raw);
    if (Number.isNaN(parsed.getTime())) return null;
    year = parsed.getFullYear();
    month = parsed.getMonth() + 1;
    day = parsed.getDate();
  }

  const now = new Date();
  let age = now.getFullYear() - year;
  const currentMonth = now.getMonth() + 1;
  const currentDay = now.getDate();
  if (currentMonth < month || (currentMonth === month && currentDay < day)) {
    age -= 1;
  }

  return age;
}

/**
 * Validate whether a practitioner's birth date matches a course group's age category.
 * Supported categories: 'all', '10-14', '15+'.
 */
export function validateGroupAgeEligibility(birthDateStr, ageCategory) {
  const expectedCategory = String(ageCategory || 'all').trim() || 'all';
  const age = computeAgeFromBirthDate(birthDateStr);

  if (expectedCategory === 'all') {
    return { allowed: true, age, expectedCategory };
  }

  if (expectedCategory !== '10-14' && expectedCategory !== '15+') {
    return { allowed: true, age, expectedCategory };
  }

  if (age === null || age < 0) {
    return {
      allowed: false,
      age: null,
      expectedCategory,
      reason: `Date de naissance requise ou invalide pour vérifier l'éligibilité à la tranche ${expectedCategory} ans. Pour toute dérogation, veuillez contacter l'association ou un administrateur.`,
    };
  }

  if (expectedCategory === '10-14') {
    if (age >= 10 && age <= 14) {
      return { allowed: true, age, expectedCategory };
    }
    return {
      allowed: false,
      age,
      expectedCategory,
      reason: `Âge calculé (${age} ans) incompatible avec ce groupe (tranche requise : 10-14 ans). Pour demander une dérogation, veuillez contacter l'association ou un administrateur.`,
    };
  }

  // expectedCategory === '15+'
  if (age >= 15) {
    return { allowed: true, age, expectedCategory };
  }
  return {
    allowed: false,
    age,
    expectedCategory,
    reason: `Âge calculé (${age} ans) incompatible avec ce groupe (tranche requise : 15+ ans). Pour demander une dérogation, veuillez contacter l'association ou un administrateur.`,
  };
}
