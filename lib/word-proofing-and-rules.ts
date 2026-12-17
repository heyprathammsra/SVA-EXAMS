import type {
  ReportCardTemplateConfig,
  WordCustomElementBlock,
  WordMailMergeRule,
} from './report-card-template';
import { createOfficialSvaReportCardTemplate } from './report-card-template';
import type { ComputedStudentResult } from './report-card-types';

export type { WordMailMergeRule };

// ============================================================================
// 1. Microsoft Word Spelling & Grammar Proofing Engine
// ============================================================================

export interface WordSpellIssue {
  id: string;
  kind: 'spelling' | 'grammar' | 'spacing';
  locationLabel: string;
  targetType: 'header' | 'title' | 'footer' | 'remarks' | 'block-title' | 'block-content' | 'table-cell';
  blockId?: string;
  rowIdx?: number;
  colIdx?: number;
  foundText: string;
  contextSnippet: string;
  suggestions: string[];
  explanation: string;
}

const COMMON_ACADEMIC_MISSPELLINGS: Record<string, string[]> = {
  acheivement: ['achievement'],
  achievment: ['achievement'],
  acadamic: ['academic'],
  academmic: ['academic'],
  attendence: ['attendance'],
  atendance: ['attendance'],
  behavour: ['behaviour', 'behavior'],
  behaviur: ['behaviour', 'behavior'],
  certficate: ['certificate'],
  certifcate: ['certificate'],
  commited: ['committed'],
  congratualtions: ['congratulations'],
  congradulations: ['congratulations'],
  disipline: ['discipline'],
  dicipline: ['discipline'],
  excellant: ['excellent'],
  excelent: ['excellent'],
  examinaton: ['examination'],
  examiantion: ['examination'],
  genral: ['general'],
  improvment: ['improvement'],
  inprovement: ['improvement'],
  knowlege: ['knowledge'],
  langauge: ['language'],
  mathamatics: ['mathematics'],
  mathemetics: ['mathematics'],
  neccessary: ['necessary'],
  ocasion: ['occasion'],
  outstading: ['outstanding'],
  parentes: ['parents'],
  particpation: ['participation'],
  performace: ['performance'],
  preformance: ['performance'],
  princpal: ['principal'],
  principel: ['principal'],
  progres: ['progress'],
  promted: ['promoted'],
  punctualitys: ['punctuality'],
  recieve: ['receive'],
  recomend: ['recommend'],
  remerk: ['remark'],
  remerks: ['remarks'],
  reportcard: ['report card'],
  responsibilty: ['responsibility'],
  satisfactry: ['satisfactory'],
  schol: ['school'],
  scince: ['science'],
  seperate: ['separate'],
  signatur: ['signature'],
  studnt: ['student'],
  subjet: ['subject'],
  sucess: ['success'],
  sucessful: ['successful'],
  techer: ['teacher'],
  termly: ['terminal', 'term'],
  thier: ['their'],
  untill: ['until'],
  wrok: ['work'],
  writting: ['writing'],
};

function scanStringForIssues(
  text: string,
  meta: Omit<WordSpellIssue, 'id' | 'kind' | 'foundText' | 'contextSnippet' | 'suggestions' | 'explanation'>,
  issues: WordSpellIssue[]
) {
  if (!text || !text.trim()) return;
  // Strip merge tokens before scanning so {{Student_Name}} is never flagged
  const cleaned = text.replace(/\{\{[^}]+\}\}/g, ' ');

  // 1. Check repeated adjacent words ("the the", "is is")
  const dupRegex = /\b([A-Za-z]{2,})\s+\1\b/gi;
  let dupMatch: RegExpExecArray | null;
  while ((dupMatch = dupRegex.exec(cleaned)) !== null) {
    const start = Math.max(0, dupMatch.index - 18);
    const end = Math.min(cleaned.length, dupMatch.index + dupMatch[0].length + 18);
    issues.push({
      id: `dup-${meta.targetType}-${meta.blockId || 'doc'}-${dupMatch.index}`,
      kind: 'grammar',
      ...meta,
      foundText: dupMatch[0],
      contextSnippet: cleaned.slice(start, end).trim(),
      suggestions: [dupMatch[1]],
      explanation: 'Repeated word detected.',
    });
  }

  // 2. Check double spaces between words
  const spaceRegex = /[A-Za-z0-9.,]  +[A-Za-z0-9]/g;
  let spaceMatch: RegExpExecArray | null;
  while ((spaceMatch = spaceRegex.exec(cleaned)) !== null) {
    issues.push({
      id: `spc-${meta.targetType}-${meta.blockId || 'doc'}-${spaceMatch.index}`,
      kind: 'spacing',
      ...meta,
      foundText: spaceMatch[0],
      contextSnippet: spaceMatch[0],
      suggestions: [spaceMatch[0].replace(/  +/g, ' ')],
      explanation: 'Extra whitespace between words.',
    });
  }

  // 3. Check known academic & English misspellings
  const wordRegex = /\b([A-Za-z]{3,})\b/g;
  let wordMatch: RegExpExecArray | null;
  while ((wordMatch = wordRegex.exec(cleaned)) !== null) {
    const rawWord = wordMatch[1];
    const lower = rawWord.toLowerCase();
    const fixes = COMMON_ACADEMIC_MISSPELLINGS[lower];
    if (fixes && fixes.length > 0) {
      const matchCase = (s: string) =>
        rawWord === rawWord.toUpperCase()
          ? s.toUpperCase()
          : rawWord[0] === rawWord[0].toUpperCase()
          ? s.charAt(0).toUpperCase() + s.slice(1)
          : s;
      const start = Math.max(0, wordMatch.index - 20);
      const end = Math.min(cleaned.length, wordMatch.index + rawWord.length + 20);
      issues.push({
        id: `spl-${meta.targetType}-${meta.blockId || 'doc'}-${wordMatch.index}-${lower}`,
        kind: 'spelling',
        ...meta,
        foundText: rawWord,
        contextSnippet: cleaned.slice(start, end).trim(),
        suggestions: fixes.map(matchCase),
        explanation: `Possible misspelling of "${fixes[0]}".`,
      });
    }
  }
}

