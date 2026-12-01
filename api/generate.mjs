import { handleVercelApi } from '../server/vercel.mjs';

export default function handler(req, res) {
  return handleVercelApi(req, res, '/api/generate');
}
