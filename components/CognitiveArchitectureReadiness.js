import { getCognitiveProfile } from '../lib/cognitive/cognitiveProfiles.mjs';
import styles from './CognitiveArchitectureReadiness.module.css';

const PANELS = [
  ['Physical Evidence', 'evidence'],
  ['Physical Health', 'health'],
  ['Physical Learning', 'learning'],
  ['Physical Reasoning', 'reasoning'],
  ['Physical Prediction', 'prediction'],
  ['Physical Recommendation', 'recommendation'],
  ['Selective Governance', 'selectiveGovernance'],
];

const evidenceStatus = (profile) => ({
  readiness: profile.evidence.physicalMapping,
  reason: profile.evidence.sequence
    ? `Qualified sequence: ${profile.evidence.sequence.join(' -> ')}.`
    : 'The physical sequence and signal semantics require field confirmation.',
});

export default function CognitiveArchitectureReadiness({ cpsId }) {
  const profile = getCognitiveProfile(cpsId);
  if (!profile || profile.cpsId === 'cpslai1') return null;

  return (
    <section className={styles.container} aria-label="Reusable cognitive architecture readiness">
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>Physical Analytics / Reusable Cognitive Architecture v1</p>
          <h2>{profile.displayName}</h2>
        </div>
        <span className={styles.isolation}>DISABLED BY DEFAULT</span>
      </header>
      <p className={styles.summary}>
        Conservative profile for {profile.capability}. No physical target, command, authorization, or execution is inferred from an unconfirmed mapping.
      </p>
      <div className={styles.grid}>
        {PANELS.map(([label, key]) => {
          const mechanism = key === 'evidence' ? evidenceStatus(profile) : profile.mechanisms[key];
          return (
            <article className={styles.card} key={key}>
              <h3>{label}</h3>
              <span className={styles.state}>{mechanism.readiness}</span>
              <p>{mechanism.reason || (mechanism.advisoryOnly ? 'Configured as advisory only.' : 'Available through the shared ACSM mechanisms.')}</p>
            </article>
          );
        })}
      </div>
      <footer className={styles.footer}>
        Profile {profile.profileVersion} | Governable declaration: {profile.governableAction} | No automatic service activation
      </footer>
    </section>
  );
}