export function scanTemplateForSpellingAndGrammar(
  template: ReportCardTemplateConfig
): WordSpellIssue[] {
  const issues: WordSpellIssue[] = [];

  scanStringForIssues(
    template.schoolHeader.schoolName,
    { locationLabel: 'School Header · Name', targetType: 'header' },
    issues
  );
  scanStringForIssues(
    template.titleBlock.reportTitle,
    { locationLabel: 'Title Block · Report Title', targetType: 'title' },
    issues
  );
  scanStringForIssues(
    template.pageSetup.footerText,
    { locationLabel: 'Page Footer', targetType: 'footer' },
    issues
  );
  scanStringForIssues(
    template.summaryAndRemarks.remarksLabel,
    { locationLabel: 'Remarks Section Label', targetType: 'remarks' },
    issues
  );

  for (const blk of template.customBlocks || []) {
    if (blk.title) {
      scanStringForIssues(
        blk.title,
        {
          locationLabel: `Block "${blk.title.slice(0, 26)}" · Heading`,
          targetType: 'block-title',
          blockId: blk.id,
        },
        issues
      );
    }
    if (blk.contentTemplate) {
      scanStringForIssues(
        blk.contentTemplate,
        {
          locationLabel: `Block "${(blk.title || blk.kind).slice(0, 26)}" · Body`,
          targetType: 'block-content',
          blockId: blk.id,
        },
        issues
      );
    }
    if (blk.tableRows && blk.tableRows.length > 0) {
      blk.tableRows.forEach((row, rIdx) => {
        row.cells.forEach((cell, cIdx) => {
          scanStringForIssues(
            cell,
            {
              locationLabel: `Table "${(blk.title || 'Grid').slice(0, 20)}" · R${rIdx + 1}C${cIdx + 1}`,
              targetType: 'table-cell',
              blockId: blk.id,
              rowIdx: rIdx,
              colIdx: cIdx,
            },
            issues
          );
        });
      });
    }
  }

  return issues.slice(0, 80);
}

export function applySpellingFixToTemplate(
  template: ReportCardTemplateConfig,
  issue: WordSpellIssue,
  replacement: string
): ReportCardTemplateConfig {
  const replaceOnce = (src: string) => {
    const idx = src.indexOf(issue.foundText);
    if (idx < 0) return src;
    return src.slice(0, idx) + replacement + src.slice(idx + issue.foundText.length);
  };

  if (issue.targetType === 'header') {
    return {
      ...template,
      schoolHeader: {
        ...template.schoolHeader,
        schoolName: replaceOnce(template.schoolHeader.schoolName),
      },
    };
  }
  if (issue.targetType === 'title') {
    return {
      ...template,
      titleBlock: {
        ...template.titleBlock,
        reportTitle: replaceOnce(template.titleBlock.reportTitle),
      },
    };
  }
  if (issue.targetType === 'footer') {
    return {
      ...template,
      pageSetup: {
        ...template.pageSetup,
        footerText: replaceOnce(template.pageSetup.footerText),
      },
    };
  }
  if (issue.targetType === 'remarks') {
    return {
      ...template,
      summaryAndRemarks: {
        ...template.summaryAndRemarks,
        remarksLabel: replaceOnce(template.summaryAndRemarks.remarksLabel),
      },
    };
  }

  return {
    ...template,
    customBlocks: (template.customBlocks || []).map((blk) => {
      if (blk.id !== issue.blockId) return blk;
      if (issue.targetType === 'block-title') {
        return { ...blk, title: replaceOnce(blk.title || '') };
      }
      if (issue.targetType === 'block-content') {
        return {
          ...blk,
          contentTemplate: replaceOnce(blk.contentTemplate || ''),
          richHtml: blk.richHtml ? replaceOnce(blk.richHtml) : blk.richHtml,
        };
      }
      if (
        issue.targetType === 'table-cell' &&
        blk.tableRows &&
        typeof issue.rowIdx === 'number' &&
        typeof issue.colIdx === 'number'
      ) {
        return {
          ...blk,
          tableRows: blk.tableRows.map((row, rIdx) =>
            rIdx !== issue.rowIdx
              ? row
              : {
                  ...row,
                  cells: row.cells.map((c, cIdx) =>
                    cIdx === issue.colIdx ? replaceOnce(c) : c
                  ),
                }
          ),
        };
      }
      return blk;
    }),
  };
}

