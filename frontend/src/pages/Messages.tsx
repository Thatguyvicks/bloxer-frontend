import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, MessageCircle, Send, Users } from 'lucide-react';
import type { ConversationDTO, DirectMessageDTO } from '../lib/types';
import { fetchConversations, fetchDirectMessages, sendDirectMessage } from '../lib/endpoints';
import { Avatar, Button, Card, EmptyState, Input } from '../components/ui';
import { toast } from '../store/ui';

const messageTime = (value: string) => new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date(value));

export default function MessagesPage() {
  const { friendId } = useParams();
  const navigate = useNavigate();
  const [conversations, setConversations] = useState<ConversationDTO[]>([]);
  const [friend, setFriend] = useState<ConversationDTO['friend'] | null>(null);
  const [messages, setMessages] = useState<DirectMessageDTO[]>([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const loadConversations = useCallback(async () => {
    try { setConversations((await fetchConversations()).items); }
    catch (error) { toast.error('Could not load conversations', error instanceof Error ? error.message : undefined); }
    finally { setLoading(false); }
  }, []);

  const loadThread = useCallback(async (id: string) => {
    try {
      const result = await fetchDirectMessages(id);
      setFriend(result.friend);
      setMessages(result.items);
    } catch (error) {
      setFriend(null);
      toast.error('Could not load messages', error instanceof Error ? error.message : undefined);
    }
  }, []);

  useEffect(() => { void loadConversations(); const timer = window.setInterval(() => void loadConversations(), 12_000); return () => window.clearInterval(timer); }, [loadConversations]);
  useEffect(() => {
    setFriend(null);
    setMessages([]);
    if (!friendId) return;
    void loadThread(friendId);
    const timer = window.setInterval(() => void loadThread(friendId), 4_000);
    const onRealtimeMessage = (event: Event) => {
      const link = (event as CustomEvent<{ link?: string }>).detail?.link;
      if (link?.endsWith(`/messages/${friendId}`)) { void loadThread(friendId); void loadConversations(); }
    };
    window.addEventListener('bloxer:direct-message', onRealtimeMessage);
    return () => { window.clearInterval(timer); window.removeEventListener('bloxer:direct-message', onRealtimeMessage); };
  }, [friendId, loadThread, loadConversations]);
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [messages]);

  const selected = useMemo(() => conversations.find((item) => item.friend.id === friendId)?.friend, [conversations, friendId]);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const body = draft.trim();
    if (!body || !friendId || sending) return;
    setSending(true);
    setDraft('');
    try {
      await sendDirectMessage(friendId, body);
      await Promise.all([loadThread(friendId), loadConversations()]);
    } catch (error) {
      setDraft(body);
      toast.error('Message could not be sent', error instanceof Error ? error.message : undefined);
    } finally { setSending(false); }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-4 sm:px-6 sm:py-6">
      <header className="mb-4"><h1 className="page-title">Messages</h1><p className="mt-1 text-sm text-white/50">Private messages are available between friends.</p></header>
      <Card className="grid min-h-[min(72vh,680px)] overflow-hidden p-0 md:grid-cols-[18rem_minmax(0,1fr)]">
        <aside className={`${friendId ? 'hidden md:block' : ''} border-b border-white/10 md:border-b-0 md:border-r`}>
          <div className="border-b border-white/10 px-4 py-3 text-sm font-semibold">Friends</div>
          {loading ? <div className="space-y-2 p-3">{Array.from({ length: 5 }, (_, index) => <div key={index} className="skeleton h-14 rounded-lg" />)}</div> : conversations.length ? (
            <div className="max-h-[60vh] space-y-1 overflow-y-auto p-2">{conversations.map((item) => <button key={item.friend.id} onClick={() => navigate(`/messages/${item.friend.id}`)} className={`flex w-full items-center gap-3 rounded-lg p-2.5 text-left transition ${friendId === item.friend.id ? 'bg-accent/15' : 'hover:bg-white/[0.05]'}`}><Avatar src={item.friend.avatar} name={item.friend.displayName} size={38} /><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{item.friend.displayName}</span><span className="block truncate text-xs text-white/45">{item.latest ? `${item.latest.mine ? 'You: ' : ''}${item.latest.body}` : 'Start a conversation'}</span></span>{item.latest && <span className="shrink-0 text-[10px] text-white/35">{messageTime(item.latest.createdAt)}</span>}</button>)}</div>
          ) : <div className="p-5"><EmptyState icon={<Users className="h-5 w-5" />} title="No friends yet" description="Add friends to start a private conversation." action={<Link to="/friends"><Button size="sm">Find friends</Button></Link>} /></div>}
        </aside>
        <section className={`${friendId ? 'flex' : 'hidden md:flex'} min-h-[min(72vh,680px)] flex-col`}>
          {friendId && friend ? <>
            <header className="flex items-center gap-3 border-b border-white/10 px-4 py-3"><button className="md:hidden" aria-label="Back to conversations" onClick={() => navigate('/messages')}><ArrowLeft className="h-5 w-5" /></button><Avatar src={friend.avatar} name={friend.displayName} size={36} /><div className="min-w-0"><Link to={`/profile/${friend.username}`} className="truncate text-sm font-semibold hover:text-accent">{friend.displayName}</Link><div className="text-xs text-white/40">@{friend.username}</div></div></header>
            <div className="flex-1 space-y-3 overflow-y-auto p-4">{messages.map((message) => { const mine = message.senderId !== friend.id; return <div key={message.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}><div className={`max-w-[85%] rounded-2xl px-3.5 py-2 ${mine ? 'rounded-br-sm bg-accent text-white' : 'rounded-bl-sm bg-white/[0.07]'}`}><p className="whitespace-pre-wrap break-words text-sm">{message.body}</p><time className={`mt-1 block text-right text-[10px] ${mine ? 'text-white/65' : 'text-white/40'}`}>{messageTime(message.createdAt)}</time></div></div>; })}<div ref={bottomRef} /></div>
            <form onSubmit={(event) => void submit(event)} className="flex gap-2 border-t border-white/10 p-3"><Input value={draft} onChange={(event) => setDraft(event.target.value.slice(0, 1000))} placeholder="Write a message…" aria-label="Message" maxLength={1000} /><Button type="submit" aria-label="Send message" loading={sending} disabled={!draft.trim()}><Send className="h-4 w-4" /></Button></form>
          </> : friendId && !loading ? <div className="flex flex-1 items-center justify-center p-6 text-center text-sm text-white/50"><MessageCircle className="mr-2 h-5 w-5" />Loading conversation…</div> : <div className="hidden flex-1 flex-col items-center justify-center text-center text-white/45 md:flex"><MessageCircle className="mb-3 h-8 w-8" /><p className="text-sm">Choose a friend to open a conversation</p></div>}
        </section>
      </Card>
    </div>
  );
}
