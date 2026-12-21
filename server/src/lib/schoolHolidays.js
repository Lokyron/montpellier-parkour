/**
 * Calendrier officiel des vacances scolaires françaises (Zones A, B, C)
 * pour les années scolaires 2025-2026, 2026-2027 et 2027-2028.
 * `start` = premier jour de vacances (samedi, inclus)
 * `end` = jour de reprise des cours (lundi matin, exclu : date >= start && date < end)
 */

export const SCHOOL_HOLIDAY_ZONES = {
  A: {
    label: 'Zone A (Besançon, Bordeaux, Clermont, Dijon, Grenoble, Limoges, Lyon, Poitiers)',
    periods: [
      // 2025-2026
      { label: 'Toussaint 2025', start: '2025-10-18', end: '2025-11-03' },
      { label: 'Noël 2025', start: '2025-12-20', end: '2026-01-05' },
      { label: 'Hiver 2026', start: '2026-02-07', end: '2026-02-23' },
      { label: 'Printemps 2026', start: '2026-04-18', end: '2026-05-04' },
      { label: 'Été 2026', start: '2026-07-04', end: '2026-09-01' },
      // 2026-2027
      { label: 'Toussaint 2026', start: '2026-10-17', end: '2026-11-02' },
      { label: 'Noël 2026', start: '2026-12-19', end: '2027-01-04' },
      { label: 'Hiver 2027', start: '2027-02-13', end: '2027-03-01' },
      { label: 'Printemps 2027', start: '2027-04-10', end: '2027-04-26' },
      { label: 'Été 2027', start: '2027-07-03', end: '2027-09-02' },
      // 2027-2028
      { label: 'Toussaint 2027', start: '2027-10-23', end: '2027-11-08' },
      { label: 'Noël 2027', start: '2027-12-18', end: '2028-01-03' },
      { label: 'Hiver 2028', start: '2028-02-19', end: '2028-03-06' },
      { label: 'Printemps 2028', start: '2028-04-22', end: '2028-05-09' },
      { label: 'Été 2028', start: '2028-07-04', end: '2028-09-01' },
    ],
  },
  B: {
    label: 'Zone B (Aix-Marseille, Amiens, Lille, Nancy-Metz, Nantes, Nice, Normandie, Orléans-Tours, Reims, Rennes, Strasbourg)',
    periods: [
      // 2025-2026
      { label: 'Toussaint 2025', start: '2025-10-18', end: '2025-11-03' },
      { label: 'Noël 2025', start: '2025-12-20', end: '2026-01-05' },
      { label: 'Hiver 2026', start: '2026-02-14', end: '2026-03-02' },
      { label: 'Printemps 2026', start: '2026-04-11', end: '2026-04-27' },
      { label: 'Été 2026', start: '2026-07-04', end: '2026-09-01' },
      // 2026-2027
      { label: 'Toussaint 2026', start: '2026-10-17', end: '2026-11-02' },
      { label: 'Noël 2026', start: '2026-12-19', end: '2027-01-04' },
      { label: 'Hiver 2027', start: '2027-02-20', end: '2027-03-08' },
      { label: 'Printemps 2027', start: '2027-04-17', end: '2027-05-03' },
      { label: 'Été 2027', start: '2027-07-03', end: '2027-09-02' },
      // 2027-2028
      { label: 'Toussaint 2027', start: '2027-10-23', end: '2027-11-08' },
      { label: 'Noël 2027', start: '2027-12-18', end: '2028-01-03' },
      { label: 'Hiver 2028', start: '2028-02-05', end: '2028-02-21' },
      { label: 'Printemps 2028', start: '2028-04-08', end: '2028-04-24' },
      { label: 'Été 2028', start: '2028-07-04', end: '2028-09-01' },
    ],
  },
  C: {
    label: 'Zone C (Montpellier, Toulouse, Paris, Créteil, Versailles)',
    periods: [
      // 2025-2026
      { label: 'Toussaint 2025', start: '2025-10-18', end: '2025-11-03' },
      { label: 'Noël 2025', start: '2025-12-20', end: '2026-01-05' },
      { label: 'Hiver 2026', start: '2026-02-21', end: '2026-03-09' },
      { label: 'Printemps 2026', start: '2026-04-25', end: '2026-05-11' },
      { label: 'Été 2026', start: '2026-07-04', end: '2026-09-01' },
      // 2026-2027
      { label: 'Toussaint 2026', start: '2026-10-17', end: '2026-11-02' },
      { label: 'Noël 2026', start: '2026-12-19', end: '2027-01-04' },
      { label: 'Hiver 2027', start: '2027-02-06', end: '2027-02-22' },
      { label: 'Printemps 2027', start: '2027-04-03', end: '2027-04-19' },
      { label: 'Été 2027', start: '2027-07-03', end: '2027-09-02' },
      // 2027-2028
      { label: 'Toussaint 2027', start: '2027-10-23', end: '2027-11-08' },
      { label: 'Noël 2027', start: '2027-12-18', end: '2028-01-03' },
      { label: 'Hiver 2028', start: '2028-02-12', end: '2028-02-28' },
      { label: 'Printemps 2028', start: '2028-04-15', end: '2028-05-02' },
      { label: 'Été 2028', start: '2028-07-04', end: '2028-09-01' },
    ],
  },
};

export function isSchoolHoliday(dateIso, zone) {
  const z = SCHOOL_HOLIDAY_ZONES[zone];
  if (!z || !dateIso) return null;
  const d = String(dateIso).slice(0, 10);
  return z.periods.find((p) => d >= p.start && d < p.end) || null;
}

export function generateRecurringDates({
  startDate,
  frequency = 'weekly',
  recurrenceUntil = '',
  recurrenceCount = 10,
  skipHolidays = false,
  holidayZone = 'C',
}) {
  const stepDays = frequency === 'biweekly' ? 14 : 7;
  const maxSessions = Math.min(52, Math.max(1, Number(recurrenceCount || 10)));
  const addDaysIso = (isoStr, daysToAdd) => {
    const [y, m, d] = isoStr.split('-').map(Number);
    const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
    dt.setUTCDate(dt.getUTCDate() + daysToAdd);
    return dt.toISOString().slice(0, 10);
  };

  const dates = [];
  const skipped = [];
  let cursor = startDate;
  let safety = 0;

  if (recurrenceUntil && recurrenceUntil >= startDate) {
    while (cursor <= recurrenceUntil && dates.length < 52 && safety < 200) {
      safety += 1;
      const hol = skipHolidays ? isSchoolHoliday(cursor, holidayZone) : null;
      if (hol) {
        skipped.push({ date: cursor, label: hol.label });
      } else {
        dates.push(cursor);
      }
      cursor = addDaysIso(cursor, stepDays);
    }
  } else {
    while (dates.length < maxSessions && safety < 200) {
      safety += 1;
      const hol = skipHolidays ? isSchoolHoliday(cursor, holidayZone) : null;
      if (hol && dates.length > 0) {
        skipped.push({ date: cursor, label: hol.label });
      } else if (hol && dates.length === 0) {
        // Even if the very first selected date is in holiday, skip it if requested unless none left
        skipped.push({ date: cursor, label: hol.label });
      } else {
        dates.push(cursor);
      }
      cursor = addDaysIso(cursor, stepDays);
    }
  }

  if (dates.length === 0) {
    dates.push(startDate);
  }

  return { dates, skipped };
}
