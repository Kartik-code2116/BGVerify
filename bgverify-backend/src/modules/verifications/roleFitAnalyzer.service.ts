export interface RoleFitAnalysisResult {
  fitScore: number;
  verdict: 'Strong Fit' | 'Moderate Fit' | 'Partial Fit' | 'Low Fit';
  roleTitle: string;
  roleSector: string;
  experienceLevel: string;
  matchedSkills: string[];
  missingSkills: string[];
  educationMatch: boolean;
  experienceMatch: boolean;
  requiredChecksCount: number;
  summary: string;
  criteriaComparisons: Array<{
    criterion: string;
    required: string;
    candidateHas: string;
    isMatch: boolean;
  }>;
}

const KNOWN_SKILLS = [
  'javascript', 'typescript', 'react', 'react.js', 'node.js', 'nodejs', 'express', 'express.js',
  'next.js', 'nextjs', 'python', 'java', 'c++', 'c#', 'go', 'golang', 'rust', 'kotlin', 'swift',
  'mongodb', 'mysql', 'postgresql', 'postgres', 'redis', 'sql', 'nosql', 'graphql', 'rest',
  'aws', 'azure', 'gcp', 'docker', 'kubernetes', 'ci/cd', 'git', 'linux', 'terraform',
  'html', 'css', 'tailwind', 'tailwindcss', 'redux', 'vue', 'angular', 'django', 'flask',
  'spring', 'spring boot', 'fastapi', 'playwright', 'selenium', 'cypress', 'jest',
  'machine learning', 'deep learning', 'ai', 'nlp', 'opencv', 'tensorflow', 'pytorch', 'pandas',
  'data analysis', 'power bi', 'tableau', 'excel', 'financial modeling', 'kyc', 'aml', 'cibil',
  'accounting', 'tally', 'audit', 'compliance', 'sap', 'salesforce', 'crm', 'logistics',
  'supply chain', 'fleet', 'hipaa', 'ehr', 'clinical', 'nursing', 'pharmacy',
];

const LEVEL_MIN_YEARS: Record<string, number> = {
  entry: 0,
  mid: 2,
  senior: 5,
  lead: 7,
  executive: 10,
};

function extractSkillsFromText(text: string): string[] {
  if (!text) return [];
  const lower = text.toLowerCase();
  const found = new Set<string>();
  for (const skill of KNOWN_SKILLS) {
    const escaped = skill.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i');
    if (regex.test(lower)) {
      found.add(skill);
    }
  }
  return Array.from(found);
}

function estimateExperienceYears(employment: Array<any> = []): number {
  if (!Array.isArray(employment) || employment.length === 0) return 0;
  let totalMonths = 0;
  const now = new Date();
  for (const emp of employment) {
    const start = emp.startDate ? new Date(emp.startDate) : null;
    const endRaw = emp.endDate ? String(emp.endDate).toLowerCase() : '';
    const end =
      !emp.endDate || endRaw === 'present' || endRaw === 'current'
        ? now
        : new Date(emp.endDate);
    if (start && !isNaN(start.getTime()) && !isNaN(end.getTime()) && end >= start) {
      const months =
        (end.getFullYear() - start.getFullYear()) * 12 +
        (end.getMonth() - start.getMonth());
      totalMonths += Math.max(1, months);
    } else {
      totalMonths += 12;
    }
  }
  return Math.round((totalMonths / 12) * 10) / 10;
}

/**
 * Analyze and compare candidate resume/profile details against a JobRole's specifications and notes.
 */
