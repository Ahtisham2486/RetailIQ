import { useState } from 'react';
import { api } from '../api.js';
import { Badge } from '../components/Ui.jsx';

const SUGGESTIONS = ['What products may run out soon?', 'Which products are performing poorly?', 'What was my revenue last 30 days?',
  'Which category has the highest sales?', 'What are my top products?', 'What are the forecasts for next week?'];
const SOURCE = { DB: 'muted', CALCULATED: 'good', RULE: 'warn', ML_PREDICTION: 'ai' };

function answerPoints(answer) {
  const explicit = answer
    .split(/\n+/)
    .map((line) => line.replace(/^\s*(?:[-*•]\s*|\d+[.)]\s*)/, '').trim())
    .filter(Boolean);
  if (explicit.length > 1) return explicit;
  return answer
    .split(/(?<=[.!?])\s+(?=[A-Z])/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function AssistantAnswer({ message }) {
  const points = answerPoints(message.answer || '');
  const facts = (message.facts || []).filter((fact, index, all) =>
    all.findIndex((item) => item.label === fact.label && item.value === fact.value && item.source === fact.source) === index
  );

  return (
    <div className={`msg ${message.role}`}>
      {message.role === 'user' ? (
        <p>{message.text}</p>
      ) : (
        <>
          {message.error ? (
            <p className="error">{message.answer}</p>
          ) : (
            <>
              <div className="assistant-answer-heading">
                <span>Decision summary</span>
                <Badge kind={message.mode === 'llm' ? 'ai' : 'muted'}>
                  {message.mode === 'llm' ? 'AI-assisted' : 'From your data'}
                </Badge>
              </div>
              {points.length > 1 ? (
                <ul className="assistant-answer">{points.map((point, index) => <li key={index}>{point}</li>)}</ul>
              ) : (
                <p className="assistant-answer-text">{points[0] || message.answer}</p>
              )}
              {facts.length > 0 && (
                <details className="assistant-facts">
                  <summary>Evidence used ({facts.length})</summary>
                  <table>
                    <tbody>{facts.map((fact, index) => (
                      <tr key={`${fact.label}-${index}`}>
                        <td>{fact.label}</td>
                        <td>{String(fact.value)}</td>
                        <td><Badge kind={SOURCE[fact.source]}>{fact.source}</Badge></td>
                      </tr>
                    ))}</tbody>
                  </table>
                </details>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

export default function Assistant() {
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  const ask = async (question) => {
    if (!question.trim() || busy) return;
    setMessages((m) => [...m, { role: 'user', text: question }]);
    setText(''); setBusy(true);
    try {
      const r = await api('/assistant/chat', { method: 'POST', body: { message: question } });
      setMessages((m) => [...m, { role: 'bot', ...r }]);
    } catch (err) {
      setMessages((m) => [...m, { role: 'bot', answer: err.message, error: true, facts: [] }]);
    } finally { setBusy(false); }
  };

  return (
    <div className="assistant-page">
      <div className="assistant-heading">
        <div>
          <p className="eyebrow">Retail intelligence</p>
          <h2>Business assistant</h2>
          <p className="muted">Turn store data into clear, prioritized actions.</p>
        </div>
        <div className="assistant-trust"><strong>Data-grounded</strong><span>DB · calculated · rule · forecast</span></div>
      </div>
      <section className="assistant-prompts">
        <div className="assistant-prompts-heading"><strong>Try a decision</strong><span>Tap to ask</span></div>
        <div className="chips">{SUGGESTIONS.map((s) => <button key={s} className="ghost" onClick={() => ask(s)}>{s}</button>)}</div>
      </section>

      <div className="chat">
        {messages.length === 0 && (
          <div className="assistant-empty">
            <strong>Ask about a risk, trend, or next move.</strong>
            <span>Answers are based on the store data available in your account.</span>
          </div>
        )}
        {messages.map((m, i) => <AssistantAnswer key={i} message={m} />)}
        {busy && <div className="assistant-thinking">Analyzing store data<span>...</span></div>}
      </div>

      <form className="assistant-composer" onSubmit={(e) => { e.preventDefault(); ask(text); }}>
        <input aria-label="Ask the business assistant" placeholder="Ask about your store..." value={text} maxLength={500} onChange={(e) => setText(e.target.value)} />
        <button disabled={busy || !text.trim()}>{busy ? 'Thinking...' : 'Ask assistant'}</button>
      </form>
    </div>
  );
}
