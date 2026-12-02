import { startConsumer } from './consumer.js'; startConsumer('operational').catch(e=>{console.error(e.message);process.exitCode=1;});
