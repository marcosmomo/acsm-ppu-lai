export const normalizeHcmCpsId = (value) =>
  String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '').replace(/([a-z])0+(\d)/g, '$1$2');

export const filterEpisodesForCps = (episodes, cpsId) => {
  const expected = normalizeHcmCpsId(cpsId);
  return (Array.isArray(episodes) ? episodes : []).filter((episode) =>
    [episode?.targetCps, episode?.cpsId, episode?.contextSnapshot?.cpsId]
      .some((value) => normalizeHcmCpsId(value) === expected)
  );
};

const episodeText = (value) => String(value ?? '').trim();

export const abbreviateEpisodeId = (episodeId, head = 18, tail = 7) => {
  const id = episodeText(episodeId);
  if (!id || id.length <= head + tail + 1) return id;
  return `${id.slice(0, head)}…${id.slice(-tail)}`;
};

export const getEpisodeDisplayName = (episode = {}) => {
  const storedName = episodeText(episode.displayName);
  if (storedName) return storedName;
  const cps = episodeText(
    episode.targetCps || episode.cpsId || episode.contextSnapshot?.cpsId || episode.contextSnapshot?.targetCps
  );
  const trigger = episodeText(episode.trigger);
  const rawDate = episode.startedAt || episode.createdAt || episode.timestamp;
  const parsedDate = rawDate ? new Date(rawDate) : null;
  const date = parsedDate && !Number.isNaN(parsedDate.getTime())
    ? parsedDate.toISOString().replace('T', ' ').slice(0, 16)
    : '';
  return [cps, trigger, date].filter(Boolean).join(' · ') || abbreviateEpisodeId(episode.episodeId) || 'Unnamed episode';
};

export const getEpisodeOptionLabel = (episode = {}) => {
  const status = episodeText(episode.status).toUpperCase() || 'UNKNOWN';
  const rawDate = episode.startedAt || episode.createdAt || episode.timestamp;
  const parsedDate = rawDate ? new Date(rawDate) : null;
  const date = parsedDate && !Number.isNaN(parsedDate.getTime())
    ? parsedDate.toISOString().replace('T', ' ').slice(0, 16)
    : 'NO DATE';
  return `${getEpisodeDisplayName(episode)} — ${status} — ${date}`;
};

export const readHcmResponse = async (response) => {
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(body?.error || `HCM request failed with HTTP ${response.status}.`);
    error.status = response.status;
    error.details = body?.details;
    throw error;
  }
  return body;
};

export const buildHumanContributionRequest = ({ episodeId, feedback = {} } = {}) => {
  if (!episodeId) throw new Error('Select an episode.');
  const eventType = String(feedback.kind || '').trim().toLowerCase();
  const observedBy = String(feedback.observedBy || '').trim();
  const observation = String(feedback.observation || '').trim();

  if (eventType === 'human_observation') {
    if (!observedBy || !observation) {
      throw new Error('Human Observation requires Observer ID and observation text.');
    }
    return {
      episodeId,
      source: feedback.source || 'acsm1',
      eventType: 'human_observation',
      contributionType: 'human',
      content: { contributionType: 'human', observedBy, observation },
    };
  }

  if (eventType !== 'feedback') throw new Error('Select a valid human contribution type.');
  if (!observedBy || !observation) {
    throw new Error('Feedback requires Observer ID and observation text.');
  }
  if (!feedback.intervalFrom || !feedback.intervalTo || !String(feedback.metricReferences || '').trim()) {
    throw new Error('Feedback requires observed-from, observed-to and metric references.');
  }
  return {
    episodeId,
    source: feedback.source || 'acsm1',
    eventType: 'feedback',
    contributionType: 'human',
    content: {
      contributionType: 'human',
      observedBy,
      observation,
      observedInterval: { from: feedback.intervalFrom, to: feedback.intervalTo },
      metricReferences: String(feedback.metricReferences).trim(),
    },
  };
};

const metric = (value, label) => {
  if (value === '' || value === null || value === undefined) return null;
  const number = Number(value);
  if (!Number.isFinite(number)) throw new Error(`${label} must be a finite number.`);
  if (number < 0 || number > 1) throw new Error(`${label} must be an absolute value between 0 and 1.`);
  return number;
};

const evidenceClassification = (value) => {
  const normalized = String(value || 'UNKNOWN').trim().toUpperCase();
  return ['PHYSICAL', 'SYNTHETIC', 'UNKNOWN'].includes(normalized) ? normalized : 'UNKNOWN';
};

