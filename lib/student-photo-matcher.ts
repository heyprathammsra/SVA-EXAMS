import type { StudentReportRow } from './report-card-types';

export type PhotoMatchReason = 'roll-exact' | 'name-exact' | 'name-partial' | 'manual' | 'unmatched';

export interface ParsedPhotoFileName {
  stem: string;
  normalizedName: string;
  candidateRolls: string[];
  nameTokens: string[];
}

export interface StudentPhotoMatchRow {
  id: string;
  fileName: string;
  fileSize: number;
  matchedStudentId: string | null;
  matchReason: PhotoMatchReason;
  conflictWarning?: string;
}

function normalizeRollKey(raw: string): string {
  const trimmed = String(raw || '').trim().replace(/^0+/, '');
  return trimmed || '0';
}

function normalizeNameText(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const IGNORED_NAME_TOKENS = new Set([
  'roll',
  'rno',
  'no',
  'num',
  'student',
  'photo',
  'pic',
  'img',
  'image',
  'passport',
  'class',
  'sec',
  'section',
  'std',
  'copy',
  'final',
  'new',
  'edit',
  'cropped',
]);

/**
 * Extracts candidate roll numbers and name tokens from real-world school photo filenames
 * such as `01.jpg`, `Roll_05.png`, `12_Ajinkya_Gurav.jpg`, `VI-Sparkle-03.webp`, or `Rohan Sharma.jpg`.
 */
export function parseStudentPhotoFileName(fileName: string): ParsedPhotoFileName {
  const baseName = String(fileName || '').split(/[\\/]/).pop() || '';
  const stem = baseName.replace(/\.[^.]+$/, '').trim();

  const candidateRolls: string[] = [];
  const pushRoll = (digits: string) => {
    const key = normalizeRollKey(digits);
    const num = Number(key);
    if (Number.isInteger(num) && num >= 1 && num <= 999 && !candidateRolls.includes(key)) {
      candidateRolls.push(key);
    }
  };

  // 1. Explicit roll prefix like `roll_05`, `roll-12`, `rno 3`, `r07`
  const explicitRollRegex = /(?:^|[^a-z])(?:roll|rno|r)[_\s#-]*0*(\d{1,3})(?=$|[^0-9])/gi;
  let m: RegExpExecArray | null;
  while ((m = explicitRollRegex.exec(stem)) !== null) {
    pushRoll(m[1]);
  }

  // 2. Leading digits like `01.jpg`, `01_Ajinkya.png`, `12 - Rohan`
  const leadingMatch = /^0*(\d{1,3})(?=$|[^0-9])/.exec(stem);
  if (leadingMatch) {
    pushRoll(leadingMatch[1]);
  }

  // 3. Trailing digits like `VI-Sparkle-03`, `Ajinkya_01` (ignore 4+ digit years like 2026)
  const trailingMatch = /(?:^|[^0-9])0*(\d{1,3})$/.exec(stem);
  if (trailingMatch) {
    pushRoll(trailingMatch[1]);
  }

  const nameTokens = normalizeNameText(stem)
    .split(' ')
    .filter((tok) => tok.length >= 2 && !IGNORED_NAME_TOKENS.has(tok));

  return {
    stem,
    normalizedName: nameTokens.join(' '),
    candidateRolls,
    nameTokens,
  };
}

/**
 * Matches a batch of photo filenames against a class roster cleanly and deterministically.
 * Priority: exact roll match -> exact full-name match -> unambiguous token name match.
 * Flags duplicate roll/student collisions so teachers never accidentally overwrite another student.
 */
export function matchPhotoFilesToStudents(
  files: Array<{ id: string; fileName: string; fileSize: number }>,
  classStudents: StudentReportRow[]
): StudentPhotoMatchRow[] {
  const byRoll = new Map<string, StudentReportRow>();
  const byFullName = new Map<string, StudentReportRow>();
  const studentTokens = classStudents.map((stu) => {
    const norm = normalizeNameText(stu.name);
    const tokens = norm.split(' ').filter((t) => t.length >= 2);
    return { student: stu, normalizedName: norm, tokens };
  });

  for (const stu of classStudents) {
    const rollKey = normalizeRollKey(stu.rollNo);
    if (!byRoll.has(rollKey)) {
      byRoll.set(rollKey, stu);
    }
    const norm = normalizeNameText(stu.name);
    if (norm && !byFullName.has(norm)) {
      byFullName.set(norm, stu);
    }
  }

  const assignedStudentIds = new Map<string, string>(); // studentId -> first fileName

  return files.map((file) => {
    const parsed = parseStudentPhotoFileName(file.fileName);
    let matchedStudent: StudentReportRow | null = null;
    let matchReason: PhotoMatchReason = 'unmatched';

    // 1. Exact roll number match
    for (const rollKey of parsed.candidateRolls) {
      const hit = byRoll.get(rollKey);
      if (hit) {
        matchedStudent = hit;
        matchReason = 'roll-exact';
        break;
      }
    }

    // 2. Exact full name match
    if (!matchedStudent && parsed.normalizedName) {
      const hit = byFullName.get(parsed.normalizedName);
      if (hit) {
        matchedStudent = hit;
        matchReason = 'name-exact';
      }
    }

    // 3. Unambiguous partial / first+last name match
    if (!matchedStudent && parsed.nameTokens.length > 0) {
      const candidates = studentTokens.filter((entry) => {
        if (entry.tokens.length === 0) return false;
        return parsed.nameTokens.every((ft) =>
          entry.tokens.some((st) => st === ft || (ft.length >= 4 && st.startsWith(ft)))
        );
      });
      if (candidates.length === 1) {
        matchedStudent = candidates[0].student;
        matchReason = 'name-partial';
      }
    }

    if (!matchedStudent) {
      return {
        id: file.id,
        fileName: file.fileName,
        fileSize: file.fileSize,
        matchedStudentId: null,
        matchReason: 'unmatched',
      };
    }

    const previousFile = assignedStudentIds.get(matchedStudent.id);
    if (previousFile) {
      return {
        id: file.id,
        fileName: file.fileName,
        fileSize: file.fileSize,
        matchedStudentId: null,
        matchReason: 'unmatched',
        conflictWarning: `Roll ${matchedStudent.rollNo} (${matchedStudent.name}) already matched to ${previousFile}`,
      };
    }

    assignedStudentIds.set(matchedStudent.id, file.fileName);
    return {
      id: file.id,
      fileName: file.fileName,
      fileSize: file.fileSize,
      matchedStudentId: matchedStudent.id,
      matchReason,
    };
  });
}

/**
 * Resizes and center-crops a passport photo in the browser to a crisp 240x288 JPEG (~20-40 KB)
 * before uploading to the School Server `/api/assets` store.
 * Falls back safely to the original file if Canvas/Image APIs are unavailable.
 */
export async function compressImageFileForPassport(
  file: File,
  targetWidth = 240,
  targetHeight = 288,
  quality = 0.86
): Promise<Blob> {
  if (typeof window === 'undefined' || typeof document === 'undefined' || typeof Image === 'undefined') {
    return file;
  }

  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = targetWidth;
        canvas.height = targetHeight;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          resolve(file);
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, targetWidth, targetHeight);
        const srcRatio = img.width / Math.max(1, img.height);
        const dstRatio = targetWidth / targetHeight;
        let sx = 0;
        let sy = 0;
        let sw = img.width;
        let sh = img.height;
        if (srcRatio > dstRatio) {
          sw = img.height * dstRatio;
          sx = (img.width - sw) / 2;
        } else {
          sh = img.width / dstRatio;
          sy = (img.height - sh) / 2;
        }
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetWidth, targetHeight);
        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(objectUrl);
            resolve(blob || file);
          },
          'image/jpeg',
          quality
        );
      } catch {
        URL.revokeObjectURL(objectUrl);
        resolve(file);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };
    img.src = objectUrl;
  });
}
