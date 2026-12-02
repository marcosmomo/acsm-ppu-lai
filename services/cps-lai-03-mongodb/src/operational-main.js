import { startConsumer } from './consumer.js';startConsumer('operational').catch((error)=>{console.error(error.message);process.exitCode=1;});
