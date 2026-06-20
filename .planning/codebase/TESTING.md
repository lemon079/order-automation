# TESTING.md — Testing Structure & Practices

## Current State

❌ **No test files found** in the codebase.

The `turbo.json` and `package.json` files do not include any test scripts. No test runner (Jest, Vitest, Playwright, etc.) is configured in any `package.json`.

## Implied Testing Requirements (From Product Plan)

The product-plan.md defines a comprehensive testing strategy:

### Unit Tests Required
- `route_after_extraction()` — LangGraph conditional edge router
- `extract_order_node()` — mock LLM, test tool-call vs text-reply paths
- `assign_order()` — mock DB, verify correct driver selection logic
- Twilio signature validation — test with known signatures

### Integration Tests Required
```typescript
// Graph integration tests (no HTTP, no DB)
test("complete order in one message", async () => {
  const config = { configurable: { thread_id: "test:+923001234567" } };
  const result = await orderGraph.invoke({ messages: [...], phone_number: "...", business_id: 1 }, config);
  expect(result.extracted_order.customer_name).toBe("Ali");
  expect(result.order_id).not.toBeNull();
});

test("missing name triggers clarification", async () => {
  // ...
  expect(result.order_id).toBeNull();
  expect(result.reply_text).toContain("name");
});
```

### E2E Tests (Manual for Phase 1)
1. Send complete message → verify order extracted, driver assigned
2. Send incomplete message → verify 3-step clarification flow
3. Driver DONE reply → verify order closed, customer notified
4. Toggle driver inactive → verify next order goes to remaining driver
5. All drivers inactive → order stays pending, dashboard shows alert
6. Cancel from dashboard → verify status updated

## Test Framework Recommendation

Per product plan, tests should be in `backend/tests/` — however the actual stack is TypeScript/Next.js, so:

| Type | Recommended Framework |
|------|----------------------|
| Unit tests | Vitest (fast, ESM-first, works with TypeScript) |
| API route tests | `@testing-library/jest-dom` + Vitest |
| LangGraph integration | Vitest with mocked Supabase and LLM |
| E2E | Playwright |
| Driver app | Detox or Maestro (Expo) |

## Testing Setup TODO

- [ ] Add Vitest to `packages/langgraph` and `apps/web`
- [ ] Configure test scripts in `turbo.json`
- [ ] Write LangGraph node unit tests
- [ ] Write Twilio webhook integration tests with mock payloads
- [ ] Set up CI with GitHub Actions to run tests on push
