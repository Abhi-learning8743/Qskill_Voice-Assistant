import React, { useState, useEffect, useRef } from 'react';
import './App.css';

const ANTHROPIC_API = "https://api.anthropic.com/v1/messages";
const MODEL = "claude-sonnet-4-6";

export default function App() {
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      content: "Hi! I'm your personal assistant. I can check the weather, read the news, set reminders, and more. Try tapping a quick command above or ask me anything!"
    }
  ]);
  const [inputValue, setInputValue] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [ttsEnabled, setTtsEnabled] = useState(true);
  const [statusText, setStatusText] = useState('Ready');
  const [isListening, setIsListening] = useState(false);
  const [isTyping, setIsTyping] = useState(false);
  const [reminders, setReminders] = useState([]);
  const [speechSupported, setSpeechSupported] = useState(true);

  const recognitionRef = useRef(null);
  const chatBoxRef = useRef(null);
  const reminderCounterRef = useRef(0);

  const systemPrompt = `You are a helpful voice-activated personal assistant. Keep all responses concise (2-4 sentences max) since they'll be read aloud. 

You can help with:
- Weather: Provide a helpful, realistic response. You don't have real-time data but give friendly placeholder info and suggest they check a weather app for precision.
- News: Give a brief summary of what kind of news might be trending today (general topics, not specific headlines since you don't have real-time access). Mention 2-3 plausible general news categories.
- Reminders: When the user wants to set a reminder, respond with JSON ONLY in this exact format: {"action":"set_reminder","time":"HH:MM or descriptive time","label":"reminder text"}
- Time/date: Tell the current time or date.
- Jokes: Tell a short, clean joke.
- General questions: Answer helpfully and briefly.

For reminders, ONLY output the JSON object, nothing else. For all other responses, use plain conversational text without markdown.

Today's date: ${new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
Current time: ${new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}`;

  // Synchronize Speech Recognition Engine lifecycle on mount
  useEffect(() => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      setSpeechSupported(false);
      return;
    }

    const rec = new SR();
    rec.continuous = false;
    rec.interimResults = true;
    rec.lang = 'en-US';

    rec.onstart = () => {
      setIsRecording(true);
      setIsListening(true);
      setStatusText('Listening…');
    };

    rec.onresult = (e) => {
      const transcript = Array.from(e.results).map(r => r[0].transcript).join('');
      setInputValue(transcript);
      if (e.results[e.results.length - 1].isFinal) {
        stopMicInstance(rec);
        handleSendMessage(transcript);
      }
    };

    rec.onerror = (e) => {
      stopMicInstance(rec);
      if (e.error !== 'aborted') setStatusText('Mic error: ' + e.error);
    };

    rec.onend = () => {
      stopMicInstance(rec);
    };

    recognitionRef.current = rec;

    return () => {
      if (rec) {
        try { rec.abort(); } catch (err) {}
      }
    };
  }, []);

  // Force scroll target downward when new responses populate the stream
  useEffect(() => {
    if (chatBoxRef.current) {
      chatBoxRef.current.scrollTop = chatBoxRef.current.scrollHeight;
    }
  }, [messages, isTyping]);

  const stopMicInstance = (rec) => {
    setIsRecording(false);
    setIsListening(false);
    setStatusText('Ready');
    if (rec) {
      try { rec.stop(); } catch (err) {}
    }
  };

  const toggleMic = () => {
    if (!recognitionRef.current) return;
    if (isRecording) {
      stopMicInstance(recognitionRef.current);
    } else {
      recognitionRef.current.start();
    }
  };

  const fillInputAndSend = (text) => {
    setInputValue(text);
    handleSendMessage(text);
  };

  const toggleTTS = () => {
    const nextTts = !ttsEnabled;
    setTtsEnabled(nextTts);
    if (!nextTts && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
  };

  const speak = (text) => {
    if (!ttsEnabled || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const mapUtterance = new SpeechSynthesisUtterance(text);
    mapUtterance.rate = 0.95;
    mapUtterance.pitch = 1;
    mapUtterance.volume = 1;
    window.speechSynthesis.speak(mapUtterance);
  };

  const parseReminderTime = (timeStr) => {
    const now = new Date();
    timeStr = timeStr.toLowerCase().trim();

    const hm = timeStr.match(/(\d{1,2}):(\d{2})\s*(am|pm)?/i);
    if (hm) {
      let h = parseInt(hm[1]), m = parseInt(hm[2]);
      if (hm[3]) { 
        if (hm[3] === 'pm' && h < 12) h += 12; 
        if (hm[3] === 'am' && h === 12) h = 0; 
      }
      const d = new Date(); d.setHours(h, m, 0, 0);
      if (d < now) d.setDate(d.getDate() + 1);
      return d;
    }
    if (/in (\d+) min/i.test(timeStr)) {
      const m = parseInt(timeStr.match(/in (\d+) min/i)[1]);
      return new Date(now.getTime() + m * 60000);
    }
    if (/in (\d+) hour/i.test(timeStr)) {
      const h = parseInt(timeStr.match(/in (\d+) hour/i)[1]);
      return new Date(now.getTime() + h * 3600000);
    }
    if (timeStr.includes('noon')) { 
      const d = new Date(); d.setHours(12, 0, 0, 0); 
      return d; 
    }
    if (timeStr.includes('midnight')) { 
      const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + 1); 
      return d; 
    }
    return new Date(now.getTime() + 3600000);
  };

  const addReminder = (time, label) => {
    reminderCounterRef.current += 1;
    const id = reminderCounterRef.current;
    const fireAt = parseReminderTime(time);
    const displayTime = fireAt.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

    const msUntil = fireAt - Date.now();
    let timerId = null;

    if (msUntil > 0 && msUntil < 86400000) {
      timerId = setTimeout(() => {
        setMessages(prev => [...prev, { role: 'assistant', content: `Reminder triggered: ${label}` }]);
        speak(`Reminder: ${label}`);
        deleteReminder(id);
      }, msUntil);
    }

    setReminders(prev => [...prev, { id, label, time: displayTime, fireAt, timer: timerId }]);
    return displayTime;
  };

  const deleteReminder = (id) => {
    setReminders(prev => prev.filter(r => {
      if (r.id === id) {
        if (r.timer) clearTimeout(r.timer);
        return false;
      }
      return true;
    }));
  };

  const handleSendMessage = async (textOverride) => {
    const text = textOverride !== undefined ? textOverride.trim() : inputValue.trim();
    if (!text) return;

    setInputValue('');
    const baseHistory = [...messages, { role: 'user', content: text }];
    setMessages(baseHistory);
    setIsTyping(true);
    setStatusText('Thinking…');

    // Safe fallback retrieval from environment configurations
    const apiKey = import.meta.env.VITE_ANTHROPIC_API_KEY || "YOUR_API_KEY_HERE";

    try {
      const res = await fetch(ANTHROPIC_API, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json', 
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true' 
        },
        body: JSON.stringify({
          model: MODEL,
          max_tokens: 1000,
          system: systemPrompt,
          messages: baseHistory.map(m => ({ role: m.role, content: m.content }))
        })
      });

      const data = await res.json();
      setIsTyping(false);

      if (data.error) throw new Error(data.error.message);
      
      const reply = data.content.map(b => b.text || '').join('').trim();

      let parsed = null;
      try {
        const jsonStr = reply.match(/\{[\s\S]*\}/);
        if (jsonStr) parsed = JSON.parse(jsonStr[0]);
      } catch (e) {}

      if (parsed && parsed.action === 'set_reminder') {
        const displayTime = addReminder(parsed.time, parsed.label);
        const confirmMsg = `Got it! I'll remind you to "${parsed.label}" at ${displayTime}.`;
        setMessages([...baseHistory, { role: 'assistant', content: confirmMsg }]);
        speak(confirmMsg);
      } else {
        setMessages([...baseHistory, { role: 'assistant', content: reply }]);
        speak(reply);
      }
      setStatusText('Ready');
    } catch (err) {
      setIsTyping(false);
      const errMsg = 'Sorry, something went wrong. Please check your system configuration.';
      setMessages(prev => [...prev, { role: 'assistant', content: errMsg }]);
      speak(errMsg);
      setStatusText('Error — ready to retry');
      console.error(err);
    }
  };

  return (
    <div className="assistant-root">
      <div className="header">
        <div className="header-icon"><i className="ti ti-robot" aria-hidden="true"></i></div>
        <div>
          <h1>Voice Assistant</h1>
          <p>Say something or type a command below</p>
        </div>
      </div>

      {!speechSupported && (
        <div className="speech-unsupported">
          <i className="ti ti-info-circle" aria-hidden="true"></i> Your browser doesn't support speech recognition — type your commands instead.
        </div>
      )}

      <div className="skill-chips">
        <div className="chip" onClick={() => fillInputAndSend("What's the weather like?")}><i className="ti ti-cloud" aria-hidden="true"></i> Weather</div>
        <div className="chip" onClick={() => fillInputAndSend("Read me the latest news")}><i className="ti ti-newspaper" aria-hidden="true"></i> News</div>
        <div className="chip" onClick={() => fillInputAndSend("Set a reminder for 3pm to drink water")}><i className="ti ti-bell" aria-hidden="true"></i> Reminder</div>
        <div className="chip" onClick={() => fillInputAndSend("What time is it?")}><i className="ti ti-clock" aria-hidden="true"></i> Time</div>
        <div className="chip" onClick={() => fillInputAndSend("Tell me a joke")}><i className="ti ti-mood-happy" aria-hidden="true"></i> Joke</div>
        <div className="chip" onClick={() => fillInputAndSend("What can you do?")}><i className="ti ti-help" aria-hidden="true"></i> Help</div>
      </div>

      <div className="chat-box" ref={chatBoxRef} role="log" aria-live="polite">
        {messages.map((msg, idx) => (
          <div key={idx} className={`msg ${msg.role}`}>
            <div className="msg-avatar">
              <i className={`ti ${msg.role === 'user' ? 'ti-user' : 'ti-robot'}`} aria-hidden="true"></i>
            </div>
            <div className="msg-bubble">{msg.content}</div>
          </div>
        ))}
        {isTyping && (
          <div className="msg assistant">
            <div className="msg-avatar"><i className="ti ti-robot" aria-hidden="true"></i></div>
            <div className="msg-bubble typing">
              <span></span><span></span><span></span>
            </div>
          </div>
        )}
      </div>

      <div className="controls">
        <input 
          type="text" 
          className="text-input" 
          placeholder="Type a command or question…" 
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
        />
        <button 
          className={`btn mic-btn ${isRecording ? 'recording' : ''}`} 
          onClick={toggleMic}
          disabled={!speechSupported}
          title="Toggle voice input"
        >
          <i className={`ti ${isRecording ? 'ti-microphone-off' : 'ti-microphone'}`} aria-hidden="true"></i>
        </button>
        <button className="btn primary" onClick={() => handleSendMessage()}>
          <i className="ti ti-send" aria-hidden="true"></i> Send
        </button>
      </div>

      <div className="tts-bar">
        <span className="tts-label">Read responses aloud</span>
        <div className="tts-toggle" onClick={toggleTTS} role="switch" aria-checked={ttsEnabled}>
          <div className={`toggle-switch ${ttsEnabled ? 'on' : ''}`}><div className="toggle-knob"></div></div>
          <span style={{ fontSize: '12px', color: '#666' }}>{ttsEnabled ? 'On' : 'Off'}</span>
        </div>
      </div>

      <div className="status-bar">
        <div className={`status-dot ${isListening ? 'listening' : ''}`}></div>
        <span>{statusText}</span>
      </div>

      <div className="reminders-panel">
        <h3><i className="ti ti-bell" aria-hidden="true"></i> Active Reminders</h3>
        <div className="reminders-list">
          {reminders.length === 0 ? (
            <div className="no-reminders">No active reminders yet</div>
          ) : (
            reminders.map(r => (
              <div key={r.id} className="reminder-item">
                <span className="ri-time"><i className="ti ti-clock" aria-hidden="true"></i> {r.time}</span>
                <span className="ri-label">{r.label}</span>
                <span className="ri-del" onClick={() => deleteReminder(r.id)} role="button" aria-label="Delete reminder"><i className="ti ti-x" aria-hidden="true"></i></span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}