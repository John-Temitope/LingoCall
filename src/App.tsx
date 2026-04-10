import { useState, useEffect, useRef } from "react";
import { io, Socket } from "socket.io-client";
import { Mic, MicOff, Globe, MessageSquare, User, Settings, Volume2, PhoneOff, Phone } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { Toaster } from "@/components/ui/sonner";
import { toast } from "sonner";
import { translateText, SUPPORTED_LANGUAGES } from "@/src/lib/gemini";

interface Message {
  id: string;
  text: string;
  translatedText?: string;
  sender: "me" | "them";
  timestamp: Date;
  language: string;
}

export default function App() {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [roomId, setRoomId] = useState("");
  const [isJoined, setIsJoined] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [myLanguage, setMyLanguage] = useState("en-US");
  const [targetLanguage, setTargetLanguage] = useState("es-ES");
  const [messages, setMessages] = useState<Message[]>([]);
  const [userName, setUserName] = useState("User_" + Math.floor(Math.random() * 1000));
  const [isCallActive, setIsCallActive] = useState(false);
  const [errorState, setErrorState] = useState<{ type: string; message: string } | null>(null);

  const recognitionRef = useRef<any>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Initialize Socket
  useEffect(() => {
    const newSocket = io();
    setSocket(newSocket);

    newSocket.on("voice-receive", async ({ text, language, senderName }) => {
      // Translate incoming text to my language
      const myLangName = SUPPORTED_LANGUAGES.find(l => l.code === myLanguage)?.name || "English";
      const translated = await translateText(text, myLangName);
      
      const newMessage: Message = {
        id: Math.random().toString(36).substr(2, 9),
        text,
        translatedText: translated,
        sender: "them",
        timestamp: new Date(),
        language
      };
      
      setMessages(prev => [...prev, newMessage]);
      
      // Speak the translated text
      speakText(translated, myLanguage);
      
      toast(`New message from ${senderName}`, {
        description: translated.substring(0, 50) + "...",
      });
    });

    return () => {
      newSocket.disconnect();
    };
  }, [myLanguage, userName]);

  // Auto-scroll to bottom
  useEffect(() => {
    if (scrollRef.current) {
      const scrollContainer = scrollRef.current.querySelector('[data-radix-scroll-area-viewport]');
      if (scrollContainer) {
        scrollContainer.scrollTop = scrollContainer.scrollHeight;
      }
    }
  }, [messages]);

  // Speech Recognition Setup
  useEffect(() => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRecognition) {
      const recognition = new SpeechRecognition();
      recognition.continuous = true;
      recognition.interimResults = false;
      recognition.lang = myLanguage;

      recognition.onresult = async (event: any) => {
        const transcript = event.results[event.results.length - 1][0].transcript;
        if (transcript.trim()) {
          handleMySpeech(transcript);
        }
      };

      recognition.onerror = (event: any) => {
        console.error("Speech recognition error", event.error);
        
        let errorMsg = "";
        let audioCue = "";

        switch (event.error) {
          case 'no-speech':
            errorMsg = "I didn't catch that. Could you please repeat?";
            audioCue = "Sorry, I didn't hear anything. Please try speaking again.";
            break;
          case 'audio-capture':
            errorMsg = "Microphone not found or in use.";
            break;
          case 'not-allowed':
            errorMsg = "Microphone access denied.";
            setIsCallActive(false);
            setIsListening(false);
            break;
          case 'network':
            errorMsg = "Network error. Please check your connection.";
            break;
          case 'aborted':
            // Normal if we stop manually
            return;
          default:
            errorMsg = "Something went wrong with the recognition. Please try again.";
            audioCue = "I'm having trouble understanding. Could you please rephrase?";
        }

        if (errorMsg) {
          setErrorState({ type: event.error, message: errorMsg });
          toast.error(errorMsg);
          if (audioCue && isCallActive) {
            speakText(audioCue, myLanguage);
          }
        }
      };

      recognition.onstart = () => {
        setErrorState(null);
      };

      recognition.onend = () => {
        if (isCallActive) {
          try {
            recognition.start();
          } catch (e) {
            console.error("Failed to restart recognition", e);
          }
        }
      };

      recognitionRef.current = recognition;
    } else {
      toast.error("Speech recognition not supported in this browser.");
    }
  }, [myLanguage, isCallActive]);

  const handleMySpeech = async (text: string) => {
    // Translate my speech to target language for the other person
    const targetLangName = SUPPORTED_LANGUAGES.find(l => l.code === targetLanguage)?.name || "Spanish";
    const translated = await translateText(text, targetLangName);

    const newMessage: Message = {
      id: Math.random().toString(36).substr(2, 9),
      text,
      translatedText: translated,
      sender: "me",
      timestamp: new Date(),
      language: myLanguage
    };

    setMessages(prev => [...prev, newMessage]);

    if (translated === text && text.length > 3) {
      // Potentially failed to translate or just same word
      toast.warning("Translation might be inaccurate for this phrase.");
    }

    // Send to other person via socket
    if (socket && roomId) {
      socket.emit("voice-data", {
        roomId,
        text,
        language: myLanguage,
        senderName: userName
      });
    }
  };

  const speakText = (text: string, lang: string) => {
    if ("speechSynthesis" in window) {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = lang;
      window.speechSynthesis.speak(utterance);
    }
  };

  const toggleCall = () => {
    if (!roomId) {
      toast.error("Please enter a Room ID to start or join a call.");
      return;
    }

    if (isCallActive) {
      recognitionRef.current?.stop();
      setIsCallActive(false);
      setIsListening(false);
      toast.info("Call ended");
    } else {
      if (socket) {
        socket.emit("join-room", roomId);
        setIsJoined(true);
        setIsCallActive(true);
        setIsListening(true);
        try {
          recognitionRef.current?.start();
          toast.success(`Joined room: ${roomId}`);
        } catch (e) {
          console.error("Recognition start error", e);
          toast.error("Could not start microphone.");
        }
      }
    }
  };

  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white font-sans selection:bg-orange-500/30">
      <div className="max-w-5xl mx-auto p-4 md:p-8">
        {/* Header */}
        <header className="flex items-center justify-between mb-8 border-b border-white/10 pb-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-orange-600 rounded-lg flex items-center justify-center shadow-lg shadow-orange-600/20">
              <Globe className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight">LingoCall</h1>
              <p className="text-xs text-white/50 uppercase tracking-widest font-mono">Real-time Voice Translator</p>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <Badge variant="outline" className="border-white/20 text-white/70 font-mono">
              {isJoined ? `ROOM: ${roomId}` : "OFFLINE"}
            </Badge>
            <Button variant="ghost" size="icon" className="text-white/50 hover:text-white">
              <Settings className="w-5 h-5" />
            </Button>
          </div>
        </header>

        <main className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Left Panel: Controls */}
          <div className="lg:col-span-1 space-y-6">
            <Card className="bg-[#141414] border-white/10 text-white shadow-2xl">
              <CardHeader>
                <CardTitle className="text-lg flex items-center gap-2">
                  <User className="w-4 h-4 text-orange-500" />
                  Session Config
                </CardTitle>
                <CardDescription className="text-white/50">Set up your call parameters</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <label className="text-xs font-mono text-white/40 uppercase">Your Name</label>
                  <Input 
                    value={userName} 
                    onChange={(e) => setUserName(e.target.value)}
                    className="bg-black/40 border-white/10 focus:border-orange-500/50 transition-colors"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-xs font-mono text-white/40 uppercase">Room ID</label>
                  <Input 
                    placeholder="Enter Room ID..." 
                    value={roomId}
                    onChange={(e) => setRoomId(e.target.value)}
                    className="bg-black/40 border-white/10 focus:border-orange-500/50 transition-colors"
                    disabled={isCallActive}
                  />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-xs font-mono text-white/40 uppercase">I Speak</label>
                    <Select value={myLanguage} onValueChange={setMyLanguage}>
                      <SelectTrigger className="bg-black/40 border-white/10">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="bg-[#1a1a1a] border-white/10 text-white">
                        {SUPPORTED_LANGUAGES.map(lang => (
                          <SelectItem key={lang.code} value={lang.code}>{lang.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-mono text-white/40 uppercase">They Speak</label>
                    <Select value={targetLanguage} onValueChange={setTargetLanguage}>
                      <SelectTrigger className="bg-black/40 border-white/10">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="bg-[#1a1a1a] border-white/10 text-white">
                        {SUPPORTED_LANGUAGES.map(lang => (
                          <SelectItem key={lang.code} value={lang.code}>{lang.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                
                <Button 
                  onClick={toggleCall}
                  className={`w-full h-14 text-lg font-bold transition-all duration-300 ${
                    isCallActive 
                      ? "bg-red-600 hover:bg-red-700 shadow-lg shadow-red-600/20" 
                      : "bg-orange-600 hover:bg-orange-700 shadow-lg shadow-orange-600/20"
                  }`}
                >
                  {isCallActive ? (
                    <><PhoneOff className="mr-2 w-5 h-5" /> End Call</>
                  ) : (
                    <><Phone className="mr-2 w-5 h-5" /> Start Call</>
                  )}
                </Button>
              </CardContent>
            </Card>

            {/* Status Card */}
            <Card className="bg-[#141414] border-white/10 text-white">
              <CardContent className="pt-6">
                <div className="flex items-center justify-between mb-4">
                  <span className="text-xs font-mono text-white/40 uppercase">Microphone Status</span>
                  <div className={`w-2 h-2 rounded-full ${isListening ? "bg-green-500 animate-pulse" : "bg-red-500"}`} />
                </div>
                <div className="flex gap-1 h-8 items-end justify-center">
                  {[...Array(12)].map((_, i) => (
                    <motion.div
                      key={i}
                      animate={isListening ? { height: [4, Math.random() * 24 + 4, 4] } : { height: 4 }}
                      transition={{ repeat: Infinity, duration: 0.5, delay: i * 0.05 }}
                      className="w-1 bg-orange-500/60 rounded-full"
                    />
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Right Panel: Transcript */}
          <div className="lg:col-span-2">
            <Card className="bg-[#141414] border-white/10 text-white h-[600px] flex flex-col shadow-2xl overflow-hidden">
              <CardHeader className="border-b border-white/5 bg-black/20">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-orange-500" />
                    <CardTitle className="text-lg">Live Transcript</CardTitle>
                  </div>
                  <Badge variant="secondary" className="bg-white/5 text-white/50 hover:bg-white/10">
                    {messages.length} Messages
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="flex-1 p-0 relative">
                <AnimatePresence>
                  {errorState && (
                    <motion.div
                      initial={{ opacity: 0, y: -20 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -20 }}
                      className="absolute top-4 left-1/2 -translate-x-1/2 z-50 w-[90%] max-w-md"
                    >
                      <div className="bg-red-900/90 border border-red-500/50 backdrop-blur-md p-4 rounded-xl shadow-2xl flex items-center gap-4">
                        <div className="w-10 h-10 bg-red-500/20 rounded-full flex items-center justify-center shrink-0">
                          <MicOff className="w-5 h-5 text-red-400" />
                        </div>
                        <div className="flex-1">
                          <p className="text-sm font-medium text-red-100">{errorState.message}</p>
                          <p className="text-xs text-red-200/60 mt-0.5 font-mono uppercase tracking-wider">Error: {errorState.type}</p>
                        </div>
                        <Button 
                          variant="ghost" 
                          size="sm" 
                          onClick={() => setErrorState(null)}
                          className="text-red-200 hover:bg-red-500/20"
                        >
                          Dismiss
                        </Button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
                <ScrollArea className="h-full p-6" ref={scrollRef}>
                  <div className="space-y-6">
                    {messages.length === 0 && (
                      <div className="h-[400px] flex flex-col items-center justify-center text-white/20 text-center">
                        <div className="w-16 h-16 border-2 border-dashed border-white/10 rounded-full flex items-center justify-center mb-4">
                          <Mic className="w-8 h-8" />
                        </div>
                        <p>No conversation yet.</p>
                        <p className="text-sm">Start the call and begin speaking.</p>
                      </div>
                    )}
                    <AnimatePresence initial={false}>
                      {messages.map((msg) => (
                        <motion.div
                          key={msg.id}
                          initial={{ opacity: 0, y: 10, scale: 0.95 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          className={`flex ${msg.sender === "me" ? "justify-end" : "justify-start"}`}
                        >
                          <div className={`max-w-[85%] space-y-1 ${msg.sender === "me" ? "text-right" : "text-left"}`}>
                            <div className="flex items-center gap-2 mb-1 justify-inherit">
                              {msg.sender === "them" && <User className="w-3 h-3 text-white/30" />}
                              <span className="text-[10px] font-mono text-white/30 uppercase tracking-tighter">
                                {msg.sender === "me" ? "You" : "Them"} • {msg.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </span>
                              {msg.sender === "me" && <User className="w-3 h-3 text-white/30" />}
                            </div>
                            
                            <div className={`p-4 rounded-2xl shadow-lg ${
                              msg.sender === "me" 
                                ? "bg-orange-600 text-white rounded-tr-none" 
                                : "bg-white/5 text-white border border-white/10 rounded-tl-none"
                            }`}>
                              <p className="text-sm leading-relaxed">{msg.text}</p>
                            </div>
                            
                            {msg.translatedText && (
                              <motion.div 
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                className={`flex items-start gap-2 p-3 mt-2 rounded-xl bg-black/30 border border-white/5 ${
                                  msg.sender === "me" ? "flex-row-reverse" : "flex-row"
                                }`}
                              >
                                <Volume2 className="w-4 h-4 text-orange-400 shrink-0 mt-0.5" />
                                <p className="text-xs italic text-white/60 leading-relaxed">
                                  {msg.translatedText}
                                </p>
                              </motion.div>
                            )}
                          </div>
                        </motion.div>
                      ))}
                    </AnimatePresence>
                  </div>
                </ScrollArea>
              </CardContent>
            </Card>
          </div>
        </main>

        <footer className="mt-12 text-center text-white/20 text-xs font-mono uppercase tracking-[0.2em] pb-8">
          &copy; 2026 LingoCall Systems • Secure AI Translation
        </footer>
      </div>
      <Toaster theme="dark" position="bottom-right" />
    </div>
  );
}
