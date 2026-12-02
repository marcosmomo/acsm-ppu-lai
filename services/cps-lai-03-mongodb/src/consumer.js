import { startConfiguredConsumer } from '../../cps-lai-mongodb-common/consumer.js';
import { loadConfig } from './config.js';import { contract } from './index.js';
export const startConsumer=(kind,config=loadConfig(),dependencies={})=>startConfiguredConsumer(kind,{config,contract,dependencies});