// ============================================================================
// 2. Academic Thesaurus & Bilingual English ↔ Marathi ↔ Hindi Dictionary
// ============================================================================

export interface AcademicThesaurusEntry {
  word: string;
  partOfSpeech: string;
  synonyms: string[];
  sampleRemark: string;
}

export const ACADEMIC_THESAURUS_ENTRIES: AcademicThesaurusEntry[] = [
  {
    word: 'excellent',
    partOfSpeech: 'adj.',
    synonyms: ['outstanding', 'exemplary', 'meritorious', 'exceptional', 'commendable', 'distinguished'],
    sampleRemark: 'Demonstrates exemplary academic rigor and consistent mastery across all subjects.',
  },
  {
    word: 'good',
    partOfSpeech: 'adj.',
    synonyms: ['commendable', 'proficient', 'praiseworthy', 'creditable', 'solid', 'capable'],
    sampleRemark: 'Shows commendable understanding of core concepts with steady classroom participation.',
  },
  {
    word: 'improved',
    partOfSpeech: 'verb / adj.',
    synonyms: ['progressed', 'advanced', 'strengthened', 'elevated', 'refined', 'developed'],
    sampleRemark: 'Has progressed noticeably this term through regular revision and attentive study.',
  },
  {
    word: 'hardworking',
    partOfSpeech: 'adj.',
    synonyms: ['diligent', 'industrious', 'persevering', 'dedicated', 'conscientious', 'sincere'],
    sampleRemark: 'A diligent and conscientious learner who completes every assignment with care.',
  },
  {
    word: 'disciplined',
    partOfSpeech: 'adj.',
    synonyms: ['well-mannered', 'courteous', 'respectful', 'orderly', 'composed', 'responsible'],
    sampleRemark: 'Maintains courteous conduct and sets a positive example for peers.',
  },
  {
    word: 'creative',
    partOfSpeech: 'adj.',
    synonyms: ['imaginative', 'resourceful', 'inventive', 'original', 'expressive', 'articulate'],
    sampleRemark: 'Displays imaginative thinking in class projects and co-scholastic activities.',
  },
  {
    word: 'punctual',
    partOfSpeech: 'adj.',
    synonyms: ['regular', 'prompt', 'dependable', 'reliable', 'consistent', 'timely'],
    sampleRemark: 'Prompt, dependable, and regular in attendance throughout the academic session.',
  },
  {
    word: 'needs improvement',
    partOfSpeech: 'phrase',
    synonyms: ['requires consistent practice', 'encouraged to focus', 'capable of higher achievement', 'needs guided revision'],
    sampleRemark: 'Capable of higher achievement with regular daily revision and structured practice.',
  },
  {
    word: 'leadership',
    partOfSpeech: 'noun',
    synonyms: ['initiative', 'stewardship', 'team spirit', 'mentorship', 'collaboration'],
    sampleRemark: 'Exhibits strong initiative and house team spirit during school assemblies and sports.',
  },
  {
    word: 'achievement',
    partOfSpeech: 'noun',
    synonyms: ['accomplishment', 'attainment', 'distinction', 'milestone', 'excellence'],
    sampleRemark: 'Congratulations on a remarkable academic milestone in the annual examination.',
  },
  {
    word: 'attentive',
    partOfSpeech: 'adj.',
    synonyms: ['focused', 'observant', 'engaged', 'receptive', 'alert', 'inquisitive'],
    sampleRemark: 'Remains focused and inquisitive during classroom discussions and practical labs.',
  },
  {
    word: 'confident',
    partOfSpeech: 'adj.',
    synonyms: ['self-assured', 'poised', 'articulate', 'composed', 'proactive'],
    sampleRemark: 'Speaks with poise and confidence in oral assessments and house presentations.',
  },
];

