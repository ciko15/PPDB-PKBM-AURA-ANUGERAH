// Satu Serverless Function terpadu untuk semua endpoint data Copilot / komentar / riwayat baca.
// Menghemat kuota Serverless Function Vercel Hobby (maksimal 12).
import { handleCopilotApi } from '../server/copilot-api.js';

export default async function handler(req, res) {
  return handleCopilotApi(req, res);
}
