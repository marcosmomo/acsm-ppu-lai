import { startConsumer } from './consumer.js'; startConsumer('ppu').catch(e=>{console.error(e.message);process.exitCode=1;});
