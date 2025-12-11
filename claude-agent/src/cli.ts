import dotenv from "dotenv/config";
import { searchSemanticScholarTool } from "./tools/semantic-tool.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";

async function main() {
    const result = await CallToolResultSchema.parseAsync(
        await searchSemanticScholarTool.handler({ query: "distributed database systems" }, null));
    console.log(result);
}

main().catch(console.error);