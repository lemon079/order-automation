import { END, START, StateGraph } from "@langchain/langgraph";
import { ToolNode } from "@langchain/langgraph/prebuilt";
import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";
import { Pool } from "pg";
import { AgentState } from "./state";
import { agentTools } from "./tools";
import {
  agentProcessor,
  validateExtraction,
  postToolsCleanup,
  formatResponse,
  shouldContinue,
  postValidationRoute,
} from "./nodes";

const globalForAgentPool = globalThis as typeof globalThis & {
  __agentCheckpointPool?: Pool;
};

function getCheckpointPool(): Pool {
  if (process.env.NODE_ENV !== "production" && globalForAgentPool.__agentCheckpointPool) {
    return globalForAgentPool.__agentCheckpointPool;
  }

  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });

  pool.on("error", (err) => {
    console.error("[agent-graph] Postgres checkpointer pool error:", err.message);
  });

  if (process.env.NODE_ENV !== "production") {
    globalForAgentPool.__agentCheckpointPool = pool;
  }

  return pool;
}

let _appGraph: ReturnType<typeof buildGraph> | null = null;
let _setupPromise: Promise<void> | null = null;

function buildGraph() {
  const pool = getCheckpointPool();
  const checkpointer = new PostgresSaver(pool);
  _setupPromise = checkpointer.setup();

  const toolNode = new ToolNode(agentTools);

  // START -> agent -> (validate -> [agent | tools -> postToolsCleanup -> agent] | formatResponse -> END)
  const workflow = new StateGraph(AgentState)
    .addNode("agent", agentProcessor)
    .addNode("validate", validateExtraction)
    .addNode("tools", toolNode)
    .addNode("postToolsCleanup", postToolsCleanup)
    .addNode("formatResponse", formatResponse)
    .addEdge(START, "agent")
    .addConditionalEdges("agent", shouldContinue, {
      validate: "validate",
      formatResponse: "formatResponse",
    })
    .addConditionalEdges("validate", postValidationRoute, {
      agent: "agent",
      tools: "tools",
    })
    .addEdge("tools", "postToolsCleanup")
    .addEdge("postToolsCleanup", "agent")
    .addEdge("formatResponse", END);

  return workflow.compile({
    checkpointer,
  });
}

/**
 * Returns the compiled agent graph, building it lazily on first call.
 * Resets memoized state if checkpointer setup fails so future calls can recover.
 */
export async function getAppGraph() {
  if (!_appGraph) {
    _appGraph = buildGraph();
  }
  if (_setupPromise) {
    try {
      await _setupPromise;
    } catch (err) {
      _appGraph = null;
      _setupPromise = null;
      throw err;
    }
  }
  return _appGraph;
}
