import { registerKnowledgeItem } from '../../services/memory/cognitiveEpisodicMemoryService.js';

registerKnowledgeItem({
  cpsId: 'cpslai1',
  source: 'lease-test',
  originalKnowledge: { state: 'writer-owner' },
});
process.stdout.write('READY\n');
setTimeout(() => process.exit(0), 30_000);
