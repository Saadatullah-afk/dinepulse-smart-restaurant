import { createApp } from '../src/app.js';

let cachedApp = null;

function getApp() {
  if (!cachedApp) {
    cachedApp = createApp();
  }
  return cachedApp;
}

export default async function handler(req, res) {
  const app = getApp();
  return app.handler(req, res);
}
