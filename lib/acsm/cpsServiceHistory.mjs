export const normalizeCpsServiceHistoryId = (value) => String(value || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '')
  .replace(/^cpslai0+([0-9]+)$/, 'cpslai$1');

export function projectCpsLifecycleHistory(events, cpsId) {
  const requestedId = normalizeCpsServiceHistoryId(cpsId);
  if (!requestedId) return [];
  return (Array.isArray(events) ? events : [])
    .filter((event) => {
      const serialized = JSON.stringify(event || {}).toLowerCase();
      return normalizeCpsServiceHistoryId(event?.cpsId) === requestedId &&
        !/(synthetic|demonstration|fixture|evolution[-_ ]?v[123]|scenario.{0,24}(selected|demo))/.test(serialized);
    })
    .map((event) => ({
      id: event?.id || null,
      cpsId: requestedId,
      cpsName: event?.cpsName || requestedId,
      phase: event?.phase || null,
      eventType: event?.eventType || event?.type || null,
      eventClass: event?.eventClass || null,
      ts: event?.ts || null,
      isoDate: event?.isoDate || event?.timestamp || null,
    }));
}

export function buildCpsLifecycleHistoryView(events, cpsId, limit = 25) {
  const projected = projectCpsLifecycleHistory(events, cpsId);
  const registration = projected.filter((event) => event.eventType === 'cps_registered').at(-1) || null;
  const lifecycle = projected.filter((event) => event.eventType !== 'cps_registered');
  const boundedLimit = Number.isInteger(limit) && limit > 0 ? Math.min(limit, 100) : 25;
  return [...lifecycle, ...(registration ? [registration] : [])]
    .sort((left, right) => Number(left.ts || 0) - Number(right.ts || 0))
    .slice(-boundedLimit);
}