export interface BilingualReportCardEntry {
  category: 'Header' | 'Student Info' | 'Marks & Grades' | 'Remarks & Status' | 'Signatures';
  english: string;
  marathi: string;
  hindi: string;
}

export const BILINGUAL_REPORT_CARD_DICTIONARY: BilingualReportCardEntry[] = [
  { category: 'Header', english: 'Saraswati Vidya Academy', marathi: 'सरस्वती विद्या अकादमी', hindi: 'सरस्वती विद्या अकादमी' },
  { category: 'Header', english: 'Progress Report Card', marathi: 'प्रगती पुस्तक', hindi: 'प्रगति पत्रक' },
  { category: 'Header', english: 'Academic Session 2025-26', marathi: 'शैक्षणिक वर्ष २०२५-२६', hindi: 'शैक्षणिक सत्र 2025-26' },
  { category: 'Header', english: 'Annual Examination', marathi: 'वार्षिक परीक्षा', hindi: 'वार्षिक परीक्षा' },
  { category: 'Header', english: 'Periodic Assessment', marathi: 'घटक चाचणी परीक्षा', hindi: 'आवधिक मूल्यांकन' },
  { category: 'Header', english: 'Summative Assessment', marathi: 'संकलित मूल्यमापन', hindi: 'संकलित मूल्यांकन' },
  { category: 'Header', english: 'Certificate of Achievement', marathi: 'प्रावीण्य प्रमाणपत्र', hindi: 'उपलब्धि प्रमाण-पत्र' },
  { category: 'Student Info', english: 'Student Name', marathi: 'विद्यार्थ्याचे नाव', hindi: 'विद्यार्थी का नाम' },
  { category: 'Student Info', english: 'Class & Section', marathi: 'इयत्ता व तुकडी', hindi: 'कक्षा एवं वर्ग' },
  { category: 'Student Info', english: 'Roll Number', marathi: 'हजेरी क्रमांक', hindi: 'अनुक्रमांक' },
  { category: 'Student Info', english: 'Admission Number', marathi: 'प्रवेश क्रमांक', hindi: 'प्रवेश संख्या' },
  { category: 'Student Info', english: 'Date of Birth', marathi: 'जन्म दिनांक', hindi: 'जन्म तिथि' },
  { category: 'Student Info', english: 'House', marathi: 'सदन (हाऊस)', hindi: 'सदन (हाउस)' },
  { category: 'Student Info', english: 'Attendance', marathi: 'उपस्थिती', hindi: 'उपस्थिति' },
  { category: 'Marks & Grades', english: 'Subject', marathi: 'विषय', hindi: 'विषय' },
  { category: 'Marks & Grades', english: 'Maximum Marks', marathi: 'कमाल गुण', hindi: 'अधिकतम अंक' },
  { category: 'Marks & Grades', english: 'Marks Obtained', marathi: 'प्राप्त गुण', hindi: 'प्राप्तांक' },
  { category: 'Marks & Grades', english: 'Grand Total', marathi: 'एकूण गुण', hindi: 'कुल योग' },
  { category: 'Marks & Grades', english: 'Percentage', marathi: 'टक्केवारी', hindi: 'प्रतिशत' },
  { category: 'Marks & Grades', english: 'Grade', marathi: 'श्रेणी', hindi: 'ग्रेड / श्रेणी' },
  { category: 'Marks & Grades', english: 'Class Rank', marathi: 'वर्गातील क्रमांक', hindi: 'कक्षा में स्थान' },
  { category: 'Marks & Grades', english: 'Co-Scholastic Activities', marathi: 'सह-शालेय उपक्रम', hindi: 'सह-शैक्षिक गतिविधियाँ' },
  { category: 'Marks & Grades', english: 'Absent', marathi: 'गैरहजर', hindi: 'अनुपस्थित' },
  { category: 'Remarks & Status', english: 'Passed & Promoted to Next Class', marathi: 'उत्तीर्ण व पुढील इयत्तेत पदोन्नत', hindi: 'उत्तीर्ण एवं अगली कक्षा में प्रोन्नत' },
  { category: 'Remarks & Status', english: 'Needs Improvement', marathi: 'अधिक सरावाची आवश्यकता आहे', hindi: 'सुधार की आवश्यकता है' },
  { category: 'Remarks & Status', english: 'Excellent Performance!', marathi: 'उत्कृष्ट कामगिरी! अभिनंदन!', hindi: 'उत्कृष्ट प्रदर्शन! हार्दिक बधाई!' },
  { category: 'Remarks & Status', english: 'Very Good Progress', marathi: 'अतिशय चांगली प्रगती', hindi: 'बहुत अच्छी प्रगति' },
  { category: 'Remarks & Status', english: 'Conduct & Discipline: Good', marathi: 'वर्तणूक व शिस्त: उत्तम', hindi: 'आचरण एवं अनुशासन: उत्तम' },
  { category: 'Remarks & Status', english: 'Teacher Remarks', marathi: 'वर्ग शिक्षकांचा अभिप्राय', hindi: 'कक्षाध्यापक की टिप्पणी' },
  { category: 'Signatures', english: 'Class Teacher Signature', marathi: 'वर्ग शिक्षक स्वाक्षरी', hindi: 'कक्षाध्यापक हस्ताक्षर' },
  { category: 'Signatures', english: 'Principal Signature', marathi: 'मुख्याध्यापक स्वाक्षरी', hindi: 'प्रधानाचार्य हस्ताक्षर' },
  { category: 'Signatures', english: 'Parent / Guardian Signature', marathi: 'पालक स्वाक्षरी', hindi: 'अभिभावक हस्ताक्षर' },
  { category: 'Signatures', english: 'School Seal', marathi: 'शाळेचा शिक्का', hindi: 'विद्यालय की मुहर' },
  { category: 'Signatures', english: 'Date of Issue', marathi: 'निर्गमन दिनांक', hindi: 'जारी करने की तिथि' },
];

