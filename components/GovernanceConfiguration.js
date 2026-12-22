'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { sanitizeTextEncoding } from '../lib/text/sanitizeTextEncoding';
import { canApproveLifecycleGovernance } from '../lib/governance/uiState.mjs';

const txt = (value, fallback = '-') => sanitizeTextEncoding(value, { fallback });

const formatStatus = (status) =>
  txt(status, 'NOT_DEFINED').replace(/_/g, ' ');

export default function GovernanceConfiguration({
  cps,
  onApprove,
  onReject,
  onSave,
  onCreateRevision,
  onRefresh,
  onReview,
  onClose,
  isOpen = false,
  isLoading = false,
  errorMessage = '',
  diagnosticEnabled = false,
  diagnosticStatus = '',
}) {
  const effectiveProfile = cps?.governanceProfile || null;
  const pendingRevision = effectiveProfile?.pendingRevision || null;
  const profile = pendingRevision || effectiveProfile;
  const isPolicyRevision = profile?.revisionType === 'POLICY_REVISION';
  const actions = useMemo(
    () =>
      Array.isArray(profile?.policies?.governableActions)
        ? profile.policies.governableActions
        : [],
    [profile?.policies?.governableActions]
  );
  const isPendingApproval = profile?.status === 'PENDING_APPROVAL';
  const isApproved = profile?.status === 'APPROVED';
  const canApprove = canApproveLifecycleGovernance({
    registered: Boolean(cps?.id),
    profile,
  });
  const [editableActions, setEditableActions] = useState([]);
  const [editableRecommendation, setEditableRecommendation] = useState('ALLOW');
  const [localError, setLocalError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  useEffect(() => {
    setEditableActions(
      actions.map((policy) => ({
        action: policy.action,
        autonomousLimit: String(policy.autonomousLimit ?? ''),
        humanApprovalLimit: String(policy.humanApprovalLimit ?? ''),
      }))
    );
    setEditableRecommendation(['ALLOW', 'DENY'].includes(profile?.policies?.recommendation)
      ? profile.policies.recommendation : 'ALLOW');
    setLocalError('');
    setSuccessMessage('');
  }, [actions, profile?.profileId, profile?.profileVersion, profile?.updatedAt, profile?.status, profile?.policies?.recommendation]);

  useEffect(() => {
    if (!diagnosticEnabled || !isOpen || typeof document === 'undefined') return;
    const dialog = document.querySelector('.governance-modal-overlay [role="dialog"]');
    console.info('[Governance] modal mounted', {
      open: isOpen,
      cpsId: cps?.id || null,
      portalMountedInBody: Boolean(dialog && document.body.contains(dialog)),
    });
  }, [cps?.id, diagnosticEnabled, isOpen]);

  useEffect(() => {
    if (!diagnosticEnabled || !isOpen) return;
    console.info('[Governance] active profile resolved', {
      cpsId: cps?.id || null,
      profileId: profile?.profileId || null,
      status: profile?.status || 'NOT_DEFINED',
    });
  }, [cps?.id, diagnosticEnabled, isOpen, profile?.profileId, profile?.status]);

  const conceptualPolicies = useMemo(
    () =>
      Object.entries(profile?.policies || {}).filter(
      ([key]) => !['governableActions', 'recommendation'].includes(key)
      ),
    [profile?.policies]
  );

  const handleLimitChange = (action, field, value) => {
    setLocalError('');
    setSuccessMessage('');
    setEditableActions((prev) =>
      prev.map((item) => (item.action === action ? { ...item, [field]: value } : item))
    );
  };

  const validatePolicies = () => {
    for (const policy of editableActions) {
      const autonomousLimit = Number(policy.autonomousLimit);
      const humanApprovalLimit = Number(policy.humanApprovalLimit);

      if (policy.autonomousLimit === '' || !Number.isFinite(autonomousLimit) || autonomousLimit < 0) {
        return 'Autonomous limit must be a number greater than or equal to 0.';
      }

      if (
        policy.humanApprovalLimit === '' ||
        !Number.isFinite(humanApprovalLimit) ||
        humanApprovalLimit <= autonomousLimit
      ) {
        return 'Human approval limit must be greater than autonomous limit.';
      }
    }

    return '';
  };

  const handleSave = async () => {
    const validationError = validatePolicies();
    if (validationError) {
      setLocalError(validationError);
      setSuccessMessage('');
      return;
    }

    try {
      const savedProfile = await onSave?.(cps?.id, {
        governableActions: editableActions.map((policy) => ({
          action: policy.action,
          autonomousLimit: Number(policy.autonomousLimit),
          humanApprovalLimit: Number(policy.humanApprovalLimit),
        })),
        recommendation: editableRecommendation,
      }, profile);
      if (!savedProfile) throw new Error('Unable to save Governance Profile changes.');
      setLocalError('');
      setSuccessMessage('Governance Profile changes saved. Status remains PENDING APPROVAL.');
    } catch (error) {
      setLocalError(error?.message || 'Unable to save Governance Profile changes.');
      setSuccessMessage('');
    }
  };

  const handleReview = () => {
    if (diagnosticEnabled) {
      console.info('[Governance] button clicked', { cpsId: cps?.id || cps?.cpsId || null });
    }
    if (onReview) {
      onReview(cps);
      return;
    }
    onRefresh?.(cps?.id);
  };

  return (
    <div className={`governance-config${isOpen ? '' : ' governance-config-compact'}`}>
      <div className="governance-config-header">
        <div>
          <div className="plug-asset-box-title">Governance Profile</div>
          <div className="governance-config-subtitle">
            {txt(profile?.profileId)} | v{txt(profile?.profileVersion, '1')}
          </div>
        </div>
        {isOpen ? (
          <span className={`governance-status governance-status-${String(profile?.status || '').toLowerCase()}`}>
            {formatStatus(profile?.status)}
          </span>
        ) : null}
      </div>

      {!isOpen ? (
        <div className={`governance-config-compact-controls${diagnosticEnabled ? ' has-diagnostics' : ''}`}>
          <span className={`governance-status governance-status-${String(profile?.status || '').toLowerCase()}`}>
            {formatStatus(profile?.status)}
          </span>
          <button
            type="button"
            className="restart-btn governance-apply-button"
            onClick={handleReview}
            disabled={isLoading}
          >
            Apply Governance
          </button>
          {diagnosticEnabled && diagnosticStatus ? (
            <span className="governance-diagnostic-indicator" role="status" aria-live="polite">
              {diagnosticStatus}
            </span>
          ) : null}
        </div>
      ) : null}

      {isOpen ? <div className="governance-config-grid">
        <div>
          <span>CPS</span>
          <strong>{txt(cps?.id)}</strong>
        </div>
        <div>
          <span>Asset</span>
          <strong>{txt(cps?.nome || cps?.assetName || cps?.name)}</strong>
        </div>
        <div>
          <span>Asset Type</span>
          <strong>{txt(cps?.assetType || profile?.capability)}</strong>
        </div>
        <div>
          <span>Capability</span>
          <strong>{txt(profile?.capability || cps?.assetType)}</strong>
        </div>
        <div>
          <span>Template</span>
          <strong>{txt(profile?.template)}</strong>
        </div>
        {isApproved ? <div><span>Approved At</span><strong>{txt(profile?.approvedAt)}</strong></div> : null}
        {isApproved ? <div><span>Approved By</span><strong>{txt(profile?.approvedBy)}</strong></div> : null}
      </div> : null}

      {isOpen ? (
        <>
          {pendingRevision ? (
            <div className="plug-feedback plug-feedback-success" role="status">
              Policy revision v{txt(pendingRevision.profileVersion)} is pending human approval. The approved profile v{txt(effectiveProfile?.profileVersion)} remains effective until approval. Effective Recommendation policy: {txt(effectiveProfile?.policies?.recommendation, 'Not configured')}.
            </div>
          ) : null}
          {isLoading ? <div className="plug-empty-log">Loading Governance Profile...</div> : null}
          {errorMessage ? (
            <div className="plug-feedback plug-feedback-error" role="alert">
              {txt(errorMessage)}
            </div>
          ) : null}
          {localError ? (
            <div className="plug-feedback plug-feedback-error" role="alert">
              {txt(localError)}
            </div>
          ) : null}
          {successMessage ? (
            <div className="plug-feedback plug-feedback-success" role="status">
              {txt(successMessage)}
            </div>
          ) : null}
          {isApproved ? (
            <div className="plug-feedback plug-feedback-success" role="status">
              Governance Profile is approved and read-only.
            </div>
          ) : null}
          {profile?.status === 'DENIED' ? (
            <div className="plug-feedback plug-feedback-error" role="alert">
              This active Plug cycle was denied by human review and cannot be approved or played. Re-evaluation requires closing this cycle through the authorized lifecycle process, then starting a new Plug; the new cycle creates a fresh PENDING_APPROVAL profile. This dialog does not reopen or replace the denied profile.
            </div>
          ) : null}
          {!profile && !isLoading && !errorMessage ? (
            <div className="governance-no-profile" role="status">
              No active Governance Profile is associated with this CPS. Start the authorized Plug process to create a profile for human review.
            </div>
          ) : null}

          <div className="governance-policy-list">
            <div className="governance-policy-row governance-policy-editor-row">
              <strong>Informational Recommendations</strong>
              {isPendingApproval ? (
                <div className="governance-policy-editor">
                  <label>
                    <span>Recommendation Policy</span>
                    <select
                      value={editableRecommendation}
                      onChange={(event) => setEditableRecommendation(event.target.value)}
                      disabled={isLoading}
                    >
                      <option value="ALLOW">ALLOW — informational recommendations only</option>
                      <option value="DENY">DENY — block informational recommendations</option>
                    </select>
                  </label>
                  <span>This policy does not authorize operational actions or physical execution.</span>
                </div>
              ) : (
                <span>{txt(profile?.policies?.recommendation, 'Not configured')} — informational only; operational authorization remains separate.</span>
              )}
            </div>
            {actions.length ? (
              actions.map((policy) => {
                const draft = editableActions.find((item) => item.action === policy.action) || {};
                return (
                  <div key={policy.action} className="governance-policy-row governance-policy-editor-row">
                    <strong>{txt(policy.action)}</strong>
                    <div className="governance-policy-editor">
                      <label>
                        <span>Autonomous Limit</span>
                        <input
                          type="number"
                          min="0"
                          step="0.1"
                          value={draft.autonomousLimit ?? ''}
                          onChange={(event) =>
                            handleLimitChange(policy.action, 'autonomousLimit', event.target.value)
                          }
                          disabled={!isPendingApproval || isLoading || isPolicyRevision}
                        />
                        <em>%</em>
                      </label>
                      <label>
                        <span>Human Approval Limit</span>
                        <input
                          type="number"
                          min="0"
                          step="0.1"
                          value={draft.humanApprovalLimit ?? ''}
                          onChange={(event) =>
                            handleLimitChange(policy.action, 'humanApprovalLimit', event.target.value)
                          }
                          disabled={!isPendingApproval || isLoading || isPolicyRevision}
                        />
                        <em>%</em>
                      </label>
                      <span>Decision above Human Approval Limit: DENY</span>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="governance-policy-row">
                <strong>No governable action</strong>
                <span>Profile is not defined for this CPS.</span>
              </div>
            )}
            {conceptualPolicies.map(([key, value]) => (
              <div key={key} className="governance-policy-row">
                <strong>{txt(key)}</strong>
                <span>{txt(value)}</span>
              </div>
            ))}
          </div>
        </>
      ) : null}

      {isOpen ? (
        <div className="governance-config-actions">
          {isApproved && !pendingRevision && effectiveProfile?.plugCycleStatus === 'ACTIVE' ? (
            <button
              type="button"
              className="restart-btn"
              onClick={async () => {
                try {
                  setLocalError('');
                  const revision = await onCreateRevision?.(cps?.id, effectiveProfile);
                  if (!revision) throw new Error('Unable to create policy revision.');
                  setSuccessMessage(`Policy revision v${revision.profileVersion} created for human review. The approved profile remains effective.`);
                } catch (error) {
                  setLocalError(error?.message || 'Unable to create policy revision.');
                }
              }}
              disabled={isLoading || !onCreateRevision}
            >
              Create Policy Revision
            </button>
          ) : null}
          {isPendingApproval ? (
            <>
              <button
                type="button"
                className="restart-btn"
                onClick={handleSave}
                disabled={isLoading || !actions.length}
              >
                Save Changes
              </button>
                <button
                  type="button"
                  className="start-ops-btn"
                  onClick={() => onApprove?.(cps?.id, profile)}
                  disabled={isLoading || !canApprove}
                >
                  Approve Governance
                </button>
                <button
                  type="button"
                  className="exit-btn"
                  onClick={() => onReject?.(cps?.id, profile)}
                  disabled={isLoading}
                >
                  Reject Governance
                </button>
            </>
          ) : null}
          <button type="button" className="modal-cancel-btn" onClick={onClose}>
            Close
          </button>
        </div>
      ) : null}
    </div>
  );
}
