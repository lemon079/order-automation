import { START, StateGraph } from "@langchain/langgraph";
import { ToolNode } from "@langchain/langgraph/prebuilt";
import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";
import { Pool } from "pg";
import { AgentState } from "./state";
import { agentTools } from "./tools";
import { callModel, shouldContinue, humanReview } from "./nodes";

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

  // Setup the checkpoint tables (runs asynchronously)
  _setupPromise = checkpointer.setup();

  // 2. Initialize Tool Node
  const toolNode = new ToolNode(agentTools);

  // 3. Define the Graph
  const workflow = new StateGraph(AgentState)
    .addNode("agent", callModel)
    .addNode("tools", toolNode)
    .addNode("review", humanReview)
    .addEdge(START, "agent")
    .addConditionalEdges("agent", shouldContinue, {
      tools: "tools",
      __end__: "review",
    })
    .addEdge("tools", "agent")
    .addEdge("review", "__end__");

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