// ============================================================================
// 3. Mail Merge Conditional Rules (If...Then...Else)
// ============================================================================

export function evaluateMailMergeRule(
  rule: WordMailMergeRule,
  result: ComputedStudentResult | null | undefined
): string {
  if (!result) return rule.trueText;

  let actualNumeric: number | null = null;
  let actualString = '';

  if (rule.field === 'percentage') {
    actualNumeric = Number(result.percentage || 0);
    actualString = String(actualNumeric);
  } else if (rule.field === 'grade') {
    actualString = String(result.grade || '').trim();
  } else if (rule.field === 'status') {
    actualString = String(result.status || '').trim();
  } else if (rule.field === 'house') {
    actualString = String(result.student?.house || '').trim();
  }

  const targetNum = parseFloat(rule.compareValue);
  const targetStr = (rule.compareValue || '').trim().toLowerCase();
  const actualLower = actualString.toLowerCase();

  let matched = false;
  if (rule.operator === 'gte') {
    matched = actualNumeric !== null && !Number.isNaN(targetNum) ? actualNumeric >= targetNum : actualLower >= targetStr;
  } else if (rule.operator === 'lte') {
    matched = actualNumeric !== null && !Number.isNaN(targetNum) ? actualNumeric <= targetNum : actualLower <= targetStr;
  } else if (rule.operator === 'eq') {
    matched = actualNumeric !== null && !Number.isNaN(targetNum) ? actualNumeric === targetNum : actualLower === targetStr;
  } else if (rule.operator === 'neq') {
    matched = actualNumeric !== null && !Number.isNaN(targetNum) ? actualNumeric !== targetNum : actualLower !== targetStr;
  } else if (rule.operator === 'contains') {
    matched = actualLower.includes(targetStr);
  }

  return matched ? rule.trueText : rule.falseText;
}

// ============================================================================
// 4. Institutional Cover Pages, Quick Parts / AutoText & Signature Line
// ============================================================================

export interface SvaCoverPagePresetMeta {
  id: 'sva-royal-crest' | 'cbse-modern-banded' | 'marathi-bilingual' | 'annual-honors';
  name: string;
  subtitle: string;
  accentColor: string;
  buildBlock: (pageNum: 1 | 2) => WordCustomElementBlock;
}

