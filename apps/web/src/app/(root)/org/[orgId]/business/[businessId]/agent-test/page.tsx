"use client";

import React, { useState, useEffect, useRef } from "react";
import { useParams } from "next/navigation";
import { sendMessageToAgent, type SerializedMessage } from "@/app/actions/agent";
import { Button } from "@repo/ui";
import {
  Send,
  RefreshCw,
  User,
  Bot,
  AlertCircle,
  FlaskConical,
  Radio,
} from "lucide-react";

function createThreadId(): string {
  return `thread_${crypto.randomUUID().replace(/-/g, "")}`;
}

export default function AgentTestPage() {
  const params = useParams();
  const orgId = typeof params?.orgId === "string" ? params.orgId : "";
  const businessId = typeof params?.businessId === "string" ? params.businessId : "";

  const [messages, setMessages] = useState<SerializedMessage[]>([]);
  const [inputText, setInputText] = useState("");
  const [loading, setLoading] = useState(false);
  const [threadId, setThreadId] = useState("");
  const [dryRun, setDryRun] = useState(true);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const chatEndRef = useRef<HTMLDivElement>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Initialize business-scoped thread ID without auto-sending a greeting.
  useEffect(() => {
    if (!orgId || !businessId) return;
    let active = true;

    queueMicrotask(() => {
      if (!active) return;
      const storageKey = `agent_test_thread_${orgId}_${businessId}`;
      const savedThread = localStorage.getItem(storageKey);
      if (savedThread && /^[a-zA-Z0-9_-]{4,80}$/.test(savedThread)) {
        setThreadId(savedThread);
      } else {
        const newThread = createThreadId();
        localStorage.setItem(storageKey, newThread);
        setThreadId(newThread);
      }
      setMessages([]);
      setErrorBanner(null);
    });

    return () => {
      active = false;
    };
  }, [orgId, businessId]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const userText = inputText.trim();
    if (!userText || loading || !threadId || !orgId || !businessId) return;

    setInputText("");
    setErrorBanner(null);

    const tempUserMsg: SerializedMessage = {
      id: crypto.randomUUID(),
      role: "user",
      content: userText,
    };
    setMessages((prev) => [...prev, tempUserMsg]);
    setLoading(true);

    try {
      const res = await sendMessageToAgent(
        orgId,
        businessId,
        userText,
        threadId,
        dryRun,
      );
      if (!mountedRef.current) return;

      if (res.success) {
        setMessages(res.messages);
      } else {
        setErrorBanner(res.error || "Failed to communicate with agent.");
      }
    } catch (err: unknown) {
      console.error(err);
      if (mountedRef.current) {
        setErrorBanner("Failed to communicate with agent. Please try again.");
      }
    } finally {
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  };

  const handleReset = () => {
    if (!orgId || !businessId) return;
    const newThread = createThreadId();
    localStorage.setItem(`agent_test_thread_${orgId}_${businessId}`, newThread);
    setThreadId(newThread);
    setMessages([]);
    setErrorBanner(null);
  };

  return (
    <div className="flex flex-col h-[calc(100vh-8rem)] gap-4 md:gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Agent Testing Simulator</h1>
          <p className="text-muted-foreground text-sm">
            Simulate a customer WhatsApp chat to test the AI receptionist.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div
            role="group"
            aria-label="Execution mode"
            className="inline-flex rounded-lg border bg-muted/40 p-0.5 text-xs"
          >
            <button
              type="button"
              onClick={() => setDryRun(true)}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 font-medium transition-colors ${
                dryRun
                  ? "bg-background text-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <FlaskConical className="size-3.5" />
              Dry-Run
            </button>
            <button
              type="button"
              onClick={() => setDryRun(false)}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 font-medium transition-colors ${
                !dryRun
                  ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Radio className="size-3.5" />
              Live
            </button>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={handleReset}
            disabled={loading}
            className="flex items-center gap-2"
          >
            <RefreshCw className="size-4" />
            Reset Simulator
          </Button>
        </div>
      </div>

      {errorBanner && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-sm text-destructive max-w-3xl w-full mx-auto"
        >
          <AlertCircle className="size-4 shrink-0" />
          <span>{errorBanner}</span>
        </div>
      )}

      <div className="flex flex-1 min-h-0 flex-col max-w-3xl w-full mx-auto border rounded-xl overflow-hidden bg-background shadow-xs">
        <div className="flex items-center justify-between px-4 py-3 bg-muted/40 border-b">
          <div className="flex items-center gap-3">
            <div className="relative">
              <div className="flex size-10 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                <Bot className="size-5" />
              </div>
              <span className="absolute bottom-0 right-0 size-3 rounded-full border-2 border-background bg-emerald-500" />
            </div>
            <div>
              <h3 className="font-semibold text-sm leading-tight">Order Receptionist</h3>
              <span className="text-xs text-muted-foreground">
                {dryRun
                  ? "Dry-Run mode — orders and escalations are simulated"
                  : "Live mode — confirmed orders will be saved"}
              </span>
            </div>
          </div>
          <div className="text-xs text-muted-foreground bg-muted px-2.5 py-1 rounded-md">
            Thread: {threadId ? `${threadId.slice(7, 15)}...` : "—"}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-muted/5 min-h-0">
          {messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-center p-6 space-y-2">
              <div className="p-3 bg-muted rounded-full text-muted-foreground">
                <Bot className="size-6" />
              </div>
              <p className="text-sm font-medium text-foreground">
                Ready to simulate a conversation
              </p>
              <p className="text-xs text-muted-foreground max-w-sm">
                Send a greeting or order message below (for example, &ldquo;Hello&rdquo; or
                &ldquo;Mujhe 2 Panadol chahiye&rdquo;).
              </p>
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === "user";
              return (
                <div
                  key={msg.id}
                  className={`flex ${isUser ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`flex gap-3 max-w-[85%] ${
                      isUser ? "flex-row-reverse" : "flex-row"
                    }`}
                  >
                    <div
                      className={`flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                        isUser
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {isUser ? <User className="size-4" /> : <Bot className="size-4" />}
                    </div>
                    <div className="space-y-1">
                      <div
                        className={`rounded-2xl px-4 py-2 text-sm shadow-xs ${
                          isUser
                            ? "bg-primary text-primary-foreground rounded-tr-none"
                            : "bg-card border rounded-tl-none text-card-foreground"
                        }`}
                      >
                        <p className="whitespace-pre-line leading-relaxed">{msg.content}</p>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
          {loading && (
            <div className="flex justify-start">
              <div className="flex gap-3 max-w-[80%] items-center">
                <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                  <Bot className="size-4 animate-bounce" />
                </div>
                <div className="bg-card border rounded-2xl rounded-tl-none px-4 py-2 shadow-xs">
                  <div className="flex gap-1 items-center justify-center py-1">
                    <span className="size-2 rounded-full bg-muted-foreground/40 animate-bounce delay-75" />
                    <span className="size-2 rounded-full bg-muted-foreground/40 animate-bounce delay-150" />
                    <span className="size-2 rounded-full bg-muted-foreground/40 animate-bounce delay-300" />
                  </div>
                </div>
              </div>
            </div>
          )}
          <div ref={chatEndRef} />
        </div>

        <form onSubmit={handleSend} className="p-3 border-t bg-background flex gap-2">
          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            maxLength={2000}
            placeholder="Type your simulated message here (e.g. 'I want to order 2 pizzas')..."
            disabled={loading || !threadId}
            className="flex-1 px-4 py-2 border rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-50"
          />
          <Button
            type="submit"
            disabled={loading || !inputText.trim() || !threadId}
            size="icon"
          >
            <Send className="size-4" />
          </Button>
        </form>
      </div>
    </div>
  );
}
