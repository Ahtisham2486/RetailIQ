import { answerQuestion } from '../services/assistant.service.js';

export const chat = async (req, res) => {
  // owner comes from the verified token (req.user), never from the request body
  const result = await answerQuestion(req.user._id, req.body?.message);
  res.json({ success: true, data: result });
};