export const SVA_COVER_PAGE_PRESETS: SvaCoverPagePresetMeta[] = [
  {
    id: 'sva-royal-crest',
    name: 'SVA Royal Crest Portfolio Cover',
    subtitle: 'Deep navy institutional cover with gold border & student particulars',
    accentColor: '#1E3A8A',
    buildBlock: (page) => ({
      id: `cover-royal-${Date.now().toString(36)}`,
      kind: 'banner',
      page,
      placement: 'beforeStudentTable',
      layoutMode: 'flow',
      title: 'SARASWATI VIDYA ACADEMY · OFFICIAL ACADEMIC PORTFOLIO',
      contentTemplate:
        'PROGRESS REPORT & HOLISTIC PERFORMANCE RECORD\n\nStudent: {{Student_Name}}   |   Class: {{Class}} - {{Section}}   |   Roll No: {{Roll_No}}\nHouse: {{House}}   |   Academic Session: {{Academic_Year}}\n\n"Vidya Dadati Vinayam — Knowledge Bestows Humility"',
      alignment: 'center',
      backgroundColor: '#1E3A8A',
      backgroundGradient: 'linear-gradient(145deg, #0F172A 0%, #1E3A8A 62%, #1D4ED8 100%)',
      textColor: '#FFFFFF',
      borderColor: '#D97706',
      borderStyle: 'double',
      borderWidthPx: 4,
      fontSizePx: 14,
      fontFamily: "'Cinzel', 'Playfair Display', Georgia, serif",
      paddingSize: 'spacious',
      borderRadiusPx: 6,
      bold: true,
    }),
  },
  {
    id: 'cbse-modern-banded',
    name: 'CBSE Modern Academic Banded Cover',
    subtitle: 'Crisp institutional slate-blue cover for CBSE/State transcripts',
    accentColor: '#0F766E',
    buildBlock: (page) => ({
      id: `cover-cbse-${Date.now().toString(36)}`,
      kind: 'banner',
      page,
      placement: 'beforeStudentTable',
      layoutMode: 'flow',
      title: '{{School_Name}} — SCHOLASTIC & CO-SCHOLASTIC DOSSIER',
      contentTemplate:
        '{{Exam_Name}} · {{Academic_Year}}\nPrepared For: {{Student_Name}} (Adm. No: {{Admission_No}})\nClass {{Class}} ({{Section}}) · Result Status: {{Result_Status}} ({{Percentage}})',
      alignment: 'left',
      backgroundColor: '#F0FDFA',
      textColor: '#134E4A',
      borderColor: '#0F766E',
      borderStyle: 'single',
      borderWidthPx: 2,
      fontSizePx: 13,
      fontFamily: "'Montserrat', 'Plus Jakarta Sans', sans-serif",
      paddingSize: 'spacious',
      borderRadiusPx: 4,
    }),
  },
  {
    id: 'marathi-bilingual',
    name: 'Marathi & Hindi Bilingual Pragtī Pustak',
    subtitle: 'Traditional Devanagari + English bilingual academic cover',
    accentColor: '#991B1B',
    buildBlock: (page) => ({
      id: `cover-marathi-${Date.now().toString(36)}`,
      kind: 'banner',
      page,
      placement: 'beforeStudentTable',
      layoutMode: 'flow',
      title: 'सरस्वती विद्या अकादमी · प्रगती पुस्तक (PROGRESS REPORT)',
      contentTemplate:
        'शैक्षणिक वर्ष / Academic Session: {{Academic_Year}}\nविद्यार्थ्याचे नाव / Student Name: {{Student_Name}}\nइयत्ता व तुकडी / Class: {{Class}} - {{Section}}   |   हजेरी क्र. / Roll No: {{Roll_No}}\nप्राप्त श्रेणी / Grade: {{Grade}}   |   टक्केवारी / Percentage: {{Percentage}}',
      alignment: 'center',
      backgroundColor: '#FFFBF5',
      textColor: '#7F1D1D',
      borderColor: '#B91C1C',
      borderStyle: 'double',
      borderWidthPx: 3,
      fontSizePx: 14,
      fontFamily: "'Tiro Devanagari Marathi', 'Noto Sans Devanagari', serif",
      paddingSize: 'spacious',
      borderRadiusPx: 4,
    }),
  },
  {
    id: 'annual-honors',
    name: 'Annual Honors & Distinction Certificate Cover',
    subtitle: 'Ceremonial parchment-gold cover for merit & distinction awards',
    accentColor: '#B45309',
    buildBlock: (page) => ({
      id: `cover-honors-${Date.now().toString(36)}`,
      kind: 'banner',
      page,
      placement: 'beforeStudentTable',
      layoutMode: 'flow',
      title: 'CERTIFICATE OF ACADEMIC EXCELLENCE & MERIT',
      contentTemplate:
        'This is proudly awarded to {{Student_Name}} of Class {{Class}} - {{Section}} ({{House}} House)\nfor achieving {{Percentage}} (Grade {{Grade}}) in {{Exam_Name}} — {{Academic_Year}}.',
      alignment: 'center',
      backgroundColor: '#FFFBEB',
      backgroundGradient: 'linear-gradient(135deg, #FFFBEB 0%, #FEF3C7 100%)',
      textColor: '#78350F',
      borderColor: '#D97706',
      borderStyle: 'double',
      borderWidthPx: 4,
      fontSizePx: 14,
      fontFamily: "'Playfair Display', Georgia, serif",
      paddingSize: 'spacious',
      borderRadiusPx: 6,
      italic: true,
    }),
  },
];

export interface SvaQuickPartEntry {
  id: string;
  label: string;
  category: string;
  buildBlock: (page: 1 | 2) => WordCustomElementBlock;
}

