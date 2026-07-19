import { END, START, StateGraph } from "@langchain/langgraph";
import { ToolNode } from "@langchain/langgraph/prebuilt";
import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";
import { Pool } from "pg";
import { AgentState } from "./state";
import { agentTools } from "./tools";
import {
  initializeContext,
  agentProcessor,
  validateExtraction,
  formatResponse,
  shouldContinue,
  postValidationRoute,
} from "./nodes";

// The graph is built lazily and memoized so that importing this module (e.g.
// during `next build` page-data collection) does NOT open a Postgres pool or
// run checkpointer.setup(). Everything is initialized on first request.
let _appGraph: ReturnType<typeof buildGraph> | null = null;
let _setupPromise: Promise<void> | null = null;

function buildGraph() {
  // 1. Initialize Postgres Checkpointer for memory persistence
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
  });

  const checkpointer = new PostgresSaver(pool);

  // Setup the checkpoint tables
  _setupPromise = checkpointer.setup();

  // 2. Initialize Tool Node
  const toolNode = new ToolNode(agentTools);

  // 3. Define the Graph
  //
  //  START → initContext → agent → (conditional)
  //                                  ├─ has tool calls → validate → (conditional)
  //                                  │                                ├─ intercepted → agent (loop)
  //                                  │                                └─ valid → tools → agent (loop)
  //                                  └─ no tool calls → formatResponse → END
  //
  const workflow = new StateGraph(AgentState)
    .addNode("initContext", initializeContext)
    .addNode("agent", agentProcessor)
    .addNode("validate", validateExtraction)
    .addNode("tools", toolNode)
    .addNode("formatResponse", formatResponse)
    .addEdge(START, "initContext")
    .addEdge("initContext", "agent")
    .addConditionalEdges("agent", shouldContinue, {
      validate: "validate",
      formatResponse: "formatResponse",
    })
    .addConditionalEdges("validate", postValidationRoute, {
      agent: "agent",
      tools: "tools",
    })
    .addEdge("tools", "agent")
    .addEdge("formatResponse", END);

  // 4. Compile the Graph
  return workflow.compile({
    checkpointer: checkpointer,
  });
}

/**
 * Returns the compiled agent graph, building it on first call.
 */
export async function getAppGraph() {
  if (!_appGraph) {
    _appGraph = buildGraph();
  }
  if (_setupPromise) {
    await _setupPromise;
  }
  return _appGraph;
}
