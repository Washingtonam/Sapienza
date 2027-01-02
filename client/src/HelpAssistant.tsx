import {AssistantReply,styles,type Style} from './AssistantReply';
import {createPortal} from 'react-dom';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { helpChat, type HelpChatResponse } from './api';
import { buildSupportWhatsAppUrl } from './contact-links';
import './help-assistant.css';

type ChatMessage = {
  role: 'assistant' | 'user';
  answer: string;
  sources?: HelpChatResponse['sources'];
  kind?: HelpChatResponse['kind'];
  aiAssisted?: boolean;
  retryQuestion?: string;
  supportWhatsAppUrl?: string;
};

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : 'Assistant is unavailable. Please try again.';
}

export function HelpAssistant({userId,roles,permissions,slot}:{userId:string;roles:string[];permissions:string[];slot?:HTMLElement|null}) {
  const styleKey='sms.assistant.style.'+userId
  const [style,choose]=useState<Style>(()=>{
    const stored=localStorage.getItem(styleKey)
    return stored==='Coach'||stored==='Direct'?stored:'Friendly'
  })
  const history = useRef<HTMLDivElement>(null);
  const prompts=[
    ...(permissions.includes('reports:read')&&roles.some(role=>['super_admin','admin'].includes(role))?['How do I use the dashboard?']:[]),
    'Where should I start?',
    ...(permissions.includes('academics:manage')?['How do I view classes?','How do I change a class teacher?','How do I plan the weekly timetable?']:[]),
    ...(permissions.includes('admissions:manage')?['How do I review admissions?']:[]),
    ...(permissions.includes('guardians:manage')?['How do I link a parent to a student?']:[]),
    ...(permissions.includes('academics:enroll')?['How do I upload a student roster?']:[]),
    ...(permissions.includes('finance:manage')?['How do I plan fees?','How do I record a payment?']:[]),
    ...(roles.includes('teacher')?['How do I take attendance?','How do I record grades?']:[]),
    ...(roles.includes('school_nurse')?['How do I record a clinic visit?']:[]),
    ...(roles.includes('student')?['How do I submit an assignment?','Where are my results?']:[]),
    ...(roles.includes('parent')?['Where are my linked children?']:[]),
    ...(roles.some(r=>['student','parent'].includes(r))?['How do I check school fees?']:[]),
    ...(roles.includes('pta_executive')?['How do I review assigned concerns?']:[])
  ].slice(0,5);
  const location = useLocation();
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [retryQuestion, setRetryQuestion] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    if(!window.matchMedia('(pointer: coarse)').matches)inputRef.current?.focus();
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [open]);

  useEffect(()=>{
    const box=history.current;
    if(open&&box&&messages.length)box.lastElementChild?.scrollIntoView({block:'nearest'});
  },[messages,open,loading]);
  async function ask(value: string, retry = false) {
    const trimmed = value.trim();
    if (!trimmed || loading) return;
    setError('');
    setLoading(true);
    if (!retry) {
      setMessages((current) => [...current, { role: 'user', answer: trimmed }]);
      setQuestion('');
    }
    try {
      const response = await helpChat(trimmed, location.pathname);
      const supportWhatsAppUrl = ['support', 'ai-limited', 'ai-unavailable'].includes(response.kind)
        ? buildSupportWhatsAppUrl(trimmed)
        : null;
      setMessages((current) => [...current, {
        role: 'assistant',
        answer: response.answer,
        sources: response.sources,
        kind: response.kind,
        aiAssisted: response.aiAssisted,
        ...(supportWhatsAppUrl ? { supportWhatsAppUrl } : {}),
        ...(response.kind === 'ai-unavailable' ? { retryQuestion: trimmed } : {})
      }]);
      setRetryQuestion(response.kind === 'ai-unavailable' ? trimmed : '');
    } catch (requestError) {
      setError(messageOf(requestError));
      setRetryQuestion(trimmed);
    } finally {
      setLoading(false);
    }
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void ask(question);
  }

  function openSource(href: string) {
    setOpen(false);
    navigate(href);
  }

  const toggleRef=useRef<HTMLButtonElement>(null);
  const toggle=<button ref={toggleRef} className="help-assistant-toggle" type="button" aria-expanded={open} aria-controls="help-assistant-panel" onClick={() => setOpen((current) => !current)}>
      <span aria-hidden="true">✦</span> Assistant
    </button>;
  return <div className="help-assistant">
    <section hidden={!open} style={open ? undefined : {display:"none"}} className="help-assistant-panel" id="help-assistant-panel" role="dialog" aria-modal="false" aria-labelledby="help-assistant-title">
      <header className="help-assistant-header">
        <div><small>MARTHINGTON SMS</small><h2 id="help-assistant-title">Assistant</h2></div>
        <button type="button" aria-label="Minimize Assistant" title="Minimize Assistant" onClick={() => {setOpen(false); toggleRef.current?.focus();}}>−</button>
      </header>
      <div className="assistant-styles" role="group" aria-label="Assistant personality">
        {(Object.keys(styles) as Style[]).map(name=><button key={name} type="button" aria-pressed={style===name} onClick={()=>{choose(name);localStorage.setItem(styleKey,name)}}>{name}</button>)}
      </div>
      <div ref={history} className="help-assistant-messages" aria-live="polite" aria-relevant="additions">
        {!messages.length && <p className="help-assistant-welcome">{styles[style]}</p>}
        {!messages.length&&<div className="help-starters">{prompts.map(q=><button key={q} type="button" disabled={loading} onClick={()=>void ask(q)}>{q}</button>)}</div>}
        {messages.map((message, index) => <article className={`help-assistant-message help-assistant-${message.role}`} key={`${message.role}-${index}`}>
          {message.role === 'assistant' && message.kind && <small className="help-assistant-kind">
            {message.kind === 'verified'
              ? message.aiAssisted ? 'Verified guidance · AI-assisted selection' : 'Verified guidance'
              : message.kind === 'data' ? 'Verified data summary'
                : message.kind === 'ai-limited' ? 'AI limit reached'
                  : message.kind === 'ai-unavailable' ? 'AI temporarily unavailable' : 'Support'}
          </small>}
          {message.kind==='verified' ? <AssistantReply style={style} answer={message.answer}/> : <p>{message.answer}</p>}
          {message.role === 'assistant' && message.retryQuestion && <button type="button" onClick={() => void ask(message.retryQuestion ?? '', true)} disabled={loading}>
            Try AI again
          </button>}
          {message.role === 'assistant' && message.supportWhatsAppUrl && <div className="help-assistant-whatsapp">
            <a href={message.supportWhatsAppUrl} target="_blank" rel="noreferrer">
              Message Support on WhatsApp
            </a>
            <small>Opens an editable draft with only your latest question. Review it and remove names, IDs, passwords, or other sensitive details before sending. WhatsApp will not send it until you press Send.</small>
          </div>}
          {message.sources?.map((source) => <button className="help-assistant-source" key={`${source.title}-${source.href}`} type="button" onClick={() => openSource(source.href)}>
            Open {source.title} <span aria-hidden="true">→</span>
          </button>)}
        </article>)}
        {loading && <p className="help-assistant-status" role="status">Finding verified instructions…</p>}
        {error && <div className="help-assistant-error" role="alert">
          <p>{error}</p>
          {retryQuestion && <button type="button" onClick={() => void ask(retryQuestion, true)} disabled={loading}>Try again</button>}
        </div>}
      </div>
      <form className="help-assistant-form" onSubmit={submit}>
        <label className="help-assistant-sr-only" htmlFor="help-assistant-question">Ask a question about using the platform</label>
        <input
          id="help-assistant-question"
          ref={inputRef}
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          placeholder="Ask Assistant…"
          maxLength={1000}
          disabled={loading}
        />
        <button type="submit" disabled={loading || question.trim().length < 2}>{loading ? '…' : 'Send'}</button>
      </form>
      <p className="help-assistant-support">{messages.length>0&&<button type="button" disabled={loading} onClick={()=>{setMessages([]);setError('');setRetryQuestion('');}}>Start again</button>} <Link to="/support" onClick={() => setOpen(false)}>Contact Support</Link></p>
    </section>
    {slot?createPortal(toggle,slot):toggle}
  </div>;
}