export const SVA_QUICK_PARTS_CATALOG: SvaQuickPartEntry[] = [
  {
    id: 'qp-affiliation',
    label: 'Affiliation & UDISE Clause',
    category: 'Institutional',
    buildBlock: (page) => ({
      id: `qp-affil-${Date.now().toString(36)}`,
      kind: 'text',
      page,
      placement: 'afterRemarksTable',
      layoutMode: 'flow',
      title: 'Official Institutional Recognition',
      contentTemplate:
        'Recognized by the State Education Department · UDISE Institutional Record Verified. Any alteration or erasure renders this official report card invalid.',
      alignment: 'center',
      backgroundColor: '#F8FAFC',
      textColor: '#334155',
      borderColor: '#CBD5E1',
      borderStyle: 'single',
      borderWidthPx: 1,
      fontSizePx: 11,
      paddingSize: 'compact',
      borderRadiusPx: 2,
    }),
  },
  {
    id: 'qp-parent-slip',
    label: 'Parent Acknowledgement Tear-Off Slip',
    category: 'Parent Communication',
    buildBlock: (page) => ({
      id: `qp-parent-${Date.now().toString(36)}`,
      kind: 'text',
      page,
      placement: 'afterRemarksTable',
      layoutMode: 'flow',
      title: '✂ Parent / Guardian Acknowledgement Slip',
      contentTemplate:
        'I have reviewed the {{Exam_Name}} performance report of my ward {{Student_Name}} (Class {{Class}} - {{Section}}, Roll No. {{Roll_No}}).\n\nParent Name: ________________________   Date: {{Current_Date}}   Signature: ________________________',
      alignment: 'left',
      backgroundColor: '#FFFFFF',
      textColor: '#1E293B',
      borderColor: '#64748B',
      borderStyle: 'dashed',
      borderWidthPx: 1,
      fontSizePx: 11,
      paddingSize: 'normal',
      borderRadiusPx: 2,
    }),
  },
  {
    id: 'qp-passing-criteria',
    label: 'Passing Criteria & Promotion Policy',
    category: 'Examination',
    buildBlock: (page) => ({
      id: `qp-pass-${Date.now().toString(36)}`,
      kind: 'text',
      page,
      placement: 'afterRemarksTable',
      layoutMode: 'flow',
      title: 'Promotion & Grading Criteria',
      contentTemplate:
        'Minimum 35% marks in each scholastic subject and 75% overall attendance are required for promotion to the next class. Final Promotion Status: {{Promotion_Status}}.',
      alignment: 'left',
      backgroundColor: '#F8FAFC',
      textColor: '#1E293B',
      borderColor: '#94A3B8',
      borderStyle: 'single',
      borderWidthPx: 1,
      fontSizePx: 11,
      paddingSize: 'normal',
      borderRadiusPx: 2,
    }),
  },
  {
    id: 'qp-principal-seal',
    label: 'Principal Seal & Verification Stamp Box',
    category: 'Signatures',
    buildBlock: (page) => ({
      id: `qp-seal-${Date.now().toString(36)}`,
      kind: 'text',
      page,
      placement: 'afterRemarksTable',
      layoutMode: 'free',
      xMm: 142,
      yMm: 238,
      widthPercent: 28,
      minHeightPx: 76,
      wrapMode: 'in-front-of-text',
      title: 'OFFICIAL SCHOOL SEAL',
      contentTemplate: 'Saraswati Vidya Academy\nVerified · {{Current_Date}}',
      alignment: 'center',
      backgroundColor: 'transparent',
      textColor: '#1E3A8A',
      borderColor: '#1E3A8A',
      borderStyle: 'double',
      borderWidthPx: 2,
      fontSizePx: 10,
      paddingSize: 'compact',
      borderRadiusPx: 4,
      bold: true,
    }),
  },
];

export function createSignatureLineBlock(
  signerName: string,
  signerTitle: string,
  page: 1 | 2
): WordCustomElementBlock {
  return {
    id: `sigline-${Date.now().toString(36)}`,
    kind: 'text',
    page,
    placement: 'afterRemarksTable',
    layoutMode: 'free',
    xMm: 130,
    yMm: 245,
    widthPercent: 34,
    minHeightPx: 68,
    wrapMode: 'in-front-of-text',
    title: '',
    contentTemplate: `✕ ________________________________\n${signerName}\n${signerTitle}`,
    alignment: 'left',
    backgroundColor: '#FFFFFF',
    textColor: '#0F172A',
    borderColor: '#CBD5E1',
    borderStyle: 'dashed',
    borderWidthPx: 1,
    fontSizePx: 11,
    paddingSize: 'compact',
    borderRadiusPx: 2,
  };
}

// ============================================================================
// 5. Compare Active Document Against Official SVA Baseline
// ============================================================================

export interface WordBaselineDiffItem {
  id: string;
  sectionKey: 'pageSetup' | 'typography' | 'schoolHeader' | 'titleBlock' | 'subjectsTable' | 'customBlocks';
  sectionLabel: string;
  fieldLabel: string;
  baselineValue: string;
  currentValue: string;
  severity: 'modified' | 'added' | 'removed';
}

