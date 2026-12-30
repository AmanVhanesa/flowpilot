import { parentPort, workerData } from 'node:worker_threads';
import { parsePage, type PageSource } from './parsePage.js';

parentPort!.postMessage(parsePage(workerData as PageSource));