export function analyzeCandidateRoleFit(candidate: any, role: any): RoleFitAnalysisResult {
  const roleTitle = role?.title || candidate?.targetRole || 'General Role';
  const roleSector = role?.sector || candidate?.sector || 'General';
  const experienceLevel = role?.experienceLevel || 'entry';
  const roleDescription = [
    role?.title,
    role?.sector,
    role?.department,
    role?.description,
    role?.educationRequirement,
    ...(role?.requiredSkills || []),
  ]
    .filter(Boolean)
    .join(' ');

  const candidateCorpus = [
    candidate?.targetRole,
    candidate?.sector,
    candidate?.resumeSummary,
    ...(candidate?.skills || []),
    ...(candidate?.education || []).map((e: any) => `${e.institution || ''} ${e.degree || ''} ${e.fieldOfStudy || ''} ${e.grade || ''}`),
    ...(candidate?.employment || []).map((e: any) => `${e.company || ''} ${e.designation || ''} ${e.department || ''}`),
  ]
    .filter(Boolean)
    .join(' ');

  const explicitSkills = (role?.requiredSkills || [])
    .map((s: string) => String(s).toLowerCase().trim())
    .filter(Boolean);
  const requiredSkills =
    explicitSkills.length > 0
      ? Array.from(new Set([...explicitSkills, ...extractSkillsFromText(roleDescription)]))
      : extractSkillsFromText(roleDescription);
  const candidateSkills = new Set<string>([
    ...(candidate?.skills || []).map((s: string) => s.toLowerCase().trim()),
    ...extractSkillsFromText(candidateCorpus),
  ]);

  const matchedSkills: string[] = [];
  const missingSkills: string[] = [];

  for (const req of requiredSkills) {
    if (candidateSkills.has(req)) {
      matchedSkills.push(req);
    } else {
      missingSkills.push(req);
    }
  }

  // Education check
  const hasEducation = Array.isArray(candidate?.education) && candidate.education.length > 0;
  const descLower = roleDescription.toLowerCase();
  const educationRequirement = String(role?.educationRequirement || '');
  const requiresMasters = /\b(m\.?tech|mba|master|msc|mca|postgraduate)\b/i.test(
    `${descLower} ${educationRequirement.toLowerCase()}`
  );
  const eduText = (candidate?.education || [])
    .map((e: any) => `${e.degree || ''} ${e.fieldOfStudy || ''}`.toLowerCase())
    .join(' ');
  const educationMatch = hasEducation && (!requiresMasters || /\b(m\.?tech|mba|master|msc|mca|pg)\b/i.test(eduText));

  // Experience check
  const estYears = estimateExperienceYears(candidate?.employment || []);
  const minYears =
    typeof role?.minExperienceYears === 'number' && role.minExperienceYears > 0
      ? role.minExperienceYears
      : LEVEL_MIN_YEARS[experienceLevel] ?? 0;
  const experienceMatch = estYears >= minYears || (experienceLevel === 'entry' && (hasEducation || estYears >= 0));

  // Sector / Role Title alignment
  const sectorMatch =
    !role?.sector ||
    !candidate?.sector ||
    candidate.sector.toLowerCase().includes(role.sector.toLowerCase().split('&')[0].trim()) ||
    role.sector.toLowerCase().includes(candidate.sector.toLowerCase().split('&')[0].trim());

  // Compute weighted fit score (0 - 100)
  let score = 0;
  if (requiredSkills.length > 0) {
    score += Math.round((matchedSkills.length / requiredSkills.length) * 50);
  } else {
    score += candidateSkills.size > 0 ? 42 : 30;
  }
  score += educationMatch ? 20 : (hasEducation ? 12 : 0);
  score += experienceMatch ? 20 : (estYears > 0 ? 10 : 0);
  score += sectorMatch ? 10 : 4;

  const fitScore = Math.max(10, Math.min(100, score));

  let verdict: RoleFitAnalysisResult['verdict'] = 'Moderate Fit';
  if (fitScore >= 80) verdict = 'Strong Fit';
  else if (fitScore >= 60) verdict = 'Moderate Fit';
  else if (fitScore >= 40) verdict = 'Partial Fit';
  else verdict = 'Low Fit';

  const criteriaComparisons = [
    {
      criterion: 'Target Role & Sector Alignment',
      required: `${roleTitle} (${roleSector})`,
      candidateHas: `${candidate?.targetRole || 'Not specified'} (${candidate?.sector || 'Not specified'})`,
      isMatch: sectorMatch,
    },
    {
      criterion: 'Academic / Degree Qualification',
      required:
        educationRequirement ||
        (requiresMasters ? 'Postgraduate / Master Degree' : 'Relevant Degree / Diploma'),
      candidateHas: hasEducation
        ? candidate.education.map((e: any) => `${e.degree || 'Degree'} (${e.institution || 'Institution'})`).join(', ')
        : 'No academic record listed',
      isMatch: educationMatch,
    },
    {
      criterion: 'Experience Level',
      required: `${experienceLevel.toUpperCase()} (${minYears}+ yrs)`,
      candidateHas: `${estYears} yrs (${(candidate?.employment || []).length} role${(candidate?.employment || []).length === 1 ? '' : 's'})`,
      isMatch: experienceMatch,
    },
    {
      criterion: 'Role Skills & Technical Specs',
      required: requiredSkills.length > 0 ? requiredSkills.join(', ') : 'General role competencies',
      candidateHas:
        matchedSkills.length > 0
          ? matchedSkills.join(', ')
          : Array.from(candidateSkills).slice(0, 6).join(', ') || 'No matching skills extracted',
      isMatch: requiredSkills.length === 0 || matchedSkills.length >= Math.ceil(requiredSkills.length / 2),
    },
  ];

  const summary =
    `Candidate achieves ${fitScore}% Role Fit (${verdict}) for "${roleTitle}". ` +
    (requiredSkills.length > 0
      ? `Matched ${matchedSkills.length}/${requiredSkills.length} role specification skills` +
        (missingSkills.length > 0 ? ` (missing: ${missingSkills.slice(0, 4).join(', ')}).` : '.')
      : `Profile has ${candidateSkills.size} extracted skills and ${estYears} years of experience.`);

  return {
    fitScore,
    verdict,
    roleTitle,
    roleSector,
    experienceLevel,
    matchedSkills,
    missingSkills,
    educationMatch,
    experienceMatch,
    requiredChecksCount: Array.isArray(role?.requiredChecks) ? role.requiredChecks.length : 0,
    summary,
    criteriaComparisons,
  };
}
