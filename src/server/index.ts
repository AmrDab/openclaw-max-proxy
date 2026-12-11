/**
 * Express HTTP Server
 *
 * Provides OpenAI-compatible API endpoints that wrap Claude Code CLI
 */
import express from "express";
import { createServer, Server } from "http";
import { handleChatCompletions, handleModels, handleHealth } from "./routes.js";
import { checkRequest, guardConfigFromEnv } from "./security.js";

let serverInstance: Server | null = null;

export interface ServerConfig {
    port: number;
    host?: string;
}

/**
 * Create and configure the Express app
 */
function createApp(): express.Express {
    const app = express();

    // Middleware

    // Request logging (debug mode)
    app.use((req, _res, next) => {
        if (process.env.DEBUG) {
            console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
        }
        next();
    });

    // Local-only access (see security.ts): loopback Host, no browser origins unless allow-listed, optional
    // API key. Runs before body parsing would matter and before every route, because each chat request runs
    // the Claude CLI on this machine.
    const guard = guardConfigFromEnv();
    app.use((req, res, next) => {
        const result = checkRequest({ method: req.method, headers: req.headers }, guard);
        if (!result.ok) {
            res.status(result.status).json({
                error: { message: result.message, type: "invalid_request_error", code: result.code },
            });
            return;
        }
        if (result.corsOrigin) {
            res.setHeader("Access-Control-Allow-Origin", result.corsOrigin);
            res.setHeader("Vary", "Origin");
            res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
            res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
        }
        if (req.method === "OPTIONS") {
            res.sendStatus(204);
            return;
        }
        next();
    });

    // Body parsing only after the guard has accepted the request
    app.use(express.json({ limit: "10mb" }));

    // Routes
    app.get("/health", handleHealth);
    app.get("/v1/models", handleModels);
    app.post("/v1/chat/completions", handleChatCompletions);

    // 404 handler
    app.use((_req, res) => {
        res.status(404).json({
            error: {
                message: "Not found",
                type: "invalid_request_error",
                code: "not_found",
            },
        });
    });

    // Error handler
    app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
        console.error("[Server Error]:", err.message);
        res.status(500).json({
            error: {
                message: err.message,
                type: "server_error",
                code: null,
            },
        });
    });

    return app;
}

/**
 * Start the HTTP server
 */
export async function startServer(config: ServerConfig): Promise<Server> {
    const { port, host = "127.0.0.1" } = config;

    if (serverInstance) {
        console.log("[Server] Already running, returning existing instance");
        return serverInstance;
    }

    const app = createApp();

    return new Promise((resolve, reject) => {
        serverInstance = createServer(app);
        serverInstance.on("error", (err: NodeJS.ErrnoException) => {
            if (err.code === "EADDRINUSE") {
                reject(new Error(`Port ${port} is already in use`));
            } else {
                reject(err);
            }
        });
        serverInstance.listen(port, host, () => {
            console.log(`[Server] Claude Code CLI provider running at http://${host}:${port}`);
            console.log(`[Server] OpenAI-compatible endpoint: http://${host}:${port}/v1/chat/completions`);
            resolve(serverInstance!);
        });
    });
}

/**
 * Stop the HTTP server
 */
export async function stopServer(): Promise<void> {
    if (!serverInstance) return;
    return new Promise((resolve, reject) => {
        serverInstance!.close((err) => {
            if (err) {
                reject(err);
            } else {
                console.log("[Server] Stopped");
                serverInstance = null;
                resolve();
            }
        });
    });
}

/**
 * Get the current server instance
 */
export function getServer(): Server | null {
    return serverInstance;
}
