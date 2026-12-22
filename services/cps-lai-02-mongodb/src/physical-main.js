import { startConsumer } from './consumer.js';
startConsumer('physical').catch(error => { console.error(error.message); process.exitCode = 1; });
