# Phase 2 Research: LangGraph Agent, Webhook, and Simulator

**Phase Number:** 02
**Phase Name:** langgraph-core-inventory-validation

---

## 1. Technical Stack

- **Framework**: Next.js 16 (app router)
- **AI Orchestration**: LangGraph JS (`@langchain/langgraph`), LangChain Core (`@langchain/core`)
- **LLM Provider**: Gemini 2.5 Flash (`@langchain/google-genai`)
- **Database / Checkpointer**: Supabase (Postgres) + `@langchain/langgraph-checkpoint-postgres`
- **Webhook**: Twilio Node SDK (`twilio`)
- **Styling / UI**: Tailwind CSS + Shadcn UI (Radix primitives)

---

## 2. Dynamic Webhook Resolution Architecture

Twilio webhook requests send `application/x-www-form-urlencoded` payloads containing:
- `From`: The customer's phone number (`whatsapp:+1234567890`)
- `To`: The Twilio number that received the message (`whatsapp:+14155238886`)
- `Body`: The message text

### Database Resolution Pattern:
```typescript
const { data: business } = await supabase
  .from('businesses')
  .select('id')
  .eq('twilio_number', toPhoneNumber)
  .single();
```
We must extract the `To` number from the request payload, query the `businesses` table, and pass the resolved `business_id` to the LangGraph runner. If the lookup fails, we fallback to the default business ID specified in environment variables for testing, logging a warning.

---

## 3. Simulator API and State Tracking

To build a browser-based testing simulator at `/org/[orgId]/agent-test`, we need a backend communication layer.

### Next.js API / Action:
We will create a Server Action `sendMessageToAgent(orgId, text, threadId)` that:
1. Loads the compiled LangGraph agent graph.
2. Formulates the input payload, injecting the `business_id` (from the organization parameters) into the prompt.
3. Invokes or streams the graph with the thread ID (e.g. `test-chat-[orgId]`).
4. Reads the final messages and returns them.

### Inspecting Internal State:
To show the extracted name, address, and items in the "Internal State Monitor", we can parse the conversation messages or the graph state:
- Scan `messages` for any `AIMessage` containing `tool_calls`.
- If a tool call to `finalize_order` exists, extract the arguments: `customer_name`, `delivery_address`, `items`.
- If a tool call to `check_inventory` exists, show the item searched.
- This allows a zero-schema-change state monitor on the frontend by simply inspecting the message history array.

---

## 4. Pitfalls & Solutions

- **Next.js Build Failures**: LangGraph checkpointing imports `pg` (Postgres driver) which relies on native Node modules. Importing this at build time in a statically compiled page will fail.
  - *Solution*: Keep graph and DB initialization inside lazy loading functions (e.g. `getAppGraph()`), ensuring they are only run on the server during request time.
- **Twilio webhook timeout**: Twilio expects a response within 15 seconds. High LLM latency or Human-in-the-Loop pauses can cause Twilio to timeout.
  - *Solution*: Acknowledge receipt immediately (return 200 OK) and process the agent logic asynchronously in the background.

---

## 5. Validation Architecture

### Automated Tests
- Webhook signature validation test (bypass in dev mode).
- Inventory query tools return correct mock products.
- Finalize order tool successfully inserts into Supabase database.

### Manual Verification
- Access `/org/[orgId]/agent-test` and run test ordering flows.
- Verify that items check stock, names/addresses are extracted, and orders appear on the dashboard in real-time.
