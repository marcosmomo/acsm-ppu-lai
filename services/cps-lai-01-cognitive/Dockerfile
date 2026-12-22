FROM node:22-alpine

WORKDIR /workspace/services/cps-lai-01-cognitive

COPY services/cps-lai-01-cognitive/package.json ./
RUN npm install --omit=dev --no-audit --no-fund

COPY services/cps-lai-01-cognitive/index.js services/cps-lai-01-cognitive/contracts.js services/cps-lai-01-cognitive/cognitiveAnalysis.js services/cps-lai-01-cognitive/temporalCognitiveAnalysis.js services/cps-lai-01-cognitive/recommendation.js services/cps-lai-01-cognitive/physicalLearning.js services/cps-lai-01-cognitive/checkpointStore.js ./
COPY lib/analytics/cpsLai1PhysicalAnalytics.mjs /workspace/lib/analytics/cpsLai1PhysicalAnalytics.mjs

ENV NODE_ENV=production

CMD ["node", "index.js"]
