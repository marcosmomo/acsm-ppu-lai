import { startConsumer } from './consumer.js'; startConsumer('cognitive').catch(e=>{console.error(e.message);process.exitCode=1;});
