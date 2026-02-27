
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useSearchParams, Link, useNavigate } from 'react-router-dom';
import { Send, ArrowLeft, User, EyeOff, Trash2, Loader2, AlertTriangle, X, MessageCircle as MessageCircleIcon, Sparkles } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { useUser } from '../context/UserContext';
import { db } from '../services/db';
import { Conversation, Message, DEFAULT_AVATAR_URL } from '../data/mock';
import { supabase } from '../lib/supabase';
import ConfirmationModal from '../components/ConfirmationModal';

export default function Messages() {
  const { currentUser } = useUser();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const startChatWith = searchParams.get('new');

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [newMessage, setNewMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [chatLoading, setChatLoading] = useState(false);
  const [participantDetails, setParticipantDetails] = useState<Record<string, any>>({});
  const [dbError, setDbError] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'connections' | 'other'>('connections');
  const [conversationToDelete, setConversationToDelete] = useState<string | null>(null);
  
  const [startChatTargetId, setStartChatTargetId] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const activeConvRef = useRef<string | null>(null);
  const messagesCountRef = useRef<number>(0);

  // Track active conversation and message count in refs to avoid stale closures in listeners
  useEffect(() => {
    activeConvRef.current = activeConversationId;
    messagesCountRef.current = messages.length;
  }, [activeConversationId, messages.length]);

  // Load conversation list
  const loadConversations = useCallback(async (isInitial = false) => {
    if (!currentUser) return;
    if (isInitial) setLoading(true);
    try {
      const data = await db.chat.getConversations(currentUser.id);
      const details: Record<string, any> = {};
      data.forEach(c => {
          const profiles = (c as any)._participantProfiles;
          if (profiles) {
              profiles.forEach((p: any) => {
                  if (p && !details[p.id]) {
                      details[p.id] = {
                          id: p.id,
                          name: p.full_name || p.name,
                          avatar: p.avatar || p.avatar_url || DEFAULT_AVATAR_URL,
                          username: p.username || p.name?.toLowerCase().replace(/\s/g, '_')
                      };
                  }
              });
          }
      });
      setParticipantDetails(prev => ({ ...prev, ...details }));
      setConversations(data.sort((a, b) => b.lastMessageTimestamp - a.lastMessageTimestamp));
    } catch (error: any) {
      console.error("Failed to load conversations", error);
      setDbError(error.message || "An error occurred while loading messages.");
    } finally {
      if (isInitial) setLoading(false);
    }
  }, [currentUser]);

  // Initial setup and new chat logic
  useEffect(() => {
    if (!currentUser) return;
    const init = async () => {
        if (startChatWith && startChatWith !== currentUser.id) {
            setLoading(true);
            setStartChatTargetId(startChatWith);
            try {
                // Ensure target profile is in details
                const targetProfile = await db.users.getFullProfile(startChatWith);
                if (targetProfile) setParticipantDetails(prev => ({ ...prev, [startChatWith]: targetProfile }));
                
                const existingId = await db.chat.startConversation(currentUser.id, startChatWith);
                if (existingId) {
                    setActiveConversationId(existingId);
                    const isConnection = currentUser.followingIds?.some(id => id === startChatWith || id === `pending:${startChatWith}`);
                    setActiveTab(isConnection ? 'connections' : 'other');
                    navigate('/messages', { replace: true });
                }
            } catch (e: any) {
                setDbError(e.message || "Failed to start conversation.");
            } finally {
                await loadConversations();
                setLoading(false);
            }
        } else {
            loadConversations(true);
        }
    };
    init();
  }, [currentUser, startChatWith, navigate, loadConversations]);

  // Realtime subscription for new messages
  useEffect(() => {
    if (!currentUser) return;
    const channel = supabase
      .channel('public:messages_realtime_page')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, async (payload) => {
          const newMsgRaw = payload.new as any;
          const convId = newMsgRaw.conversation_id;
          const currentActiveId = activeConvRef.current;

          // Performance Fix: Instead of full refetch, update conversation list optimistically
          setConversations(prev => {
              const convIndex = prev.findIndex(c => c.id === convId);
              if (convIndex > -1) {
                  const updatedConv = {
                      ...prev[convIndex],
                      lastMessage: newMsgRaw.content,
                      lastMessageTimestamp: new Date(newMsgRaw.created_at).getTime(),
                      unreadCount: newMsgRaw.sender_id !== currentUser.id ? (prev[convIndex].unreadCount || 0) + 1 : prev[convIndex].unreadCount,
                      isHidden: false // Un-hide if a new message arrives
                  };
                  const rest = prev.filter(c => c.id !== convId);
                  return [updatedConv, ...rest].sort((a, b) => b.lastMessageTimestamp - a.lastMessageTimestamp);
              }
              // If conversation is new, a full refresh is needed, but this is rare
              loadConversations();
              return prev;
          });

          if (currentActiveId === convId) {
             const newMsgFormatted: Message = {
                id: newMsgRaw.id,
                senderId: newMsgRaw.sender_id,
                text: newMsgRaw.content,
                timestamp: new Date(newMsgRaw.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                timestampRaw: new Date(newMsgRaw.created_at).getTime(),
                isRead: newMsgRaw.is_read
             };
             
             setMessages((prev) => {
                 if (prev.some(m => m.id === newMsgRaw.id)) return prev;
                 const filtered = prev.filter(m => {
                    const isOptimistic = m.id.startsWith('temp-');
                    const isFromMe = m.senderId === currentUser.id;
                    const textMatches = m.text === newMsgFormatted.text;
                    return !(isOptimistic && isFromMe && textMatches);
                 });
                 return [...filtered, newMsgFormatted].sort((a, b) => a.timestampRaw - b.timestampRaw);
             });
             
             if (newMsgRaw.sender_id !== currentUser.id) {
                 db.chat.markAsRead(convId, currentUser.id);
             }
          }
      })
      .subscribe();
      
    return () => { supabase.removeChannel(channel); };
  }, [currentUser, loadConversations]);

  // Mark conversation as read when it becomes active
  useEffect(() => {
    if (activeConversationId && currentUser) {
        db.chat.markAsRead(activeConversationId, currentUser.id);
        setConversations(prev => prev.map(c => 
            c.id === activeConversationId ? { ...c, unreadCount: 0 } : c
        ));
    }
  }, [activeConversationId, currentUser]);

  // Load full message history when active conversation changes
  useEffect(() => {
    if (!activeConversationId) {
        setMessages([]);
        return;
    }
    
    setChatLoading(true);
    db.chat.getMessages(activeConversationId).then(msgs => {
        const extraProfiles: Record<string, any> = {};
        msgs.forEach((m: any) => {
            if (m._senderProfile && !participantDetails[m.senderId]) {
                extraProfiles[m.senderId] = {
                    id: m._senderProfile.id,
                    name: m._senderProfile.full_name,
                    avatar: m._senderProfile.avatar_url || DEFAULT_AVATAR_URL,
                    username: m._senderProfile.username
                };
            }
        });
        if (Object.keys(extraProfiles).length > 0) {
            setParticipantDetails(prev => ({ ...prev, ...extraProfiles }));
        }

        setMessages(msgs.sort((a, b) => a.timestampRaw - b.timestampRaw));
        setChatLoading(false);
    }).catch(err => {
        console.error("Failed to load messages", err);
        setChatLoading(false);
    });
  }, [activeConversationId, participantDetails]);

  // Auto-scroll to bottom
  useEffect(() => {
    if (messagesEndRef.current) {
        messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages]);

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMessage.trim() || !activeConversationId || !currentUser) return;
    
    const text = newMessage.trim();
    setNewMessage(''); 
    setSendError(null);
    
    const now = Date.now();
    const optimisticMsg: Message = {
        id: `temp-${now}`,
        senderId: currentUser.id,
        text,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        timestampRaw: now,
        isRead: false
    };

    setMessages(prev => [...prev, optimisticMsg].sort((a, b) => a.timestampRaw - b.timestampRaw));
    
    setConversations(prev => {
        const updated = prev.map(c => 
            c.id === activeConversationId 
            ? { ...c, lastMessage: text, lastMessageTimestamp: now, isHidden: false } 
            : c
        );
        return [...updated].sort((a, b) => b.lastMessageTimestamp - a.lastMessageTimestamp);
    });

    try {
        await db.chat.sendMessage(activeConversationId, currentUser.id, text);
    } catch (error: any) {
        console.error("Message send failed:", error);
        setMessages(prev => prev.filter(m => m.id !== optimisticMsg.id));
        setNewMessage(text); 
        setSendError(error.message || "Message delivery failed. Please try again.");
    }
  };

  const handleHideConversation = async () => {
    if (!activeConversationId || !currentUser) return;
    try {
        await db.chat.hideConversation(currentUser.id, activeConversationId);
        setConversations(prev => prev.map(c => c.id === activeConversationId ? { ...c, isHidden: true } : c));
        setActiveConversationId(null);
    } catch (e) {
        console.error("Failed to hide conversation", e);
    }
  };

  const handleDeleteConversation = async () => {
    if (!activeConversationId || !currentUser) return;
    setConversationToDelete(activeConversationId);
  };

  const confirmDeleteConversation = async () => {
    if (!conversationToDelete || !currentUser) return;
    try {
        await db.chat.deleteConversation(currentUser.id, conversationToDelete);
        setConversations(prev => prev.filter(c => c.id !== conversationToDelete));
        setActiveConversationId(null);
        setConversationToDelete(null);
    } catch (e) {
        console.error("Failed to delete conversation", e);
    }
  };

  const getOtherUser = (conv: Conversation) => {
      const otherId = conv.participants.find(p => p !== currentUser?.id);
      
      if (!otherId) return { id: '', name: 'Artist', avatar: DEFAULT_AVATAR_URL, username: 'artist' };
      
      const details = participantDetails[otherId];
      if (details) return details;
      
      return { id: otherId, name: 'Artist', avatar: DEFAULT_AVATAR_URL, username: 'artist' };
  };

  const filteredConversations = conversations
    .filter(conv => {
        if (conv.isHidden) return false;
        const otherUser = getOtherUser(conv);
        const isConnection = currentUser?.followingIds?.some(id => id === otherUser.id || id === `pending:${otherUser.id}`);
        return activeTab === 'connections' ? isConnection : !isConnection;
    });

  return (
    <div className="max-w-7xl mx-auto h-[calc(100vh-64px)] bg-white flex overflow-hidden border-x border-gray-200 shadow-xl mt-0 md:mt-0">
      {/* Inbox Sidebar */}
      <div className={`${activeConversationId ? 'hidden md:flex' : 'flex'} w-full md:w-[380px] flex-col border-r border-gray-200`}>
        <div className="p-6 border-b border-gray-200">
          <h1 className="text-2xl font-black text-gray-900 mb-6 tracking-tighter">Inbox</h1>
          <div className="flex bg-gray-100 p-1 rounded-2xl">
              <button onClick={() => setActiveTab('connections')} className={`flex-1 text-sm font-bold py-2 rounded-xl transition-all ${activeTab === 'connections' ? 'bg-white text-purple-700 shadow-sm' : 'text-gray-500 hover:bg-gray-200'}`}>Connections</button>
              <button onClick={() => setActiveTab('other')} className={`flex-1 text-sm font-bold py-2 rounded-xl transition-all ${activeTab === 'other' ? 'bg-white text-purple-700 shadow-sm' : 'text-gray-500 hover:bg-gray-200'}`}>Requests</button>
          </div>
        </div>
        
        <div className="flex-1 overflow-y-auto scrollbar-hide">
          {loading && conversations.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-gray-400 gap-4"><Loader2 className="animate-spin text-purple-600" /></div>
          ) : filteredConversations.length > 0 ? (
            filteredConversations.map(conv => {
              const other = getOtherUser(conv);
              return (
                <div key={conv.id} className={`p-4 flex items-start gap-3 cursor-pointer hover:bg-gray-50 group relative transition-all ${activeConversationId === conv.id ? 'bg-purple-50' : ''}`} onClick={() => setActiveConversationId(conv.id)}>
                    <div className="w-12 h-12 rounded-xl overflow-hidden bg-gray-100 flex-shrink-0 border border-gray-200 shadow-sm">
                        <img 
                            src={other.avatar} 
                            onError={(e) => { (e.target as HTMLImageElement).src = `https://ui-avatars.com/api/?name=${encodeURIComponent(other.name)}&background=6b46c1&color=fff`; }} 
                            className="w-full h-full object-cover" 
                            alt={other.username} 
                        />
                    </div>
                    <div className="flex-1 min-w-0">
                        <div className="flex justify-between items-baseline mb-0.5">
                            <h3 className="text-sm font-bold text-gray-900 truncate">{other.username}</h3>
                        </div>
                        <p className={`text-xs truncate ${conv.unreadCount > 0 ? 'font-black text-purple-700' : 'text-gray-500'}`}>
                            {conv.lastMessage || 'Open to start chatting'}
                        </p>
                    </div>
                    {conv.unreadCount > 0 && (
                        <span className="w-5 h-5 bg-purple-600 text-white text-[10px] rounded-full flex items-center justify-center font-bold flex-shrink-0 shadow-lg animate-pulse">
                            {conv.unreadCount}
                        </span>
                    )}
                </div>
              );
            })
          ) : (
            <div className="flex flex-col items-center justify-center h-full text-center p-10 opacity-40">
                <MessageCircleIcon className="w-12 h-12 text-gray-300 mb-4" />
                <h3 className="font-bold text-gray-900 text-lg">Your gallery is quiet</h3>
                <p className="text-sm text-gray-500 mt-1">Connect with other artists to start chatting.</p>
            </div>
          )}
        </div>
      </div>

      {/* Chat History Viewport */}
      <div className={`${!activeConversationId ? 'hidden md:flex' : 'flex'} flex-1 flex-col bg-white`}>
        {activeConversationId ? (
            <>
                {/* Chat Header */}
                <div className="p-4 bg-white border-b border-gray-100 flex items-center justify-between shadow-sm z-10 sticky top-0">
                    <div className="flex items-center gap-4">
                        <button className="md:hidden p-2 rounded-full hover:bg-gray-100" onClick={() => setActiveConversationId(null)}>
                            <ArrowLeft className="w-6 h-6 text-gray-500" />
                        </button>
                        {(() => {
                            const conv = conversations.find(c => c.id === activeConversationId);
                            const other = conv ? getOtherUser(conv) : (startChatTargetId ? participantDetails[startChatTargetId] : null) || { username: 'Chat', avatar: DEFAULT_AVATAR_URL, id: '' };
                            return (
                                <div className="flex items-center gap-3 group">
                                    <Link to={other.id ? `/profile/${other.id}` : '#'} className="w-10 h-10 rounded-xl overflow-hidden bg-gray-100 border border-gray-200 shadow-sm hover:scale-105 transition-transform">
                                        <img src={other.avatar} className="w-full h-full object-cover" alt="" />
                                    </Link>
                                    <div className="flex flex-col">
                                        <Link to={other.id ? `/profile/${other.id}` : '#'} className="font-bold text-gray-900 leading-tight hover:underline">{other.username}</Link>
                                        <div className="flex items-center gap-1.5 mt-0.5">
                                            <div className="w-2 h-2 bg-green-500 rounded-full"></div>
                                            <span className="text-[10px] text-gray-400 font-bold uppercase tracking-widest">Collaborating</span>
                                        </div>
                                    </div>
                                </div>
                            );
                        })()}
                    </div>
                    
                    <div className="flex items-center gap-2">
                        <Button 
                            variant="default" 
                            size="sm" 
                            className="rounded-xl font-bold px-4 shadow-md transition-all active:scale-95"
                            onClick={handleHideConversation}
                        >
                            <EyeOff className="w-4 h-4 mr-2" />
                            <span className="hidden sm:inline">Hide</span>
                        </Button>
                        <Button 
                            size="sm" 
                            className="rounded-xl font-bold px-4 bg-gradient-to-r from-red-500 to-pink-500 hover:from-red-600 hover:to-pink-600 text-white shadow-md border-0 transition-all active:scale-95"
                            onClick={handleDeleteConversation}
                        >
                            <Trash2 className="w-4 h-4 mr-2" />
                            <span className="hidden sm:inline">Delete</span>
                        </Button>
                    </div>
                </div>

                {/* Message List */}
                <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-gray-50/30 flex flex-col scrollbar-hide">
                    {chatLoading ? (
                        <div className="flex flex-col items-center justify-center h-full text-gray-400 gap-4">
                            <Loader2 className="w-8 h-8 animate-spin text-purple-600" />
                            <p className="text-xs font-bold uppercase tracking-widest">Opening Secure Link</p>
                        </div>
                    ) : messages.length > 0 ? (
                        <>
                        {messages.map((msg) => {
                            const isMe = msg.senderId === currentUser?.id;
                            const isOptimistic = msg.id.startsWith('temp-');
                            return (
                                <div key={msg.id} className={`flex ${isMe ? 'justify-end' : 'justify-start'} animate-fade-in`}>
                                    <div className={`max-w-[85%] md:max-w-[70%] px-4 py-2.5 rounded-2xl shadow-sm ${
                                        isMe 
                                        ? 'bg-purple-600 text-white rounded-br-none' 
                                        : 'bg-white text-gray-900 border border-gray-100 rounded-bl-none'
                                    } ${isOptimistic ? 'opacity-70' : ''}`}>
                                        <p className="text-sm leading-relaxed">{msg.text}</p>
                                        {isMe && isOptimistic && (
                                            <div className="flex items-center gap-1 mt-1 justify-end opacity-50">
                                                <Loader2 className="w-2.5 h-2.5 animate-spin" />
                                            </div>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                        <div ref={messagesEndRef} className="h-1 flex-shrink-0" />
                        </>
                    ) : (
                        <div className="flex-1 flex flex-col items-center justify-center text-gray-300 opacity-40 gap-4 text-center p-8">
                             <Send className="w-16 h-16 text-gray-300 rotate-12" />
                             <div>
                                 <h3 className="text-lg font-bold text-gray-900">Brand New Gallery</h3>
                                 <p className="text-sm">Start the creative conversation!</p>
                             </div>
                        </div>
                    )}
                </div>

                {/* Message Input */}
                <div className="p-4 bg-white border-t border-gray-100">
                    {sendError && (
                        <div className="mb-3 p-3 bg-red-50 text-red-700 text-xs rounded-xl flex items-center justify-between animate-slide-up border border-red-100">
                            <div className="flex items-center gap-2">
                                <AlertTriangle className="w-4 h-4 text-red-500" />
                                <span className="font-bold">{String(sendError)}</span>
                            </div>
                            <button onClick={() => setSendError(null)} className="p-1 hover:bg-red-100 rounded-full transition-colors"><X className="w-4 h-4" /></button>
                        </div>
                    )}
                    <form onSubmit={handleSendMessage} className="flex gap-3">
                        <Input 
                            value={newMessage} 
                            onChange={(e) => { setNewMessage(e.target.value); setSendError(null); }} 
                            placeholder="Type a creative message..." 
                            className="flex-1 rounded-xl h-12 bg-gray-50 border-0 focus:bg-white focus:ring-2 focus:ring-purple-500 transition-all shadow-inner" 
                        />
                        <Button 
                            type="submit" 
                            size="icon" 
                            className="rounded-xl flex-shrink-0 w-12 h-12 shadow-lg hover:scale-105 active:scale-95 transition-transform" 
                            disabled={!newMessage.trim()}
                        >
                            <Send className="w-5 h-5" />
                        </Button>
                    </form>
                </div>
            </>
        ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-gray-400 bg-gray-50/30">
                <div className="relative mb-6">
                    <div className="w-24 h-24 bg-purple-50 rounded-3xl flex items-center justify-center animate-pulse">
                        <User className="w-10 h-10 text-purple-200" />
                    </div>
                    <div className="absolute -bottom-2 -right-2 w-10 h-10 bg-white rounded-xl shadow-xl flex items-center justify-center border-2 border-gray-50">
                        <Sparkles className="w-5 h-5 text-purple-600" />
                    </div>
                </div>
                <h2 className="text-2xl font-black text-gray-900 mb-2 tracking-tighter">Creative Hub</h2>
                <p className="text-gray-500 max-w-xs text-center text-sm leading-relaxed">Select an artist from the left to start collaborating or sharing visions.</p>
            </div>
        )}
      </div>

      {conversationToDelete && (
          <ConfirmationModal 
            onClose={() => setConversationToDelete(null)}
            onConfirm={confirmDeleteConversation}
            title="Delete Conversation"
            description="Are you sure you want to delete this conversation? This will permanently remove the history for you."
            confirmText="Delete"
          />
      )}
    </div>
  );
}
