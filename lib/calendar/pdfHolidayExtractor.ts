import type { AcademicHoliday } from '@/types';

const DEVANAGARI_DIGITS = ['०', '१', '२', '३', '४', '५', '६', '७', '८', '९'];

export function normalizeDevanagariDigits(input: string): string {
  return input.replace(/[०-९]/g, (ch) => String(DEVANAGARI_DIGITS.indexOf(ch)));
}

/**
 * Fix visually-ordered Devanagari short-i matra (ि U+093F) appearing before a consonant cluster.
 * E.g. "िद" -> "दि", "िक्र" -> "क्रि".
 */
export function fixVisualOrderDevanagari(input: string): string {
  // Move standalone leading 'ि' after whitespace/start onto the following consonant cluster
  return input.replace(
    /(^|[\s(\["'])\u093F([\u0915-\u0939]\u093C?(?:\u094D[\u0915-\u0939]\u093C?)*)/g,
    '$1$2\u093F'
  );
}

/**
 * Detects whether extracted PDF text contains corrupted / broken Devanagari ToUnicode CMap artifacts
 * (common in Indian government circulars where ligatures map to %, S, spaces, or mis-ordered matras).
 */
export function detectGarbledDevanagari(text: string): {
  isGarbled: boolean;
  reason?: string;
} {
  // Check for legacy ASCII-mapped Hindi fonts (Kruti Dev / DevLys / Chanakya) e.g. "xq# xksfoUn t;Urh"
  const krutiDevArtifacts = text.match(/[A-Za-z][;#~`^][A-Za-z]|[a-z][#;~](?=\s|$)/g);
  if (krutiDevArtifacts && krutiDevArtifacts.length >= 3) {
    return {
      isGarbled: true,
      reason: 'Legacy ASCII-encoded Hindi font (Kruti Dev / DevLys) detected.',
    };
  }

  const devanagariMatches = text.match(/[\u0900-\u097F]/g);
  if (!devanagariMatches || devanagariMatches.length < 12) {
    return { isGarbled: false };
  }

  // 1. ASCII symbols or single uppercase English letters glued directly to Devanagari characters
  //    e.g. "प%र्ष", "खिSयन", "क@र"
  const mixedGarbageTokens = text.match(
    /[\u0900-\u097F][%$#@&*~^_A-Z][\u0900-\u097F]|[\u0900-\u097F][%$#@&*~^_](?=\s|$|,)/g
  );
  if (mixedGarbageTokens && mixedGarbageTokens.length >= 2) {
    return {
      isGarbled: true,
      reason: 'Broken Hindi font encoding detected (symbol artifacts inside Devanagari words).',
    };
  }

  // 2. High count of visual-order 'ि' (U+093F) at the start of words
  const leadingShortIMatches = text.match(/(?:^|\s)\u093F[\u0915-\u0939]/g);
  if (leadingShortIMatches && leadingShortIMatches.length >= 3) {
    return {
      isGarbled: true,
      reason: 'Visual-order Devanagari glyph encoding detected.',
    };
  }

  // 3. Replacement character (U+FFFD) or private use area glyphs (U+E000-U+F8FF)
  const puaOrReplacement = text.match(/[\uFFFD\uE000-\uF8FF]/g);
  if (puaOrReplacement && puaOrReplacement.length >= 3) {
    return {
      isGarbled: true,
      reason: 'Unmapped Unicode / Private-Use glyphs detected in PDF text layer.',
    };
  }

  // 4. Excessive fragmented 1-2 character Devanagari tokens separated by spaces/tabs
  const devWords = text.match(/[\u0900-\u097F]+/g) || [];
  if (devWords.length >= 15) {
    const tinyWords = devWords.filter((w) => w.length <= 2).length;
    if (tinyWords / devWords.length > 0.55) {
      return {
        isGarbled: true,
        reason: 'Fragmented Hindi glyph stream detected (broken PDF font mapping).',
      };
    }
  }

  return { isGarbled: false };
}

function buildValidIsoDate(year: number, month: number, day: number): string | null {
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() !== month - 1 ||
    d.getUTCDate() !== day
  ) {
    return null;
  }
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

// English & Hindi months mapping
const MONTHS: Record<string, string> = {
  january: '01',
  jan: '01',
  february: '02',
  feb: '02',
  march: '03',
  mar: '03',
  april: '04',
  apr: '04',
  may: '05',
  june: '06',
  jun: '06',
  july: '07',
  jul: '07',
  august: '08',
  aug: '08',
  september: '09',
  sep: '09',
  sept: '09',
  october: '10',
  oct: '10',
  november: '11',
  nov: '11',
  december: '12',
  dec: '12',
  // Hindi month names
  'जनवरी': '01',
  'फरवरी': '02',
  'फ़रवरी': '02',
  'मार्च': '03',
  'अप्रैल': '04',
  'मई': '05',
  'जून': '06',
  'जुलाई': '07',
  'अगस्त': '08',
  'सितम्बर': '09',
  'सितंबर': '09',
  'अक्टूबर': '10',
  'अक्तूबर': '10',
  'नवम्बर': '11',
  'नवंबर': '11',
  'दिसम्बर': '12',
  'दिसंबर': '12',
};

const HINDI_MONTH_PATTERN =
  'जनवरी|फरवरी|फ़रवरी|मार्च|अप्रैल|मई|जून|जुलाई|अगस्त|सितम्बर|सितंबर|अक्टूबर|अक्तूबर|नवम्बर|नवंबर|दिसम्बर|दिसंबर';

const SHAKA_VIKRAM_MONTH_PATTERN =
  'चैत्र|वैशाख|ज्येष्ठ|आषाढ़|आषाढ|श्रावण|सावन|भाद्रपद|भादों|भाद्र|आश्विन|अश्विन|कार्तिक|मार्गशीर्ष|अग्रहायण|पौष|माघ|फाल्गुन';

const KNOWN_HOLIDAY_KEYWORDS = [
  'republic day',
  'independence day',
  'mahatma gandhi',
  'gandhi jayanti',
  'diwali',
  'deepavali',
  'holi',
  'good friday',
  'easter',
  'eid',
  'id-ul',
  'id-ul-fitr',
  'bakrid',
  'id-ul-zuha',
  'muharram',
  'dussehra',
  'vijayadashami',
  'durga puja',
  'christmas',
  'new year',
  'buddha purnima',
  'mahavir jayanti',
  'guru nanak',
  'raksha bandhan',
  'janmashtami',
  'krishna janmashtami',
  'maha shivratri',
  'shivratri',
  'ram navami',
  'goverdhan puja',
  'bhai dooj',
  'chath puja',
  'summer vacation',
  'winter vacation',
  'semester break',
  'autumn break',
  'national holiday',
];

function cleanHolidayTitle(rawRemainder: string): string {
  let text = rawRemainder
    .replace(/\t+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();

  // Remove Shaka / Vikram Samvat dates (e.g. "16 पौष, 1946", "11 पौष 1946", or garbled "11 प%र्ष , 1946")
  const shakaNamedRegex = new RegExp(
    `\\b\\d{1,2}\\s+(?:${SHAKA_VIKRAM_MONTH_PATTERN})[,\\s]*(?:19\\d{2}|20[789]\\d)?\\b`,
    'gi'
  );
  text = text.replace(shakaNamedRegex, ' ');

  // Remove any remaining "DD <non-numeric-word>, 19xx" Shaka date column (years 1940-1955)
  text = text.replace(/\b\d{1,2}\s+[^\s\d]{1,14}\s*,?\s*19[45]\d\b/g, ' ');

  // Remove English weekday names
  text = text.replace(
    /\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)\b/gi,
    ' '
  );

  // Remove Hindi weekday names (standalone or surrounded by spaces/punctuation)
  text = text.replace(
    /(^|[\s,|/\-])(?:सोमवार|मंगलवार|बुधवार|गुरूवार|गुरुवार|बृहस्पतिवार|शुक्रवार|शनिवार|रविवार|इतवार)(?=$|[\s,|/\-])/g,
    ' '
  );

  // Remove separators and leading serial numbers / trailing stray punctuation
  text = text
    .replace(/[-–—:|]/g, ' ')
    .replace(/^\s*\d{1,3}[\s.)\-]+/, '')
    .replace(/^[\s.,;:/\-)]+/, '')
    .replace(/[\s.,;:/\-(]+$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  return text;
}

export function extractHolidaysFromText(
  rawText: string,
  fileName: string
): Array<Omit<AcademicHoliday, 'id' | 'createdAt'>> {
  const normalizedText = fixVisualOrderDevanagari(normalizeDevanagariDigits(rawText));
  const lines = normalizedText
    .split(/\r?\n/)
    .map((l) => l.replace(/\t+/g, ' ').replace(/\s{2,}/g, ' ').trim())
    .filter((l) => l.length > 0);

  const extractedHolidays: Array<Omit<AcademicHoliday, 'id' | 'createdAt'>> = [];
  const seenDates = new Set<string>();

  const headerYearMatch = normalizedText.slice(0, 800).match(/\b(20\d{2})\b/);
  const defaultYear = headerYearMatch ? parseInt(headerYearMatch[1], 10) : new Date().getFullYear();

  const numericDateRegex =
    /\b(\d{1,2})\s*[\/\-\.|।–—]\s*(\d{1,2})\s*[\/\-\.|।–—]\s*(\d{2,4})\b|\b(\d{4})\s*[\/\-\.|।–—]\s*(\d{1,2})\s*[\/\-\.|।–—]\s*(\d{1,2})\b/;
  const englishTextDateRegex =
    /\b(\d{1,2})(?:st|nd|rd|th)?[\s\-\/।–—]+([A-Za-z]{3,9})(?:[\s,\-\/।–—]+(\d{4}))?\b|\b([A-Za-z]{3,9})[\s\-\/।–—]+(\d{1,2})(?:st|nd|rd|th)?(?:[\s,\-\/।–—]+(\d{4}))?\b/i;
  const hindiTextDateRegex = new RegExp(
    `(\\d{1,2})[\\s\\-\\/]+(${HINDI_MONTH_PATTERN})(?:[\\s,\\-\\/]+(\\d{4}))?`,
    'u'
  );

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    const numMatch = line.match(numericDateRegex);
    const engTextMatch = !numMatch ? line.match(englishTextDateRegex) : null;
    const hindiTextMatch = !numMatch && !engTextMatch ? line.match(hindiTextDateRegex) : null;

    let parsedDate: string | null = null;
    let matchedSubstring = '';

    if (numMatch) {
      matchedSubstring = numMatch[0];
      if (numMatch[1] && numMatch[2] && numMatch[3]) {
        const first = parseInt(numMatch[1], 10);
        const second = parseInt(numMatch[2], 10);
        let year = parseInt(numMatch[3], 10);
        if (year < 100) year += 2000;
        if (first > 12 && second <= 12) {
          parsedDate = buildValidIsoDate(year, second, first);
        } else if (second > 12 && first <= 12) {
          parsedDate = buildValidIsoDate(year, first, second);
        } else {
          parsedDate = buildValidIsoDate(year, second, first);
        }
      } else if (numMatch[4] && numMatch[5] && numMatch[6]) {
        parsedDate = buildValidIsoDate(
          parseInt(numMatch[4], 10),
          parseInt(numMatch[5], 10),
          parseInt(numMatch[6], 10)
        );
      }
    } else if (engTextMatch) {
      matchedSubstring = engTextMatch[0];
      let day = 0;
      let monthStr = '';
      let year = defaultYear;

      if (engTextMatch[1] && engTextMatch[2]) {
        day = parseInt(engTextMatch[1], 10);
        monthStr = engTextMatch[2].toLowerCase();
        if (engTextMatch[3]) year = parseInt(engTextMatch[3], 10);
      } else if (engTextMatch[4] && engTextMatch[5]) {
        monthStr = engTextMatch[4].toLowerCase();
        day = parseInt(engTextMatch[5], 10);
        if (engTextMatch[6]) year = parseInt(engTextMatch[6], 10);
      }

      const monthNum = MONTHS[monthStr] || MONTHS[monthStr.substring(0, 3)];
      if (monthNum) {
        parsedDate = buildValidIsoDate(year, parseInt(monthNum, 10), day);
      }
    } else if (hindiTextMatch) {
      matchedSubstring = hindiTextMatch[0];
      const day = parseInt(hindiTextMatch[1], 10);
      const monthStr = hindiTextMatch[2];
      const year = hindiTextMatch[3] ? parseInt(hindiTextMatch[3], 10) : defaultYear;
      const monthNum = MONTHS[monthStr];
      if (monthNum) {
        parsedDate = buildValidIsoDate(year, parseInt(monthNum, 10), day);
      }
    }

    if (parsedDate && !seenDates.has(parsedDate)) {
      const remainder = line.replace(matchedSubstring, ' ');
      let cleanTitle = cleanHolidayTitle(remainder);

      // If remainder is empty or too short, check next line (common in multi-line PDF cells)
      if (cleanTitle.length < 3 && i + 1 < lines.length) {
        const next = lines[i + 1];
        if (
          !next.match(numericDateRegex) &&
          !next.match(englishTextDateRegex) &&
          !next.match(hindiTextDateRegex)
        ) {
          cleanTitle = cleanHolidayTitle(next);
        }
      }

      if (!cleanTitle || cleanTitle.length < 2) {
        const windowText = [
          lines[Math.max(0, i - 1)],
          line,
          lines[Math.min(lines.length - 1, i + 1)],
        ]
          .join(' ')
          .toLowerCase();
        const foundKeyword = KNOWN_HOLIDAY_KEYWORDS.find((k) => windowText.includes(k));
        cleanTitle = foundKeyword
          ? foundKeyword.replace(/\b\w/g, (c) => c.toUpperCase())
          : 'University Declared Holiday';
      }

      const lowerLine = `${cleanTitle} ${line}`.toLowerCase();
      let holidayType: AcademicHoliday['type'] = 'gazetted';
      if (
        lowerLine.includes('restricted') ||
        lowerLine.includes('optional') ||
        lowerLine.includes('ऐच्छिक') ||
        lowerLine.includes('प्रतिबंधित') ||
        /\brh\b/.test(lowerLine)
      ) {
        holidayType = 'restricted';
      } else if (
        lowerLine.includes('vacation') ||
        lowerLine.includes('break') ||
        lowerLine.includes('recess') ||
        lowerLine.includes('ग्रीष्मकालीन') ||
        lowerLine.includes('शीतकालीन') ||
        lowerLine.includes('मध्यावधि')
      ) {
        holidayType = 'vacation';
      } else if (lowerLine.includes('exam') || lowerLine.includes('परीक्षा')) {
        holidayType = 'exam';
      }

      seenDates.add(parsedDate);
      extractedHolidays.push({
        title: cleanTitle.substring(0, 90),
        date: parsedDate,
        type: holidayType,
        description: `Extracted from uploaded academic calendar: ${fileName}`,
        academicYear: `${defaultYear}-${defaultYear + 1}`,
      });
    }
  }

  extractedHolidays.sort((a, b) => a.date.localeCompare(b.date));
  return extractedHolidays;
}
