import { startConsumer } from './consumer.js';startConsumer('ppu').catch((error)=>{console.error(error.message);process.exitCode=1;});
