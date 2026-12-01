const PUBLISHED_STATUSES = new Set(['published', 'reviewed', 'fully_reviewed']);
const KNOWN_STATUSES = new Set(['draft', 'in-review', 'pending-medical-review', 'published', 'reviewed', 'fully_reviewed']);
const SIGNE_CATEGORIES = new Set(['signe', 'syndrome', 'triade', 'tetrade', 'symptome']);

/** Select the schema from the allowed content path, never from caller-supplied shape. */
export function ficheKind(file) {
  const normalized = String(file ?? '').replace(/\\/g, '/').toLowerCase();
  if (/(^|\/)private\/content\/pathologies\//.test(normalized)) return 'pathology';
  if (/(^|\/)private\/content\/signes\//.test(normalized)) return 'signe';
  return null;
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isDateString(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value + 'T00:00:00Z'));
}

function walkStrings(value, visit, path = '$', seen = new Set()) {
  if (typeof value === 'string') {
    visit(value, path);
    return;
  }
  if (value === null || typeof value !== 'object') return;
  if (seen.has(value)) return;
  seen.add(value);
  if (Array.isArray(value)) {
    value.forEach((entry, index) => walkStrings(entry, visit, path + '[' + index + ']', seen));
    return;
  }
  for (const [key, entry] of Object.entries(value)) {
    walkStrings(entry, visit, path + '.' + key, seen);
  }
}

function statusOf(obj) {
  if (typeof obj.reviewStatus === 'string') return obj.reviewStatus;
  if (isObject(obj.editorial) && typeof obj.editorial.reviewStatus === 'string') return obj.editorial.reviewStatus;
  if (typeof obj.status === 'string') return obj.status;
  return '';
}

function reviewedByOf(obj) {
  if (typeof obj.reviewedBy === 'string' && obj.reviewedBy.trim() !== '') return obj.reviewedBy.trim();
  if (isObject(obj.editorial) && typeof obj.editorial.reviewedBy === 'string' && obj.editorial.reviewedBy.trim() !== '') {
    return obj.editorial.reviewedBy.trim();
  }
  return '';
}

/** Validate one pathology fiche against the repository standard's machine-checkable gates. */
export function validatePathology(obj, file) {
  const findings = [];
  const add = (severity, code, message, path) => {
    findings.push({ severity, code, message, file, path });
  };
  if (!isObject(obj)) {
    add('error', 'NOT_OBJECT', 'The fiche root must be a JSON object', '$');
    return { file, verdict: 'BLOCK', findings, counts: { error: 1, warn: 0, info: 0 } };
  }

  const isPathology = obj.kind === 'pathology' || /[\\/]pathologies[\\/]/.test(file);

  if (obj.schemaVersion !== 1) add('error', 'SCHEMA_VERSION', 'schemaVersion must be 1', '$.schemaVersion');
  if (typeof obj.slug !== 'string' || obj.slug.trim() === '') add('error', 'SLUG_MISSING', 'slug is required', '$.slug');
  if (typeof obj.title !== 'string' || obj.title.trim() === '') add('error', 'TITLE_MISSING', 'title is required', '$.title');
  if (typeof obj.objective !== 'string' || obj.objective.trim().length < 10) {
    add('error', 'OBJECTIVE_MISSING', 'objective must describe a measurable learning objective', '$.objective');
  }
  if (obj.language !== 'fr') add('warn', 'LANGUAGE', 'language should be fr for the current corpus', '$.language');
  if (!isDateString(obj.updatedAt)) add('error', 'UPDATED_AT', 'updatedAt must be a YYYY-MM-DD date', '$.updatedAt');
  if (typeof obj.disclaimer !== 'string' || !/p[ée]dagogique|ne remplace/i.test(obj.disclaimer)) {
    add('error', 'DISCLAIMER', 'disclaimer must state that this is educational material and does not replace medical advice', '$.disclaimer');
  }
  if (typeof obj.dosagePolicy !== 'string' || !/posolog|protocole/i.test(obj.dosagePolicy)) {
    add('error', 'DOSAGE_POLICY', 'dosagePolicy must forbid numbered doses and point to local protocols', '$.dosagePolicy');
  }

  const status = statusOf(obj);
  if (status === '') {
    add('error', 'REVIEW_STATUS', 'reviewStatus is required', '$.reviewStatus');
  } else if (!KNOWN_STATUSES.has(status)) {
    add('warn', 'REVIEW_STATUS_UNKNOWN', 'Unknown reviewStatus: ' + status, '$.reviewStatus');
  }
  const reviewedBy = reviewedByOf(obj);
  if (PUBLISHED_STATUSES.has(status) && reviewedBy.length < 3) {
    add('error', 'REVIEWED_BY', 'Published/reviewed content requires a human reviewedBy', '$.editorial.reviewedBy');
  }
  if (status === 'pending-medical-review' && reviewedBy.length > 0) {
    add('warn', 'STATUS_CONTRADICTION', 'pending-medical-review must not claim a reviewer', '$.editorial.reviewedBy');
  }

  if (Array.isArray(obj.redFlags) === false || obj.redFlags.length === 0) {
    add('warn', 'RED_FLAGS', 'redFlags[] should be present and machine-readable', '$.redFlags');
  }
  if (Array.isArray(obj.sections) === false || obj.sections.length === 0) {
    add('error', 'SECTIONS', 'sections[] must contain at least one section', '$.sections');
  } else {
    const ids = new Set();
    let urgence = 0;
    obj.sections.forEach((section, index) => {
      if (!isObject(section)) {
        add('error', 'SECTION_INVALID', 'section must be an object', '$.sections[' + index + ']');
        return;
      }
      if (typeof section.id !== 'string' || section.id.trim() === '') {
        add('error', 'SECTION_ID', 'section id is required', '$.sections[' + index + '].id');
      } else if (ids.has(section.id)) {
        add('error', 'SECTION_ID_DUPLICATE', 'duplicate section id: ' + section.id, '$.sections[' + index + '].id');
      } else {
        ids.add(section.id);
      }
      if (typeof section.title !== 'string' || section.title.trim() === '') {
        add('error', 'SECTION_TITLE', 'section title is required', '$.sections[' + index + '].title');
      }
      if (Array.isArray(section.blocks) === false) {
        add('error', 'SECTION_BLOCKS', 'section blocks[] is required', '$.sections[' + index + '].blocks');
      } else {
        for (const block of section.blocks) {
          if (isObject(block) && block.type === 'callout' && block.tone === 'urgence') urgence++;
        }
      }
    });
    if (urgence === 0) add('warn', 'URGENCE_CALLOUT', 'at least one urgence callout is expected', '$.sections');
  }

  if (Array.isArray(obj.flashcards) === false || obj.flashcards.length < 10) {
    add(isPathology ? 'error' : 'warn', 'FLASHCARDS', 'at least 10 flashcards are required for a pathology fiche', '$.flashcards');
  } else {
    const ids = new Set();
    obj.flashcards.forEach((card, index) => {
      if (!isObject(card) || typeof card.front !== 'string' || typeof card.back !== 'string') {
        add('error', 'FLASHCARD_INVALID', 'flashcard must have front and back strings', '$.flashcards[' + index + ']');
        return;
      }
      if (typeof card.id === 'string') {
        if (ids.has(card.id)) add('error', 'FLASHCARD_ID_DUPLICATE', 'duplicate flashcard id: ' + card.id, '$.flashcards[' + index + '].id');
        ids.add(card.id);
      }
    });
  }

  const sources = Array.isArray(obj.sources) ? obj.sources : [];
  if (sources.length === 0) {
    add('error', 'SOURCES', 'sources[] must contain at least one dated, verifiable reference', '$.sources');
  } else {
    const ids = new Set();
    sources.forEach((source, index) => {
      const at = '$.sources[' + index + ']';
      if (!isObject(source)) {
        add('error', 'SOURCE_INVALID', 'source must be an object', at);
        return;
      }
      if (typeof source.id !== 'string' || source.id.trim() === '') {
        add('error', 'SOURCE_ID', 'source id is required', at + '.id');
      } else if (ids.has(source.id)) {
        add('error', 'SOURCE_ID_DUPLICATE', 'duplicate source id: ' + source.id, at + '.id');
      } else {
        ids.add(source.id);
      }
      if (typeof source.title !== 'string' && typeof source.citation !== 'string') {
        add('error', 'SOURCE_TITLE', 'source title or citation is required', at + '.title');
      }
      if (typeof source.url !== 'string' && typeof source.doi !== 'string') {
        add('error', 'SOURCE_LOCATOR', 'source needs a URL or DOI', at + '.url');
      }
      if (typeof source.url === 'string') {
        try {
          const parsed = new URL(source.url);
          if (parsed.protocol !== 'https:') add('error', 'SOURCE_HTTPS', 'source URL must use HTTPS', at + '.url');
          if (/example\.com/i.test(parsed.hostname)) add('error', 'SOURCE_PLACEHOLDER', 'source URL is a placeholder', at + '.url');
        } catch {
          add('error', 'SOURCE_URL', 'source URL is invalid', at + '.url');
        }
      }
      if (typeof source.doi === 'string' && !/^10\.\d{4,9}\//.test(source.doi)) {
        add('error', 'SOURCE_DOI', 'DOI must start with 10.<registrant>/', at + '.doi');
      }
      if (!isDateString(source.verifiedAt)) {
        add('error', 'SOURCE_VERIFIED_AT', 'source verifiedAt must be a YYYY-MM-DD date', at + '.verifiedAt');
      }
    });
  }

  if (Array.isArray(obj.localAdaptations)) {
    const sourceIds = new Set(sources.map(source => isObject(source) ? source.id : undefined).filter(Boolean));
    obj.localAdaptations.forEach((adaptation, index) => {
      if (!isObject(adaptation)) return;
      if (typeof adaptation.country !== 'string' || adaptation.country.trim() === '') {
        add('warn', 'LOCAL_COUNTRY', 'local adaptation country is required', '$.localAdaptations[' + index + '].country');
      }
      if (typeof adaptation.sourceId === 'string' && !sourceIds.has(adaptation.sourceId)) {
        add('error', 'LOCAL_SOURCE', 'local adaptation sourceId does not match a root source', '$.localAdaptations[' + index + '].sourceId');
      }
    });
  }

  if (isObject(obj.mindmap)) {
    if (!isObject(obj.mindmap.root)) add('error', 'MINDMAP_ROOT', 'mindmap.root is required', '$.mindmap.root');
    if (Array.isArray(obj.mindmap.branches) === false || obj.mindmap.branches.length === 0) {
      add('error', 'MINDMAP_BRANCHES', 'mindmap.branches[] is required', '$.mindmap.branches');
    } else if (obj.mindmap.branches.some(branch => isObject(branch) && /s[ée]cur|gravit|danger/i.test(String(branch.label)))) {
      // Safety/severity branch present.
    } else {
      add('warn', 'MINDMAP_SAFETY', 'mindmap should carry an explicit safety or severity branch', '$.mindmap.branches');
    }
  } else if (isPathology) {
    add('error', 'MINDMAP', 'mindmap is required for a pathology fiche', '$.mindmap');
  }

  let nonNfc = 0;
  walkStrings(obj, (value, path) => {
    if (value.normalize('NFC') !== value && nonNfc < 10) {
      nonNfc++;
      add('error', 'UNICODE_NFC', 'string is not Unicode NFC', path);
    }
  });

  const errors = findings.filter(finding => finding.severity === 'error').length;
  const warnings = findings.filter(finding => finding.severity === 'warn').length;
  return {
    file,
    verdict: errors > 0 ? 'BLOCK' : warnings > 0 ? 'PASS WITH FIXES' : 'PASS',
    findings,
    counts: { error: errors, warn: warnings, info: findings.length - errors - warnings },
    status,
    reviewedBy,
    isPublished: PUBLISHED_STATUSES.has(status),
    schema: 'pathology',
  };
}

/** Validate one signe/syndrome fiche against its own quiz schema. */
export function validateSigne(obj, file) {
  const findings = [];
  const add = (severity, code, message, path) => {
    findings.push({ severity, code, message, file, path });
  };
  if (!isObject(obj)) {
    add('error', 'NOT_OBJECT', 'The fiche root must be a JSON object', '$');
    return { file, verdict: 'BLOCK', findings, counts: { error: 1, warn: 0, info: 0 }, status: '', reviewedBy: '', isPublished: false, schema: 'signe' };
  }

  if (obj.kind !== undefined && obj.kind !== 'signe') {
    add('error', 'SIGNE_KIND', 'kind must be signe when present', '$.kind');
  }
  if (obj.schemaVersion !== undefined && obj.schemaVersion !== 1) {
    add('error', 'SCHEMA_VERSION', 'schemaVersion must be 1 when present', '$.schemaVersion');
  }
  if (typeof obj.id !== 'string' || obj.id.trim() === '') {
    add('error', 'SIGNE_ID', 'id is required', '$.id');
  }
  if (!SIGNE_CATEGORIES.has(obj.category)) {
    add('error', 'SIGNE_CATEGORY', 'category must be one of signe, syndrome, triade, tetrade, symptome', '$.category');
  }
  if (typeof obj.disease !== 'string' || obj.disease.trim() === '') {
    add('error', 'SIGNE_DISEASE', 'disease is required', '$.disease');
  }
  if (Array.isArray(obj.signs) === false || obj.signs.length === 0) {
    add('error', 'SIGNE_SIGNS', 'signs[] must contain at least one sign', '$.signs');
  } else {
    obj.signs.forEach((sign, index) => {
      if (typeof sign !== 'string' || sign.trim() === '') {
        add('error', 'SIGNE_SIGN', 'each sign must be a non-empty string', '$.signs[' + index + ']');
      }
    });
  }
  if (typeof obj.clinicalCase !== 'string' || obj.clinicalCase.trim().length < 20) {
    add('error', 'SIGNE_CLINICAL_CASE', 'clinicalCase must describe a clinical scenario', '$.clinicalCase');
  }
  if (typeof obj.question !== 'string' || obj.question.trim() === '') {
    add('error', 'SIGNE_QUESTION', 'question is required', '$.question');
  }
  const options = Array.isArray(obj.options) ? obj.options : [];
  if (Array.isArray(obj.options) === false || options.length < 2) {
    add('error', 'SIGNE_OPTIONS', 'options[] must contain at least two answers', '$.options');
  } else {
    options.forEach((option, index) => {
      if (typeof option !== 'string' || option.trim() === '') {
        add('error', 'SIGNE_OPTION', 'each option must be a non-empty string', '$.options[' + index + ']');
      }
    });
  }
  if (Number.isInteger(obj.correctIndex) === false || obj.correctIndex < 0 || obj.correctIndex >= options.length) {
    add('error', 'SIGNE_CORRECT_INDEX', 'correctIndex must be an integer inside options[]', '$.correctIndex');
  }
  if (obj.explanation !== undefined && (typeof obj.explanation !== 'string' || obj.explanation.trim() === '')) {
    add('error', 'SIGNE_EXPLANATION', 'explanation must be a non-empty string when present', '$.explanation');
  }
  if (obj.updatedAt !== undefined && !isDateString(obj.updatedAt)) {
    add('error', 'UPDATED_AT', 'updatedAt must be a YYYY-MM-DD date when present', '$.updatedAt');
  }
  if (obj.disclaimer !== undefined && (
    typeof obj.disclaimer !== 'string' || !/p[ée]dagogique|ne remplace/i.test(obj.disclaimer)
  )) {
    add('error', 'DISCLAIMER', 'disclaimer must state that this is educational material when present', '$.disclaimer');
  }
  if (obj.sources !== undefined) {
    if (Array.isArray(obj.sources) === false || obj.sources.length === 0) {
      add('error', 'SIGNE_SOURCES', 'sources[] must contain at least one reference when present', '$.sources');
    } else {
      obj.sources.forEach((source, index) => {
        const at = '$.sources[' + index + ']';
        if (!isObject(source)) {
          add('error', 'SIGNE_SOURCE_INVALID', 'source must be an object', at);
          return;
        }
        if (typeof source.organization !== 'string' || source.organization.trim() === '') {
          add('error', 'SIGNE_SOURCE_ORGANIZATION', 'source organization is required', at + '.organization');
        }
        if (typeof source.title !== 'string' || source.title.trim() === '') {
          add('error', 'SIGNE_SOURCE_TITLE', 'source title is required', at + '.title');
        }
        if (typeof source.url !== 'string') {
          add('error', 'SIGNE_SOURCE_URL', 'source URL is required', at + '.url');
        } else {
          try {
            if (new URL(source.url).protocol !== 'https:') {
              add('error', 'SIGNE_SOURCE_HTTPS', 'source URL must use HTTPS', at + '.url');
            }
          } catch {
            add('error', 'SIGNE_SOURCE_URL_INVALID', 'source URL is invalid', at + '.url');
          }
        }
        if (source.verifiedAt !== undefined && !isDateString(source.verifiedAt)) {
          add('error', 'SIGNE_SOURCE_VERIFIED_AT', 'source verifiedAt must be a YYYY-MM-DD date', at + '.verifiedAt');
        }
      });
    }
  }

  const status = statusOf(obj);
  if (status !== '' && !KNOWN_STATUSES.has(status)) {
    add('error', 'REVIEW_STATUS_UNKNOWN', 'Unknown reviewStatus: ' + status, '$.reviewStatus');
  }
  const reviewedBy = reviewedByOf(obj);
  if (PUBLISHED_STATUSES.has(status) && reviewedBy.length < 3) {
    add('error', 'REVIEWED_BY', 'Published/reviewed content requires a human reviewedBy', '$.editorial.reviewedBy');
  }
  if (status === 'pending-medical-review' && reviewedBy.length > 0) {
    add('warn', 'STATUS_CONTRADICTION', 'pending-medical-review must not claim a reviewer', '$.editorial.reviewedBy');
  }

  let nonNfc = 0;
  walkStrings(obj, (value, path) => {
    if (value.normalize('NFC') !== value && nonNfc < 10) {
      nonNfc++;
      add('error', 'UNICODE_NFC', 'string is not Unicode NFC', path);
    }
  });

  const errors = findings.filter(finding => finding.severity === 'error').length;
  const warnings = findings.filter(finding => finding.severity === 'warn').length;
  return {
    file,
    verdict: errors > 0 ? 'BLOCK' : warnings > 0 ? 'PASS WITH FIXES' : 'PASS',
    findings,
    counts: { error: errors, warn: warnings, info: findings.length - errors - warnings },
    status,
    reviewedBy,
    isPublished: PUBLISHED_STATUSES.has(status),
    schema: 'signe',
  };
}

/** Dispatch to the schema selected by the allowed content path. */
export function validateFiche(obj, file) {
  const kind = ficheKind(file);
  if (kind === 'pathology') return validatePathology(obj, file);
  if (kind === 'signe') return validateSigne(obj, file);
  return {
    file,
    verdict: 'BLOCK',
    findings: [{
      severity: 'error',
      code: 'FICHE_TYPE_UNKNOWN',
      message: 'Fiche path must be under private/content/pathologies or private/content/signes',
      file,
      path: '$',
    }],
    counts: { error: 1, warn: 0, info: 0 },
    status: '',
    reviewedBy: '',
    isPublished: false,
    schema: null,
  };
}