export function compareTemplateAgainstOfficialBaseline(
  current: ReportCardTemplateConfig
): WordBaselineDiffItem[] {
  const baseline = createOfficialSvaReportCardTemplate();
  const diffs: WordBaselineDiffItem[] = [];

  if (
    current.pageSetup.paperSize !== baseline.pageSetup.paperSize ||
    current.pageSetup.orientation !== baseline.pageSetup.orientation
  ) {
    diffs.push({
      id: 'diff-paper',
      sectionKey: 'pageSetup',
      sectionLabel: 'Page Setup',
      fieldLabel: 'Paper Size & Orientation',
      baselineValue: `${baseline.pageSetup.paperSize || 'A4'} · ${baseline.pageSetup.orientation}`,
      currentValue: `${current.pageSetup.paperSize || 'A4'} · ${current.pageSetup.orientation}`,
      severity: 'modified',
    });
  }

  const bm = baseline.pageSetup.margins;
  const cm = current.pageSetup.margins;
  if (
    bm.topMm !== cm.topMm ||
    bm.rightMm !== cm.rightMm ||
    bm.bottomMm !== cm.bottomMm ||
    bm.leftMm !== cm.leftMm
  ) {
    diffs.push({
      id: 'diff-margins',
      sectionKey: 'pageSetup',
      sectionLabel: 'Page Setup',
      fieldLabel: 'Page Margins (T/R/B/L mm)',
      baselineValue: `${bm.topMm} / ${bm.rightMm} / ${bm.bottomMm} / ${bm.leftMm} mm`,
      currentValue: `${cm.topMm} / ${cm.rightMm} / ${cm.bottomMm} / ${cm.leftMm} mm`,
      severity: 'modified',
    });
  }

  if (current.typography.schoolNameFont !== baseline.typography.schoolNameFont) {
    diffs.push({
      id: 'diff-title-font',
      sectionKey: 'typography',
      sectionLabel: 'Typography',
      fieldLabel: 'School Header Font',
      baselineValue: baseline.typography.schoolNameFont,
      currentValue: current.typography.schoolNameFont,
      severity: 'modified',
    });
  }

  if (current.typography.bodyFont !== baseline.typography.bodyFont) {
    diffs.push({
      id: 'diff-body-font',
      sectionKey: 'typography',
      sectionLabel: 'Typography',
      fieldLabel: 'Document Body Font',
      baselineValue: baseline.typography.bodyFont,
      currentValue: current.typography.bodyFont,
      severity: 'modified',
    });
  }

  if (current.schoolHeader.schoolName !== baseline.schoolHeader.schoolName) {
    diffs.push({
      id: 'diff-school-name',
      sectionKey: 'schoolHeader',
      sectionLabel: 'School Header',
      fieldLabel: 'School Name',
      baselineValue: baseline.schoolHeader.schoolName,
      currentValue: current.schoolHeader.schoolName,
      severity: 'modified',
    });
  }

  if (current.titleBlock.reportTitle !== baseline.titleBlock.reportTitle) {
    diffs.push({
      id: 'diff-report-title',
      sectionKey: 'titleBlock',
      sectionLabel: 'Title Block',
      fieldLabel: 'Report Title',
      baselineValue: baseline.titleBlock.reportTitle,
      currentValue: current.titleBlock.reportTitle,
      severity: 'modified',
    });
  }

  if (
    current.subjectsTable.headerShading !== baseline.subjectsTable.headerShading ||
    current.subjectsTable.borderStyle !== baseline.subjectsTable.borderStyle
  ) {
    diffs.push({
      id: 'diff-subjects-style',
      sectionKey: 'subjectsTable',
      sectionLabel: 'Scholastic Marks Table',
      fieldLabel: 'Table Shading & Border Style',
      baselineValue: `${baseline.subjectsTable.headerShading} · ${baseline.subjectsTable.borderStyle}`,
      currentValue: `${current.subjectsTable.headerShading} · ${current.subjectsTable.borderStyle}`,
      severity: 'modified',
    });
  }

  const extraBlocksCount = (current.customBlocks || []).length - (baseline.customBlocks || []).length;
  if (extraBlocksCount !== 0) {
    diffs.push({
      id: 'diff-custom-blocks',
      sectionKey: 'customBlocks',
      sectionLabel: 'Inserted Word Objects',
      fieldLabel: 'Custom Blocks, Shapes, Charts & Tables',
      baselineValue: `${(baseline.customBlocks || []).length} block(s)`,
      currentValue: `${(current.customBlocks || []).length} block(s)`,
      severity: extraBlocksCount > 0 ? 'added' : 'removed',
    });
  }

  return diffs;
}