const GENERIC_EVIDENCE = /^(?:evidence|physical evidence|evidence physical|source|reference|test|demo|synthetic|n\/?a|unknown|none|t\d+|\d+)$/i;
const descriptiveEvidenceText = (value) => {
  const text = String(value || '').trim();
  return text.length >= 5 && /[a-z]/i.test(text) && !GENERIC_EVIDENCE.test(text);
};
const normalizedInterval = (value, label) => {
  const interval = value && typeof value === 'object' && !Array.isArray(value)
    ? { from: value.from, to: value.to }
    : (() => {
        const [from, to] = String(value || '').split('/').map((item) => item.trim());
        return { from, to };
      })();
  const from = Date.parse(interval.from);
  const to = Date.parse(interval.to);
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) {
    throw new Error(`${label} evidence interval must contain valid from/to timestamps with to after from.`);
  }
  return { from: new Date(from).toISOString(), to: new Date(to).toISOString() };
};
const validateEvidence = (classification, evidence, label) => {
  const reference = String(evidence?.reference || '').trim();
  const source = String(evidence?.source || '').trim();
  if (!descriptiveEvidenceText(reference) || !descriptiveEvidenceText(source)) {
    throw new Error(`${label} evidence requires descriptive source and reference values.`);
  }
  const interval = normalizedInterval(evidence?.interval, label);
  if (classification === 'SYNTHETIC' && !descriptiveEvidenceText(evidence?.scenario)) {
    throw new Error(`${label} synthetic evidence requires a descriptive scenario identifier.`);
  }
  if (classification === 'PHYSICAL') {
    const verification = evidence?.physicalVerification;
    const validStatus = ['PHYSICALLY_VALIDATED', 'PHYSICAL_EVIDENCE_VERIFIED'].includes(
      String(verification?.evidenceStatus || '').trim().toUpperCase()
    );
    if (verification?.physicalValidated !== true || !validStatus || !descriptiveEvidenceText(verification?.acquisitionReference)) {
      throw new Error(`${label} physical evidence requires verified acquisition metadata; a selected classification and free-text reference are insufficient.`);
    }
  }
  return {
    classification,
    source,
    reference,
    interval,
    ...(classification === 'SYNTHETIC' ? { scenario: String(evidence.scenario).trim() } : {}),
    ...(classification === 'PHYSICAL' ? { physicalVerification: evidence.physicalVerification } : {}),
  };
};

export const buildEffectivenessRequest = ({ episodeId, before, after, evidence }) => {
  if (!episodeId) throw new Error('Select an episode before evaluating effectiveness.');
  const beforeClassification = evidenceClassification(evidence?.beforeClassification);
  const afterClassification = evidenceClassification(evidence?.afterClassification);
  const beforeEvidence = validateEvidence(beforeClassification, {
    source: evidence?.beforeSource,
    reference: evidence?.beforeReference,
    interval: evidence?.beforeInterval,
    scenario: evidence?.beforeScenario,
    physicalVerification: evidence?.beforePhysicalVerification || {
      physicalValidated: evidence?.beforePhysicalValidated === true,
      evidenceStatus: evidence?.beforeEvidenceStatus,
      acquisitionReference: evidence?.beforeAcquisitionReference,
    },
  }, 'Before');
  const afterEvidence = validateEvidence(afterClassification, {
    source: evidence?.afterSource,
    reference: evidence?.afterReference,
    interval: evidence?.afterInterval,
    scenario: evidence?.afterScenario,
    physicalVerification: evidence?.afterPhysicalVerification || {
      physicalValidated: evidence?.afterPhysicalValidated === true,
      evidenceStatus: evidence?.afterEvidenceStatus,
      acquisitionReference: evidence?.afterAcquisitionReference,
    },
  }, 'After');
  const beforeMetrics = {
    availability: metric(before?.availability, 'Before Availability'),
    performance: metric(before?.performance, 'Before Performance'),
    quality: metric(before?.quality, 'Before Quality'),
    oee: metric(before?.oee, 'Before OEE'),
  };
  const afterMetrics = {
    availability: metric(after?.availability, 'After Availability'),
    performance: metric(after?.performance, 'After Performance'),
    quality: metric(after?.quality, 'After Quality'),
    oee: metric(after?.oee, 'After OEE'),
  };
  if (beforeMetrics.oee === null || afterMetrics.oee === null) {
    throw new Error('Before and after OEE are required.');
  }
  for (const key of ['availability', 'performance', 'quality']) {
    if ((beforeMetrics[key] === null) !== (afterMetrics[key] === null)) {
      throw new Error(`${key} must be supplied for both windows or omitted from both.`);
    }
  }
  return {
    episodeId,
    beforeMetrics,
    afterMetrics,
    evidenceProvenance: {
      before: beforeEvidence,
      after: afterEvidence,
    },
    notes: JSON.stringify({ evidence }),
  };
};
