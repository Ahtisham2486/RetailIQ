import { useState } from 'react';
import { api } from '../api.js';
import { Badge } from '../components/Ui.jsx';

const SUGGESTIONS = ['What products may run out soon?', 'Which products are performing poorly?', 'What was my revenue last 30 days?',
  'Which category has the highest sales?', 'What are my top products?', 'What are the forecasts for next week?'];
const SOURCE = { DB: 'muted', CALCULATED: 'good', RULE: 'warn', ML_PREDICTION: 'ai' };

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
    <>
      <h2>Business assistant</h2>
      <p className="muted small">Answers come from your own data. Each fact is labelled: DB (stored), CALCULATED (our maths), RULE (business rule), ML_PREDICTION (model estimate).</p>
      <div className="chips">{SUGGESTIONS.map((s) => <button key={s} className="ghost" onClick={() => ask(s)}>{s}</button>)}</div>

      <div className="chat">
        {messages.map((m, i) => (
          <div key={i} className={`msg ${m.role}`}>
            <p className={m.error ? 'error' : ''}>{m.role === 'user' ? m.text : m.answer}</p>
            {m.role === 'bot' && !m.error && (
              <>
                <p className="small muted">Written by: {m.mode === 'llm' ? 'AI language model (numbers checked against the facts)' : 'template from your data'}</p>
                {m.facts.length > 0 && (
                  <details><summary>Facts used ({m.facts.length})</summary>
                    <table><tbody>{m.facts.map((f, j) => (
                      <tr key={j}><td>{f.label}</td><td>{String(f.value)}</td><td><Badge kind={SOURCE[f.source]}>{f.source}</Badge></td></tr>
                    ))}</tbody></table>
                  </details>
                )}
              </>
            )}
          </div>
        ))}
        {busy && <p className="muted">Thinking...</p>}
      </div>

      <form className="searchbar" onSubmit={(e) => { e.preventDefault(); ask(text); }}>
        <input placeholder="Ask about your store..." value={text} maxLength={500} onChange={(e) => setText(e.target.value)} />
        <button disabled={busy}>Ask</button>
      </form>
    </>
  );
}
