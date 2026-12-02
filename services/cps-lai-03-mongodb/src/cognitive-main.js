import { startConsumer } from './consumer.js';startConsumer('cognitive').catch((error)=>{console.error(error.message);process.exitCode=1;});
