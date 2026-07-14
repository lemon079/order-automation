import { START, StateGraph } from "@langchain/langgraph";
import { ToolNode } from "@langchain/langgraph/prebuilt";
import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";
import { Pool } from "pg";
import { AgentState } from "./state";
import { agentTools } from "./tools";
import { callModel, shouldContinue, humanReview } from "./nodes";

// 1. Initialize Postgres Checkpointer for memory persistence
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

const checkpointer = new PostgresSaver(pool);

// Setup the checkpoint tables (runs asynchronously)
// (It's safe to call multiple times as it uses 'IF NOT EXISTS')
checkpointer.setup().catch(console.error);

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
export const appGraph = workflow.compile({
  checkpointer: checkpointer,
});
