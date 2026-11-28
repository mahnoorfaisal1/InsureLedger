import serverless from 'serverless-http';
import { createApp } from '../../../api/src/app.js';

const app = createApp();
const handler = serverless(app);

export { handler };