import express, { type Request, Response, NextFunction } from "express";
import session from "express-session";
import pgSimple from "connect-pg-simple";
import { nanoid } from "nanoid";
import { registerRoutes } from "./routes";
import { setupVite, serveStatic, log } from "./vite";
import { sql } from "drizzle-orm";
import { db } from "./db";

const app = express();

// CRITICAL: Trust reverse proxy (Replit production runs behind a proxy)
// This allows express-session to properly set cookies and read X-Forwarded headers
app.set('trust proxy', 1);

declare module 'express-session' {
  interface SessionData {
    userId: string;
    browserId?: string;
  }
}

declare module 'http' {
  interface IncomingMessage {
    rawBody: unknown
  }
}

// Use memory store for development to allow each incognito/new session to have a new userId
// For production, you should use a proper persistent store like PgSession
const sessionStore = process.env.NODE_ENV === "production" 
  ? new (pgSimple(session))({ conString: process.env.DATABASE_URL || "" })
  : undefined; // undefined = use default memory store

app.use(session({
  store: sessionStore,
  secret: process.env.SESSION_SECRET || "development-secret-change-in-production",
  resave: false,
  saveUninitialized: true,
  cookie: {
    secure: process.env.NODE_ENV === "production",
    httpOnly: true,
    // CRITICAL for production: sameSite: 'none' allows popup windows to receive cookies
    // In preview (single domain): lax is fine. In production: none required for popup access
    sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
    maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
  },
}));

// Initialize userId for each new session
app.use((req, res, next) => {
  if (!req.session.userId) {
    // Generate new user ID for session
    const newUserId = nanoid();
    req.session.userId = `user_${newUserId}`;
    console.log(`[Session] New session created: ${req.session.userId}`);
    req.session.save((err) => {
      if (err) console.error("[Session] Error saving session:", err);
    });
  }
  next();
});

app.use(express.json({
  verify: (req, _res, buf) => {
    req.rawBody = buf;
  }
}));
app.use(express.urlencoded({ extended: false }));

// Add COOP headers to allow popup-parent window communication for OAuth
app.use((req, res, next) => {
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  next();
});

// Log all Google Sheets OAuth requests
app.use((req, res, next) => {
  if (req.path.includes('google-sheets')) {
    console.log(`📍 [ALL REQUESTS] ${req.method} ${req.path} | Query:`, req.query, '| Session:', req.session.userId);
  }
  next();
});

// CRITICAL: Catch-all for OAuth callback debugging
app.get('/api/google-sheets/callback', (req, res, next) => {
  console.log(`\n${'='.repeat(100)}`);
  console.log(`🚨 [CATCH-ALL] GET /api/google-sheets/callback INTERCEPTED`);
  console.log(`Full URL: ${req.originalUrl}`);
  console.log(`Query: ${JSON.stringify(req.query)}`);
  console.log(`Headers: ${JSON.stringify(req.headers)}`);
  console.log(`${'='.repeat(100)}\n`);
  next();
});

app.use((req, res, next) => {
  const start = Date.now();
  const path = req.path;
  let capturedJsonResponse: Record<string, any> | undefined = undefined;

  const originalResJson = res.json;
  res.json = function (bodyJson, ...args) {
    capturedJsonResponse = bodyJson;
    return originalResJson.apply(res, [bodyJson, ...args]);
  };

  res.on("finish", () => {
    const duration = Date.now() - start;
    if (path.startsWith("/api")) {
      let logLine = `${req.method} ${path} ${res.statusCode} in ${duration}ms`;
      if (capturedJsonResponse) {
        logLine += ` :: ${JSON.stringify(capturedJsonResponse)}`;
      }

      if (logLine.length > 80) {
        logLine = logLine.slice(0, 79) + "…";
      }

      log(logLine);
    }
  });

  next();
});

// Ensure session table exists in production
async function ensureSessionTable() {
  if (process.env.NODE_ENV === "production" && process.env.DATABASE_URL) {
    try {
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS session (
          sid varchar NOT NULL COLLATE "default",
          sess json NOT NULL,
          expire timestamp(6) NOT NULL,
          PRIMARY KEY (sid)
        );
      `);
      console.log("[Session] Session table ensured in database");
    } catch (error: any) {
      console.error("[Session] Error ensuring session table:", error.message);
      // Continue anyway, table might already exist
    }
  }
}

(async () => {
  await ensureSessionTable();
  const server = await registerRoutes(app);

  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    const status = err.status || err.statusCode || 500;
    const message = err.message || "Internal Server Error";

    res.status(status).json({ message });
    throw err;
  });

  // importantly only setup vite in development and after
  // setting up all the other routes so the catch-all route
  // doesn't interfere with the other routes
  if (app.get("env") === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  // ALWAYS serve the app on the port specified in the environment variable PORT
  // Other ports are firewalled. Default to 5000 if not specified.
  // this serves both the API and the client.
  // It is the only port that is not firewalled.
  const port = parseInt(process.env.PORT || '5000', 10);
  server.listen({
    port,
    host: "0.0.0.0",
    reusePort: true,
  }, () => {
    log(`serving on port ${port}`);
  });
})();
