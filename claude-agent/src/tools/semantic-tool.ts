import { tool } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

const PaperSchema = z.object({
    title: z.string(),
    authors: z.array(z.string()),
    venue: z.string(),
    year: z.number(),
    url: z.string(),
    abstract: z.string(),
    pdfUrl: z.string().optional(),
});

export const searchSemanticScholarTool = tool(
    "search-semanticscholar-vldb-sigmod",
    "Search Semantic Scholar API for papers matching a query, filtering for VLDB (including PVLDB) and SIGMOD venues only",
    {
        query: z.string().describe("The query to search Semantic Scholar for"),
    },
    async (args): Promise<CallToolResult> => {
        const maxRetries = 5;
        const baseRetryDelay = 1000;
        const encodedQuery = encodeURIComponent(args.query);
        let response: Response;
        let data: any;

        // Rate limiting with exponential backoff
        for (let i = 0; i < maxRetries; i++) {
            try {
                response = await fetch(
                    `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodedQuery}&limit=100&fields=title,authors,venue,year,url,abstract,openAccessPdf`
                );

                if (!response.ok) {
                    const status = response.status;
                    if (status === 429 || status >= 500) {
                        if (i < maxRetries - 1) {
                            const delay = baseRetryDelay * Math.pow(2, i);
                            await new Promise(resolve => setTimeout(resolve, delay));
                            continue;
                        }
                    }
                    throw new Error(`API request failed with status ${status}`);
                }

                data = await response.json();
                break;
            } catch (error: any) {
                if (i === maxRetries - 1) {
                    throw new Error(`Failed to fetch papers after ${maxRetries} attempts: ${error.message}`);
                }
                const delay = baseRetryDelay * Math.pow(2, i);
                await new Promise(resolve => setTimeout(resolve, delay));
            }
        }

        if (!data || !data.data || !Array.isArray(data.data)) {
            throw new Error("Invalid API response format");
        }

        // Remove duplicates by URL
        const seenUrls = new Set<string>();
        const uniquePapers = data.data.filter((paper: any) => {
            if (!paper.url || seenUrls.has(paper.url)) {
                return false;
            }
            seenUrls.add(paper.url);
            return true;
        });

        // Filter results to VLDB (including PVLDB) and SIGMOD venues only
        const filteredPapers = uniquePapers.filter((paper: any) => {
            const venue = paper.venue?.toUpperCase() || "";
            return venue.includes("VLDB") || venue.includes("PVLDB") || venue.includes("SIGMOD");
        });

        // Transform and validate papers
        const papers = filteredPapers
            .map((paper: any) => {
                // Transform authors from objects to strings
                const authors = Array.isArray(paper.authors)
                    ? paper.authors.map((author: any) => author.name || author).filter(Boolean)
                    : [];

                return {
                    title: paper.title || "",
                    authors: authors,
                    venue: paper.venue || "",
                    year: paper.year || 0,
                    url: paper.url || "",
                    abstract: paper.abstract || "",
                    pdfUrl: paper.openAccessPdf?.url || undefined,
                };
            })
            .map((paper: any) => {
                // Validate with schema
                const result = PaperSchema.safeParse(paper);
                if (!result.success) {
                    return null;
                }
                return result.data;
            })
            .filter((paper: any) => paper !== null);

        return {
            content: [{ type: "text", text: JSON.stringify(papers) }],
        };
    }
);