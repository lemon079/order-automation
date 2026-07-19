"use client";

import React, { useState, useEffect, useRef } from "react";
import { useParams } from "next/navigation";
import { sendMessageToAgent, SerializedMessage } from "@/app/actions/agent";
import { Button } from "@repo/ui";
import {
  Send,
  RefreshCw,
  User,
  Bot,
  Info,
  CheckCircle2,
  AlertCircle,
  Database,
} from "lucide-react";

export default function AgentTestPage() {
  const params = useParams();
  const orgId = (params?.orgId as string) || "";
  const businessId = (params?.businessId as string) || "";

  const [messages, setMessages] = useState<SerializedMessage[]>([]);
  const [inputText, setInputText] = useState("");
  const [loading, setLoading] = useState(false);
  const [threadId, setThreadId] = useState("");

  const chatEndRef = useRef<HTMLDivElement>(null);

  // Initialize unique thread ID on mount
  useEffect(() => {
    const savedThread = localStorage.getItem(`agent_test_thread_${orgId}`);
    if (savedThread) {
      setThreadId(savedThread);
    } else {
      const newThread = `thread_${Math.random().toString(36).substring(2, 15)}`;
      localStorage.setItem(`agent_test_thread_${orgId}`, newThread);
      setThreadId(newThread);
    }
  }, [orgId]);

  // Load message history when threadId changes
  useEffect(() => {
    if (!threadId) return;
    
    // Fetch initial history (or send empty request to get greeting)
    const initHistory = async () => {
      setLoading(true);
      const res = await sendMessageToAgent(businessId, "Hello", threadId);
      if (res.success && res.messages) {
        setMessages(res.messages);
      }
      setLoading(false);
    };
    initHistory();
  }, [threadId, orgId]);

  // Scroll to bottom when messages update
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || loading || !threadId) return;

    const userText = inputText;
    setInputText("");

    // Append user message locally
    const tempUserMsg: SerializedMessage = {
      id: Math.random().toString(),
      role: "user",
      content: userText,
    };
    setMessages((prev) => [...prev, tempUserMsg]);
    setLoading(true);

    try {
      const res = await sendMessageToAgent(businessId, userText, threadId);
      if (res.success && res.messages) {
        setMessages(res.messages);
      } else {
        // Append error message from server
        const errorMsg: SerializedMessage = {
          id: Math.random().toString(),
          role: "system",
          content: `Error: ${res.error || "Failed to communicate with agent"}`,
        };
        setMessages((prev) => [...prev, errorMsg]);
      }
    } catch (err: unknown) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleReset = () => {
    const newThread = `thread_${Math.random().toString(36).substring(2, 15)}`;
    localStorage.setItem(`agent_test_thread_${orgId}`, newThread);
    setThreadId(newThread);
    setMessages([]);
  };

  // Helper to extract state variables from LangGraph messages
  const getExtractedState = () => {
    let customerName = "Not extracted yet";
    let deliveryAddress = "Not extracted yet";
    let items: Array<{ name: string; quantity: number }> = [];
    let isFinalized = false;
    const inventorySearches: string[] = [];

    messages.forEach((msg) => {
      if (msg.toolCalls) {
        (msg.toolCalls as Array<Record<string, unknown>>).forEach((tc) => {
          if (tc.name === "finalize_order") {
            const args = (typeof tc.args === "string" ? JSON.parse(tc.args) : tc.args) as Record<string, unknown>;
            if (args.customer_name) customerName = String(args.customer_name);
            if (args.delivery_address) deliveryAddress = String(args.delivery_address);
            if (args.items && Array.isArray(args.items)) {
              items = args.items as Array<{ name: string; quantity: number }>;
            }
            isFinalized = true;
          } else if (tc.name === "check_inventory") {
            const args = (typeof tc.args === "string" ? JSON.parse(tc.args) : tc.args) as Record<string, unknown>;
            if (args.item_name && !inventorySearches.includes(String(args.item_name))) {
              inventorySearches.push(String(args.item_name));
            }
          }
        });
      }
    });

    return {
      customerName,
      deliveryAddress,
      items,
      isFinalized,
      inventorySearches,
    };
  };

  const state = getExtractedState();

  return (
    <div className="flex flex-col h-[calc(100vh-8rem)] gap-4 md:gap-6">
      {/* Top Header Panel */}
      <div className="flex items-center justify-between border-b pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Agent Testing Simulator</h1>
          <p className="text-muted-foreground text-sm">
            Simulate a customer WhatsApp chat to test the LangGraph receptionist.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={handleReset}
          className="flex items-center gap-2"
        >
          <RefreshCw className="size-4" />
          Reset Simulator
        </Button>
      </div>

      {/* Main Panel layout */}
      <div className="grid grid-cols-1 lg:grid-cols-5 flex-1 min-h-0 gap-6">
        {/* Chat Thread Simulator Panel (3 cols) */}
        <div className="lg:col-span-3 flex flex-col border rounded-xl overflow-hidden bg-background shadow-xs">
          {/* Header Bar (WhatsApp Look) */}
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
                <span className="text-xs text-muted-foreground">AI receptionist online</span>
              </div>
            </div>
            <div className="text-xs text-muted-foreground bg-muted px-2.5 py-1 rounded-md">
              Thread: {threadId.substring(7, 13)}...
            </div>
          </div>

          {/* Chat Messages Log */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-muted/5 min-h-0">
            {messages.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-center p-6 space-y-2">
                <div className="p-3 bg-muted rounded-full text-muted-foreground">
                  <Bot className="size-6 animate-pulse" />
                </div>
                <p className="text-sm font-medium text-muted-foreground">
                  Starting receptionist conversation...
                </p>
              </div>
            ) : (
              messages
                .filter((m) => m.role !== "system" && m.role !== "tool") // Hide tool runs and system alerts from final client UI
                .map((msg) => {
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

          {/* Bottom Send Input Bar */}
          <form onSubmit={handleSend} className="p-3 border-t bg-background flex gap-2">
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="Type your simulated message here (e.g. 'I want to order 2 pizzas')..."
              disabled={loading}
              className="flex-1 px-4 py-2 border rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-50"
            />
            <Button type="submit" disabled={loading || !inputText.trim()} size="icon">
              <Send className="size-4" />
            </Button>
          </form>
        </div>

        {/* State Monitor Sidebar Panel (2 cols) */}
        <div className="lg:col-span-2 flex flex-col border rounded-xl overflow-hidden bg-card text-card-foreground shadow-xs">
          <div className="px-4 py-3 bg-muted/40 border-b flex items-center gap-2">
            <Database className="size-4 text-primary" />
            <h3 className="font-semibold text-sm">Internal State Monitor</h3>
          </div>

          <div className="flex-1 p-4 space-y-6 overflow-y-auto">
            {/* Customer Details Box */}
            <div className="space-y-3">
              <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                Extracted Customer Profile
              </h4>
              <div className="space-y-2.5 border rounded-lg p-3 bg-muted/10">
                <div className="flex justify-between items-center text-sm">
                  <span className="text-muted-foreground font-medium">Name:</span>
                  <span className="font-semibold text-card-foreground">
                    {state.customerName}
                  </span>
                </div>
                <div className="border-t pt-2.5 flex flex-col gap-1 text-sm">
                  <span className="text-muted-foreground font-medium">Delivery Address:</span>
                  <span className="font-medium text-card-foreground break-all leading-tight">
                    {state.deliveryAddress}
                  </span>
                </div>
              </div>
            </div>

            {/* Inventory Checks List */}
            <div className="space-y-3">
              <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                Checked Inventory Items
              </h4>
              <div className="border rounded-lg p-3 bg-muted/10">
                {state.inventorySearches.length === 0 ? (
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Info className="size-4 shrink-0" />
                    No catalog searches executed yet.
                  </div>
                ) : (
                  <ul className="space-y-1.5">
                    {state.inventorySearches.map((item, idx) => (
                      <li key={idx} className="flex items-center gap-2 text-xs text-card-foreground">
                        <span className="size-1.5 rounded-full bg-primary shrink-0" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            {/* Order Details List */}
            <div className="space-y-3">
              <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                Order Items & Quantity
              </h4>
              <div className="border rounded-lg p-3 bg-muted/10">
                {state.items.length === 0 ? (
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Info className="size-4 shrink-0" />
                    No items finalized in the order.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {state.items.map((item, idx) => (
                      <div key={idx} className="flex justify-between items-center text-sm">
                        <span className="font-medium text-card-foreground">{item.name}</span>
                        <span className="font-semibold text-primary">Quantity: {item.quantity}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Order Confirmation Status */}
            <div className="space-y-3">
              <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                Finalization Status
              </h4>
              <div
                className={`flex items-center gap-3 border rounded-lg p-3.5 ${
                  state.isFinalized
                    ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-700 dark:text-emerald-400"
                    : "bg-amber-500/10 border-amber-500/20 text-amber-700 dark:text-amber-400"
                }`}
              >
                {state.isFinalized ? (
                  <>
                    <CheckCircle2 className="size-5 shrink-0" />
                    <div className="text-xs">
                      <p className="font-semibold">Order Finalized</p>
                      <p className="opacity-90">Order successfully created on the Kanban Board.</p>
                    </div>
                  </>
                ) : (
                  <>
                    <AlertCircle className="size-5 shrink-0" />
                    <div className="text-xs">
                      <p className="font-semibold">Awaiting Finalization</p>
                      <p className="opacity-90">
                        Ask for Name, Address, and Items to trigger dashboard finalization.
                      </p>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="p-4 border-t bg-muted/30 text-xs text-muted-foreground flex gap-2 items-start leading-tight">
            <Info className="size-4 shrink-0 text-primary" />
            <p>
              Under the hood, these values are parsed in real-time from the agent&apos;s tool call logs.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
